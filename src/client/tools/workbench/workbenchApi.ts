import type { ApiFlow, HistoryEntry, HttpMethod } from '../../../shared/types';
import type {
  CertInspectResponse,
  FolderCompareMode,
  FolderCompareResponse,
  FolderFileDiffResponse,
  FolderSyncDirection,
  FolderSyncPlanResponse,
  JsonQueryResult,
  SavedDiagram,
  SequenceGeneratePayload,
  SequenceGenerateResponse,
  SequenceTrafficItem,
  ShadowReplayPayload,
  ShadowReplayResponse,
} from '../../../shared/workbenchTypes';

async function wbFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(body || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export const workbenchApi = {
  listDiagrams: (folderPath: string) =>
    wbFetch<{ diagrams: SavedDiagram[] }>(
      `/api/workbench/diagrams?folderPath=${encodeURIComponent(folderPath)}`
    ),

  saveDiagram: (
    folderPath: string,
    diagram: Omit<SavedDiagram, 'id' | 'updatedAt'> & { id?: string }
  ) =>
    wbFetch<{ diagram: SavedDiagram }>('/api/workbench/diagrams', {
      method: 'POST',
      body: JSON.stringify({ folderPath, diagram }),
    }),

  deleteDiagram: (folderPath: string, id: string) =>
    wbFetch<{ ok: boolean }>(
      `/api/workbench/diagrams/${encodeURIComponent(id)}?folderPath=${encodeURIComponent(folderPath)}`,
      { method: 'DELETE' }
    ),

  inspectCert: (pem: string) =>
    wbFetch<CertInspectResponse>('/api/workbench/cert/inspect', {
      method: 'POST',
      body: JSON.stringify({ pem }),
    }),

  queryJson: (jsonText: string, mode: 'sql' | 'jsonpath', queryExpr: string) =>
    wbFetch<JsonQueryResult>('/api/workbench/json-query', {
      method: 'POST',
      body: JSON.stringify({ jsonText, mode, queryExpr }),
    }),

  runShadowReplay: (payload: ShadowReplayPayload) =>
    wbFetch<ShadowReplayResponse>('/api/workbench/shadow-replay', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  generateSequence: (payload: SequenceGeneratePayload) =>
    wbFetch<SequenceGenerateResponse>('/api/workbench/sequence/generate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  sequenceToFlow: (payload: {
    items: SequenceTrafficItem[];
    flowName?: string;
    folderPath?: string;
    saveToProject?: boolean;
  }) =>
    wbFetch<{ flow: ApiFlow }>('/api/workbench/sequence/to-flow', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getProxyStatus: () =>
    wbFetch<{
      running: boolean;
      port: number;
      entries: Array<{
        id: string;
        timestamp: string;
        method: HttpMethod;
        url: string;
        status: number;
        durationMs: number;
        requestHeaders: Record<string, string>;
        requestBody: string;
        responseBody: string;
      }>;
    }>('/api/proxy/status'),

  startProxy: (port = 8888) =>
    wbFetch<{ running: boolean; port: number }>('/api/proxy/start', {
      method: 'POST',
      body: JSON.stringify({ port }),
    }),

  stopProxy: () =>
    wbFetch<{ running: boolean; port: number }>('/api/proxy/stop', {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  clearProxy: () =>
    wbFetch<{ ok: boolean }>('/api/proxy/clear', {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  getChaosRules: () =>
    wbFetch<{
      rules: Array<{
        id: string;
        enabled: boolean;
        urlPattern: string;
        faultType: 'status' | 'latency' | 'truncate';
        statusCode?: number;
        delayMs?: number;
        probability: number;
      }>;
    }>('/api/proxy/chaos'),

  setChaosRules: (
    rules: Array<{
      id: string;
      enabled: boolean;
      urlPattern: string;
      faultType: 'status' | 'latency' | 'truncate';
      statusCode?: number;
      delayMs?: number;
      probability: number;
    }>
  ) =>
    wbFetch<{ rules: unknown[] }>('/api/proxy/chaos', {
      method: 'POST',
      body: JSON.stringify({ rules }),
    }),

  checkContract: (payload: {
    baselineJson: string;
    baselineStatus?: number;
    targetJson?: string;
    targetUrl?: string;
    method?: string;
  }) =>
    wbFetch<{
      passed: boolean;
      breakingCount: number;
      additiveCount: number;
      baselineStatus: number;
      targetStatus: number;
      issues: Array<{
        path: string;
        severity: 'breaking' | 'additive';
        kind: 'status_mismatch' | 'missing_field' | 'type_changed' | 'added_field';
        expected?: string;
        actual?: string;
      }>;
      targetBodyText?: string;
    }>('/api/workbench/contract/check', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getHistory: (folderPath: string) =>
    wbFetch<{ history: HistoryEntry[] }>(
      `/api/history?folderPath=${encodeURIComponent(folderPath)}`
    ),

  listGitRefs: (repoPath: string) =>
    wbFetch<{
      isGitRepo: boolean;
      repoRoot?: string;
      currentBranch?: string;
      refs: string[];
    }>('/api/workbench/folder-compare/git-refs', {
      method: 'POST',
      body: JSON.stringify({ repoPath }),
    }),

  scanFolders: (payload: {
    leftPath: string;
    rightPath: string;
    rightGitRef?: string;
    mode?: FolderCompareMode;
    ignorePatterns?: string[];
    includePatterns?: string[];
  }) =>
    wbFetch<FolderCompareResponse>('/api/workbench/folder-compare/scan', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  readFolderFileDiff: (payload: {
    leftPath: string;
    rightPath: string;
    rightGitRef?: string;
    relativePath: string;
  }) =>
    wbFetch<FolderFileDiffResponse>('/api/workbench/folder-compare/file', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  saveFolderFile: (payload: {
    rootPath: string;
    relativePath: string;
    content: string;
  }) =>
    wbFetch<{ ok: boolean; size: number }>('/api/workbench/folder-compare/save-file', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  copyFolderItems: (payload: {
    sourceRoot: string;
    targetRoot: string;
    relativePaths: string[];
  }) =>
    wbFetch<{ copied: number }>('/api/workbench/folder-compare/copy', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteFolderItems: (payload: {
    leftPath?: string;
    rightPath?: string;
    target: 'left' | 'right' | 'both';
    relativePaths: string[];
  }) =>
    wbFetch<{ deleted: number }>('/api/workbench/folder-compare/delete', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  buildSyncPlan: (payload: {
    leftPath: string;
    rightPath: string;
    direction: FolderSyncDirection;
    deleteExtra?: boolean;
    mode?: FolderCompareMode;
    ignorePatterns?: string[];
    includePatterns?: string[];
  }) =>
    wbFetch<FolderSyncPlanResponse>('/api/workbench/folder-compare/sync-plan', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  applySyncPlan: (payload: {
    leftPath: string;
    rightPath: string;
    direction: FolderSyncDirection;
    deleteExtra?: boolean;
    mode?: FolderCompareMode;
    ignorePatterns?: string[];
    includePatterns?: string[];
  }) =>
    wbFetch<{ applied: number; summary: FolderSyncPlanResponse['summary'] }>(
      '/api/workbench/folder-compare/sync-apply',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  generateFolderPatch: (payload: {
    leftPath: string;
    rightPath: string;
    relativePaths: string[];
  }) =>
    wbFetch<{ patch: string }>('/api/workbench/folder-compare/patch', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  revealFolderItem: (payload: { rootPath: string; relativePath?: string }) =>
    wbFetch<{ ok: boolean }>('/api/workbench/folder-compare/reveal', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listBrowserTabs: (port = 9222) =>
    wbFetch<{
      available: boolean;
      port: number;
      tabs: Array<{ id: string; title: string; url: string; type: string }>;
      error?: string;
    }>(`/api/workbench/browser-recorder/tabs?port=${port}`),

  launchInspectorBrowser: (payload: {
    port?: number;
    startUrl?: string;
    folderPath?: string;
  }) =>
    wbFetch<{ ok: boolean; executable?: string; error?: string }>(
      '/api/workbench/browser-recorder/launch',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  startBrowserRecording: (payload: {
    port?: number;
    tabId: string;
    includeAllTypes?: boolean;
  }) =>
    wbFetch<{ ok: boolean; targetTitle: string; targetUrl: string }>(
      '/api/workbench/browser-recorder/start',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  stopBrowserRecording: () =>
    wbFetch<{ ok: boolean }>('/api/workbench/browser-recorder/stop', {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  getBrowserRecorderStatus: () =>
    wbFetch<{
      recording: boolean;
      targetId: string;
      targetTitle: string;
      targetUrl: string;
      startedAt: string;
      includeAllTypes: boolean;
      calls: Array<{
        id: string;
        requestId: string;
        timestamp: string;
        method: HttpMethod;
        url: string;
        resourceType: string;
        status: number;
        statusText: string;
        durationMs: number;
        ttfbMs: number;
        sizeBytes: number;
        requestHeaders: Record<string, string>;
        requestBody: string;
        responseHeaders: Record<string, string>;
        responseBody: string;
        error?: string;
      }>;
      wsFrames: Array<{
        id: string;
        requestId: string;
        url: string;
        direction: 'sent' | 'received';
        timestamp: string;
        payload: string;
      }>;
      stats: {
        total: number;
        errors: number;
        slowCount: number;
        duplicateCount: number;
        avgMs: number;
        p95Ms: number;
        totalBytes: number;
      };
    }>('/api/workbench/browser-recorder/status'),

  clearBrowserRecording: () =>
    wbFetch<{ ok: boolean }>('/api/workbench/browser-recorder/clear', {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  saveRecordedAsCollection: (payload: {
    folderPath: string;
    collectionName: string;
    callIds?: string[];
  }) =>
    wbFetch<{ collection: { id: string; name: string; requests: unknown[] } }>(
      '/api/workbench/browser-recorder/save-collection',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  saveRecordedAsFlow: (payload: { folderPath: string; flowName?: string }) =>
    wbFetch<{ flow: { id: string; name: string; steps: unknown[] } }>(
      '/api/workbench/browser-recorder/save-flow',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  syncAuthFromRecorded: (payload: { folderPath: string }) =>
    wbFetch<{ syncedHeaders: string[] }>(
      '/api/workbench/browser-recorder/sync-auth',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  exportBrowserRecordingHar: () =>
    wbFetch<{ log: Record<string, unknown> }>('/api/workbench/browser-recorder/export-har'),
};
