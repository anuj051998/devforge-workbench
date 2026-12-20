import type {
  AuthConfig,
  Collection,
  CollectionFolder,
  CollectionRunItemResult,
  CollectionRunResult,
  HttpRequestItem,
  ProjectSettings,
} from '../shared/types.js';
import { executeHttpRequest } from './httpRunner.js';
import { runScriptAsync } from './scriptRunner.js';

function collectRequests(
  collection: Collection,
  folderId?: string
): Array<{ req: HttpRequestItem; auth?: AuthConfig }> {
  const list: Array<{ req: HttpRequestItem; auth?: AuthConfig }> = [];

  const walkFolder = (folder: CollectionFolder, parentAuth?: AuthConfig) => {
    const auth = folder.auth ?? parentAuth;
    for (const r of folder.requests) list.push({ req: r, auth });
    for (const sub of folder.folders) walkFolder(sub, auth);
  };

  if (folderId) {
    const findFolder = (
      folders: CollectionFolder[],
      parentAuth?: AuthConfig
    ): boolean => {
      for (const f of folders) {
        const auth = f.auth ?? parentAuth;
        if (f.id === folderId) {
          walkFolder(f, parentAuth);
          return true;
        }
        if (findFolder(f.folders, auth)) return true;
      }
      return false;
    };
    findFolder(collection.folders, collection.auth);
    return list;
  }

  for (const r of collection.requests) list.push({ req: r, auth: collection.auth });
  for (const f of collection.folders) walkFolder(f, collection.auth);
  return list;
}

export async function runCollection(options: {
  collection: Collection;
  folderId?: string;
  vars: Record<string, string>;
  settings: ProjectSettings;
  iterations?: number;
  delayMs?: number;
  dataRows?: Array<Record<string, string>>;
  signal?: AbortSignal;
  onItem?: (
    item: CollectionRunItemResult,
    completed: number,
    total: number,
    elapsedMs: number
  ) => void;
}): Promise<CollectionRunResult> {
  const targets = collectRequests(options.collection, options.folderId);
  const dataRows = options.dataRows && options.dataRows.length > 0 ? options.dataRows : null;
  const iterations = dataRows
    ? dataRows.length
    : Math.max(1, Math.min(500, Math.floor(options.iterations || 1)));
  const delayMs = Math.max(0, Math.min(10000, Math.floor(options.delayMs || 0)));
  const totalJobs = iterations * targets.length;

  const items: CollectionRunItemResult[] = [];
  const startAll = performance.now();
  const workingVars = { ...options.vars };
  let totalTests = 0;
  let passedTests = 0;
  let failedTests = 0;

  for (let iter = 1; iter <= iterations; iter++) {
    if (options.signal?.aborted) break;
    const iterVars = dataRows
      ? { ...workingVars, ...dataRows[iter - 1] }
      : workingVars;

    for (const { req, auth } of targets) {
      if (options.signal?.aborted) break;
      const pre = await runScriptAsync({
        code: req.preRequestScript,
        phase: 'pre',
        vars: iterVars,
        request: req,
      });
      Object.assign(iterVars, pre.envUpdates);
      Object.assign(workingVars, pre.envUpdates);

      const res = await executeHttpRequest(req, iterVars, options.settings, auth);

      const post = await runScriptAsync({
        code: req.postResponseScript,
        phase: 'post',
        vars: iterVars,
        request: req,
        response: res,
      });
      Object.assign(iterVars, post.envUpdates);
      Object.assign(workingVars, post.envUpdates);

      for (const t of post.tests) {
        totalTests++;
        if (t.passed) passedTests++;
        else failedTests++;
      }

      const item: CollectionRunItemResult = {
        iteration: iter,
        requestId: req.id,
        name: req.name,
        method: req.method,
        url: res.resolvedUrl || req.url,
        status: res.status,
        durationMs: res.durationMs,
        sizeBytes: res.sizeBytes,
        tests: post.tests,
        error: res.error,
        response: {
          ...res,
          testResults: post.tests,
          scriptLogs: [...(pre.logs ?? []), ...(post.logs ?? [])],
        },
      };
      items.push(item);
      options.onItem?.(
        item,
        items.length,
        totalJobs,
        Math.round(performance.now() - startAll)
      );

      if (delayMs > 0 && !options.signal?.aborted) {
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }
  }

  return {
    collectionName: options.collection.name,
    totalRequests: items.length,
    totalTests,
    passedTests,
    failedTests,
    durationMs: Math.round(performance.now() - startAll),
    items,
  };
}
