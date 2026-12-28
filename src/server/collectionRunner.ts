import type {
  AuthConfig,
  Collection,
  CollectionFolder,
  CollectionRunItemResult,
  CollectionRunResult,
  HttpRequestItem,
  ProjectData,
  ProjectSettings,
} from '../shared/types.js';
import { executeHttpRequest } from './httpRunner.js';
import { resolveEffectiveRequest } from './requestInheritance.js';
import { runScriptAsync } from './scriptRunner.js';

function collectRequests(
  collection: Collection,
  folderId?: string
): Array<{ req: HttpRequestItem; auth?: AuthConfig }> {
  const list: Array<{ req: HttpRequestItem; auth?: AuthConfig }> = [];

  const walkFolder = (folder: CollectionFolder, parentAuth?: AuthConfig) => {
    const auth =
      folder.auth && folder.auth.type !== 'inherit' ? folder.auth : parentAuth;
    for (const r of folder.requests) list.push({ req: r, auth });
    for (const sub of folder.folders) walkFolder(sub, auth);
  };

  if (folderId) {
    const findFolder = (
      folders: CollectionFolder[],
      parentAuth?: AuthConfig
    ): boolean => {
      for (const f of folders) {
        const auth = f.auth && f.auth.type !== 'inherit' ? f.auth : parentAuth;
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
  project?: ProjectData;
  folderId?: string;
  vars: Record<string, string>;
  settings: ProjectSettings;
  iterations?: number;
  delayMs?: number;
  bail?: boolean;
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
      const resolved = resolveEffectiveRequest({
        project: options.project,
        collection: options.collection,
        folderAuth: auth,
        request: req,
      });

      const allPreLogs: string[] = [];
      for (const script of resolved.preRequestScripts) {
        const pre = await runScriptAsync({
          code: script,
          phase: 'pre',
          vars: iterVars,
          request: resolved.effectiveRequest,
        });
        Object.assign(iterVars, pre.envUpdates);
        Object.assign(workingVars, pre.envUpdates);
        allPreLogs.push(...pre.logs);
      }

      const res = await executeHttpRequest(
        resolved.effectiveRequest,
        iterVars,
        options.settings,
        resolved.inheritedAuth
      );

      const allPostTests: CollectionRunItemResult['tests'] = [];
      const allPostLogs: string[] = [];
      for (const script of resolved.postResponseScripts) {
        const post = await runScriptAsync({
          code: script,
          phase: 'post',
          vars: iterVars,
          request: resolved.effectiveRequest,
          response: res,
        });
        Object.assign(iterVars, post.envUpdates);
        Object.assign(workingVars, post.envUpdates);
        allPostTests.push(...post.tests);
        allPostLogs.push(...post.logs);
      }

      for (const t of allPostTests) {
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
        tests: allPostTests,
        error: res.error,
        response: {
          ...res,
          testResults: allPostTests,
          scriptLogs: [...allPreLogs, ...allPostLogs],
        },
      };
      items.push(item);
      options.onItem?.(
        item,
        items.length,
        totalJobs,
        Math.round(performance.now() - startAll)
      );

      if (options.bail && (res.status === 0 || Boolean(res.error) || allPostTests.some((t) => !t.passed))) {
        break;
      }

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
