import type {
  AuthConfig,
  Collection,
  CollectionBenchmarkResult,
  CollectionFolder,
  CollectionRunItemResult,
  EndpointBenchmarkStat,
  HttpRequestItem,
  ProjectSettings,
} from '../shared/types.js';
import { executeHttpRequest } from './httpRunner.js';
import { runScriptAsync } from './scriptRunner.js';

function collectEndpoints(
  col: Collection,
  folderId?: string
): Array<{ req: HttpRequestItem; auth?: AuthConfig }> {
  const out: Array<{ req: HttpRequestItem; auth?: AuthConfig }> = [];
  const walk = (f: CollectionFolder, parentAuth?: AuthConfig) => {
    const auth = f.auth ?? parentAuth;
    for (const r of f.requests) out.push({ req: r, auth });
    for (const sub of f.folders) walk(sub, auth);
  };
  if (folderId) {
    const findFolder = (folders: CollectionFolder[], parentAuth?: AuthConfig): boolean => {
      for (const f of folders) {
        const auth = f.auth ?? parentAuth;
        if (f.id === folderId) {
          walk(f, parentAuth);
          return true;
        }
        if (findFolder(f.folders, auth)) return true;
      }
      return false;
    };
    findFolder(col.folders, col.auth);
    return out;
  }
  for (const r of col.requests) out.push({ req: r, auth: col.auth });
  for (const f of col.folders) walk(f, col.auth);
  return out;
}

export async function runCollectionBenchmark(options: {
  collection: Collection;
  folderId?: string;
  vars: Record<string, string>;
  settings: ProjectSettings;
  iterations: number;
  concurrency: number;
  signal?: AbortSignal;
  onItem?: (
    item: CollectionRunItemResult,
    completed: number,
    total: number,
    elapsedMs: number
  ) => void;
}): Promise<CollectionBenchmarkResult> {
  const targets = collectEndpoints(options.collection, options.folderId);
  const iterations = Math.max(1, Math.min(500, Math.floor(options.iterations || 1)));
  const concurrency = Math.max(1, Math.min(100, Math.floor(options.concurrency || 1)));

  // Build flat job queue: iterations x endpoints
  const jobs: Array<{ iteration: number; req: HttpRequestItem; auth?: AuthConfig }> = [];
  for (let i = 1; i <= iterations; i++) {
    for (const t of targets) jobs.push({ iteration: i, ...t });
  }

  const perEndpoint = new Map<
    string,
    {
      req: HttpRequestItem;
      latencies: number[];
      bytes: number[];
      successCount: number;
      failCount: number;
      testsPassed: number;
      testsFailed: number;
    }
  >();

  for (const { req } of targets) {
    perEndpoint.set(req.id, {
      req,
      latencies: [],
      bytes: [],
      successCount: 0,
      failCount: 0,
      testsPassed: 0,
      testsFailed: 0,
    });
  }

  const allLatencies: number[] = [];
  const statusCounts: Record<string, number> = {};
  let succeeded = 0;
  let failed = 0;
  let totalTests = 0;
  let passedTests = 0;
  let failedTests = 0;
  let totalBytes = 0;
  let cursor = 0;

  const startAll = performance.now();

  const worker = async () => {
    while (true) {
      if (options.signal?.aborted) break;
      const idx = cursor++;
      if (idx >= jobs.length) break;
      const { iteration, req, auth } = jobs[idx];
      const localVars = { ...options.vars };

      const pre = await runScriptAsync({
        code: req.preRequestScript,
        phase: 'pre',
        vars: localVars,
        request: req,
      });
      Object.assign(localVars, pre.envUpdates);

      const res = await executeHttpRequest(req, localVars, options.settings, auth);

      const post = await runScriptAsync({
        code: req.postResponseScript,
        phase: 'post',
        vars: localVars,
        request: req,
        response: res,
      });

      allLatencies.push(res.durationMs);
      totalBytes += res.sizeBytes;
      const codeKey = res.status > 0 ? String(res.status) : 'ERR';
      statusCounts[codeKey] = (statusCounts[codeKey] ?? 0) + 1;

      const ep = perEndpoint.get(req.id)!;
      ep.latencies.push(res.durationMs);
      ep.bytes.push(res.sizeBytes);

      if (res.ok) {
        succeeded++;
        ep.successCount++;
      } else {
        failed++;
        ep.failCount++;
      }

      for (const t of post.tests) {
        totalTests++;
        if (t.passed) {
          passedTests++;
          ep.testsPassed++;
        } else {
          failedTests++;
          ep.testsFailed++;
        }
      }

      options.onItem?.(
        {
          iteration,
          requestId: req.id,
          name: req.name,
          method: req.method,
          url: res.resolvedUrl || req.url,
          status: res.status,
          durationMs: res.durationMs,
          sizeBytes: res.sizeBytes,
          tests: post.tests,
          error: res.error,
        },
        allLatencies.length,
        jobs.length,
        Math.round(performance.now() - startAll)
      );
    }
  };

  await Promise.all(Array.from({ length: concurrency }, () => worker()));

  const totalDurationMs = Math.max(1, Math.round(performance.now() - startAll));
  allLatencies.sort((a, b) => a - b);
  const pct = (arr: number[], p: number) =>
    arr.length === 0 ? 0 : arr[Math.min(arr.length - 1, Math.floor((p / 100) * arr.length))];
  const avg = (arr: number[]) =>
    arr.length === 0 ? 0 : Math.round(arr.reduce((a, b) => a + b, 0) / arr.length);

  const endpoints: EndpointBenchmarkStat[] = Array.from(perEndpoint.values()).map((ep) => {
    const sorted = [...ep.latencies].sort((a, b) => a - b);
    return {
      requestId: ep.req.id,
      name: ep.req.name,
      method: ep.req.method,
      url: ep.req.url,
      count: ep.latencies.length,
      successCount: ep.successCount,
      failCount: ep.failCount,
      minMs: sorted[0] ?? 0,
      avgMs: avg(sorted),
      p95Ms: pct(sorted, 95),
      maxMs: sorted[sorted.length - 1] ?? 0,
      avgBytes: avg(ep.bytes),
      testsPassed: ep.testsPassed,
      testsFailed: ep.testsFailed,
    };
  });

  const totalCount = allLatencies.length;
  return {
    collectionName: options.collection.name,
    totalRequests: totalCount,
    succeeded,
    failed,
    successRate: totalCount > 0 ? Number(((succeeded / totalCount) * 100).toFixed(1)) : 0,
    totalTests,
    passedTests,
    failedTests,
    totalDurationMs,
    rps: Number(((totalCount / totalDurationMs) * 1000).toFixed(2)),
    minMs: allLatencies[0] ?? 0,
    avgMs: avg(allLatencies),
    p50Ms: pct(allLatencies, 50),
    p95Ms: pct(allLatencies, 95),
    p99Ms: pct(allLatencies, 99),
    maxMs: allLatencies[totalCount - 1] ?? 0,
    totalBytes,
    statusCounts,
    endpoints,
  };
}
