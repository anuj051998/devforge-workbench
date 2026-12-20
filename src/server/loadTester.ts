import { randomUUID } from 'node:crypto';
import type {
  AuthConfig,
  HttpRequestItem,
  LoadTestResult,
  ProjectSettings,
} from '../shared/types.js';
import { executeHttpRequest } from './httpRunner.js';
import { emitRealtime } from './realtimeBus.js';

export async function runLoadTest(options: {
  request: HttpRequestItem;
  vars: Record<string, string>;
  settings: ProjectSettings;
  inheritedAuth?: AuthConfig;
  concurrency: number;
  totalRequests?: number;
  durationSeconds?: number;
  runId?: string;
  signal?: AbortSignal;
}): Promise<LoadTestResult> {
  const runId = options.runId ?? randomUUID();
  const concurrency = Math.max(1, Math.min(100, Math.floor(options.concurrency || 5)));
  const useDuration = Boolean(options.durationSeconds && options.durationSeconds > 0);
  const maxRequests = useDuration
    ? Number.MAX_SAFE_INTEGER
    : Math.max(1, Math.min(10000, Math.floor(options.totalRequests || 50)));
  const deadline = useDuration
    ? performance.now() + Math.min(60, Math.max(1, options.durationSeconds!)) * 1000
    : Number.POSITIVE_INFINITY;

  const latencies: number[] = [];
  const statusCounts: Record<string, number> = {};
  const errorSet = new Set<string>();
  const recentCalls: NonNullable<LoadTestResult['recentCalls']> = [];
  let issued = 0;
  let succeeded = 0;
  let failed = 0;
  let totalBytes = 0;

  const startAll = performance.now();

  emitRealtime({
    channel: 'loadtest',
    timestamp: new Date().toISOString(),
    runId,
    phase: 'start',
    completed: 0,
    total: useDuration ? 0 : maxRequests,
    succeeded: 0,
    failed: 0,
    elapsedMs: 0,
    rps: 0,
    avgMs: 0,
    p95Ms: 0,
    statusCounts: {},
  });

  const emitSnapshot = () => {
    const elapsedMs = Math.max(1, Math.round(performance.now() - startAll));
    const count = latencies.length;
    const sorted = [...latencies].sort((a, b) => a - b);
    const p95Ms =
      count > 0 ? sorted[Math.min(count - 1, Math.floor(0.95 * count))] : 0;
    const avgMs =
      count > 0
        ? Math.round(latencies.reduce((acc, v) => acc + v, 0) / count)
        : 0;
    emitRealtime({
      channel: 'loadtest',
      timestamp: new Date().toISOString(),
      runId,
      phase: 'tick',
      completed: count,
      total: useDuration ? 0 : maxRequests,
      succeeded,
      failed,
      elapsedMs,
      rps: Number(((count / elapsedMs) * 1000).toFixed(2)),
      avgMs,
      p95Ms,
      statusCounts: { ...statusCounts },
    });
  };

  const ticker = setInterval(emitSnapshot, 250);
  ticker.unref?.();

  const worker = async () => {
    while (true) {
      if (options.signal?.aborted) break;
      if (useDuration && performance.now() >= deadline) break;
      if (!useDuration && issued >= maxRequests) break;
      const callIndex = ++issued;

      const res = await executeHttpRequest(
        options.request,
        options.vars,
        options.settings,
        options.inheritedAuth
      );

      latencies.push(res.durationMs);
      totalBytes += res.sizeBytes;
      if (recentCalls.length < 100) {
        recentCalls.push({
          index: callIndex,
          status: res.status,
          durationMs: res.durationMs,
          sizeBytes: res.sizeBytes,
          ok: res.ok,
          bodyPreview: res.body.slice(0, 8000),
          error: res.error,
        });
      }
      const statusKey = res.status > 0 ? String(res.status) : 'ERR';
      statusCounts[statusKey] = (statusCounts[statusKey] ?? 0) + 1;

      if (res.ok) {
        succeeded++;
      } else {
        failed++;
        if (res.error && errorSet.size < 10) {
          errorSet.add(res.error);
        }
      }
    }
  };

  try {
    await Promise.all(Array.from({ length: concurrency }, () => worker()));
  } finally {
    clearInterval(ticker);
  }

  const totalDurationMs = Math.max(1, Math.round(performance.now() - startAll));
  const count = latencies.length;

  // Sample up to 40 points in execution order for timeline chart
  const step = Math.max(1, Math.floor(count / 40));
  const latencyTimeline: number[] = [];
  for (let i = 0; i < count && latencyTimeline.length < 40; i += step) {
    latencyTimeline.push(latencies[i]);
  }

  // Latency distribution buckets
  const buckets = [
    { label: '<50ms', count: 0 },
    { label: '50-100ms', count: 0 },
    { label: '100-250ms', count: 0 },
    { label: '250-500ms', count: 0 },
    { label: '500ms-1s', count: 0 },
    { label: '>1s', count: 0 },
  ];
  for (const ms of latencies) {
    if (ms < 50) buckets[0].count++;
    else if (ms < 100) buckets[1].count++;
    else if (ms < 250) buckets[2].count++;
    else if (ms < 500) buckets[3].count++;
    else if (ms < 1000) buckets[4].count++;
    else buckets[5].count++;
  }

  latencies.sort((a, b) => a - b);

  const percentile = (p: number): number => {
    if (count === 0) return 0;
    const idx = Math.min(count - 1, Math.floor((p / 100) * count));
    return latencies[idx];
  };

  const sum = latencies.reduce((acc, v) => acc + v, 0);

  const result: LoadTestResult = {
    totalRequests: count,
    succeeded,
    failed,
    totalDurationMs,
    rps: Number(((count / totalDurationMs) * 1000).toFixed(2)),
    minMs: count > 0 ? latencies[0] : 0,
    avgMs: count > 0 ? Math.round(sum / count) : 0,
    p50Ms: percentile(50),
    p95Ms: percentile(95),
    p99Ms: percentile(99),
    maxMs: count > 0 ? latencies[count - 1] : 0,
    totalBytes,
    statusCounts,
    sampleErrors: Array.from(errorSet),
    latencyBuckets: buckets,
    latencyTimeline,
    recentCalls: recentCalls.sort((a, b) => a.index - b.index),
  };

  emitRealtime({
    channel: 'loadtest',
    timestamp: new Date().toISOString(),
    runId,
    phase: 'done',
    completed: count,
    total: useDuration ? count : maxRequests,
    succeeded,
    failed,
    elapsedMs: totalDurationMs,
    rps: result.rps,
    avgMs: result.avgMs,
    p95Ms: result.p95Ms,
    statusCounts: { ...statusCounts },
    result,
  });

  return result;
}
