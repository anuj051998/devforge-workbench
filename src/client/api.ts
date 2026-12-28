import type {
  ApiFlow,
  Collection,
  CollectionBenchmarkResult,
  CollectionRunPayload,
  CollectionRunResult,
  ConsoleLogEntry,
  Environment,
  ExecuteRequestPayload,
  ExecuteResponsePayload,
  FlowProgressEvent,
  FlowRunResult,
  GlobalConfig,
  GrpcServiceInfo,
  HistoryEntry,
  HttpMethod,
  HttpRequestItem,
  KeyValuePair,
  LoadTestPayload,
  LoadTestResult,
  McpLogEntry,
  McpServerProfile,
  McpSessionInfo,
  MockRouteConfig,
  MonitorConfig,
  MonitorRunRecord,
  StatefulMockResource,
  ProjectData,
  RunnerStreamEvent,
  ProjectMeta,
  SseEventItem,
  StoredCookie,
  WorkspaceExportBundle,
  WsMessage,
} from '../shared/types';

export interface BootstrapResponse {
  config: GlobalConfig;
  project: ProjectData;
  history: HistoryEntry[];
}

async function jsonFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {};
  if (init?.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(url, {
    ...init,
    headers: {
      ...headers,
      ...(init?.headers ?? {}),
    },
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error ?? data?.message ?? `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  bootstrap: () => jsonFetch<BootstrapResponse>('/api/bootstrap'),
  saveConfig: (config: GlobalConfig) =>
    jsonFetch<GlobalConfig>('/api/config', {
      method: 'PUT',
      body: JSON.stringify(config),
    }),
  pickFolder: () =>
    jsonFetch<{ folderPath: string | null }>('/api/projects/pick-folder', {
      method: 'POST',
      body: '{}',
    }),
  openProject: (folderPath: string, name?: string) =>
    jsonFetch<BootstrapResponse>('/api/projects/open', {
      method: 'POST',
      body: JSON.stringify({ folderPath, name }),
    }),
  forgetProject: (folderPath: string) =>
    jsonFetch<{ config: GlobalConfig }>('/api/projects/forget', {
      method: 'POST',
      body: JSON.stringify({ folderPath }),
    }),
  saveProjectMeta: (folderPath: string, meta: ProjectMeta) =>
    jsonFetch<{ meta: ProjectMeta; config: GlobalConfig }>('/api/projects/meta', {
      method: 'PUT',
      body: JSON.stringify({ folderPath, meta }),
    }),
  importProjectBundle: (folderPath: string, bundle: Record<string, unknown>) =>
    jsonFetch<{ project: ProjectData }>('/api/projects/import-bundle', {
      method: 'POST',
      body: JSON.stringify({ folderPath, bundle }),
    }),
  saveCollection: (folderPath: string, collection: Collection) =>
    jsonFetch<Collection>(`/api/collections/${encodeURIComponent(collection.id)}`, {
      method: 'PUT',
      body: JSON.stringify({ folderPath, collection }),
    }),
  deleteCollection: (folderPath: string, id: string) =>
    jsonFetch<{ ok: boolean }>(
      `/api/collections/${encodeURIComponent(id)}?folderPath=${encodeURIComponent(folderPath)}`,
      { method: 'DELETE' }
    ),
  exportOpenApi: (folderPath: string, collectionId: string) =>
    jsonFetch<{ openapi: Record<string, unknown> }>(
      `/api/collections/${encodeURIComponent(collectionId)}/export-openapi?folderPath=${encodeURIComponent(folderPath)}`
    ),
  exportTypedSdk: (folderPath: string, collectionId: string) =>
    jsonFetch<{ code: string }>(
      `/api/collections/${encodeURIComponent(collectionId)}/export-sdk?folderPath=${encodeURIComponent(folderPath)}`
    ),
  exportBackendStub: (folderPath: string, collectionId: string) =>
    jsonFetch<{ code: string }>(
      `/api/collections/${encodeURIComponent(collectionId)}/export-stub?folderPath=${encodeURIComponent(folderPath)}`
    ),
  autoWireFlow: (folderPath: string, collectionId: string, name?: string) =>
    jsonFetch<{ flow: import('../shared/types').ApiFlow }>('/api/flows/auto-wire', {
      method: 'POST',
      body: JSON.stringify({ folderPath, collectionId, name }),
    }),
  runRaceBarrier: (payload: {
    projectFolderPath?: string;
    collectionId?: string;
    request: HttpRequestItem;
    concurrency?: number;
  }) =>
    jsonFetch<{
      total: number;
      durationMs: number;
      statusCounts: Record<string, number>;
      uniqueBodiesCount: number;
      multipleSuccesses: boolean;
      results: Array<{ index: number; status: number; durationMs: number; bodySnippet: string }>;
    }>('/api/fuzz/race', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  runSecurityFuzz: (payload: {
    projectFolderPath?: string;
    collectionId?: string;
    request: HttpRequestItem;
  }) =>
    jsonFetch<{
      probes: Array<{
        name: string;
        category: string;
        status: number;
        durationMs: number;
        severity: 'ok' | 'warn' | 'critical';
        finding: string;
      }>;
    }>('/api/fuzz/security', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  saveEnvironment: (folderPath: string, environment: Environment) =>
    jsonFetch<Environment>(`/api/environments/${encodeURIComponent(environment.id)}`, {
      method: 'PUT',
      body: JSON.stringify({ folderPath, environment }),
    }),
  deleteEnvironment: (folderPath: string, id: string) =>
    jsonFetch<{ ok: boolean }>(
      `/api/environments/${encodeURIComponent(id)}?folderPath=${encodeURIComponent(folderPath)}`,
      { method: 'DELETE' }
    ),
  clearHistory: (folderPath: string) =>
    jsonFetch<{ ok: boolean }>(
      `/api/history?folderPath=${encodeURIComponent(folderPath)}`,
      { method: 'DELETE' }
    ),
  execute: (payload: ExecuteRequestPayload) =>
    jsonFetch<{ response: ExecuteResponsePayload; history: HistoryEntry[] }>('/api/execute', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  importPostmanCollection: (folderPath: string, content?: string, filePath?: string) =>
    jsonFetch<{ collection: Collection }>('/api/import/postman-collection', {
      method: 'POST',
      body: JSON.stringify({ folderPath, content, filePath }),
    }),
  importPostmanEnvironment: (folderPath: string, content: string) =>
    jsonFetch<{ environment: Environment }>('/api/import/postman-environment', {
      method: 'POST',
      body: JSON.stringify({ folderPath, content }),
    }),
  importOpenApi: (folderPath: string, content?: string, url?: string, filePath?: string) =>
    jsonFetch<{ collection: Collection }>('/api/import/openapi', {
      method: 'POST',
      body: JSON.stringify({ folderPath, content, url, filePath }),
    }),
  importHar: (folderPath: string, content?: string, name?: string, filePath?: string) =>
    jsonFetch<{ collection: Collection }>('/api/import/har', {
      method: 'POST',
      body: JSON.stringify({ folderPath, content, name, filePath }),
    }),
  syncCollection: (
    folderPath: string,
    collectionId: string,
    source?: Collection['importSource']
  ) =>
    jsonFetch<{ collection: Collection; addedCount: number; addedNames: string[] }>(
      `/api/collections/${encodeURIComponent(collectionId)}/sync`,
      {
        method: 'POST',
        body: JSON.stringify({ folderPath, source }),
      }
    ),
  importCurl: (curl: string) =>
    jsonFetch<{ request: HttpRequestItem }>('/api/import/curl', {
      method: 'POST',
      body: JSON.stringify({ curl }),
    }),
  exportCollection: (folderPath: string, id: string) =>
    jsonFetch<Collection>(
      `/api/export/collection/${encodeURIComponent(id)}?folderPath=${encodeURIComponent(folderPath)}`
    ),
  exportWorkspace: (folderPath: string, stripSecrets: boolean) =>
    jsonFetch<WorkspaceExportBundle>(
      `/api/export/workspace?folderPath=${encodeURIComponent(folderPath)}&stripSecrets=${stripSecrets}`
    ),
  importWorkspace: (folderPath: string, content: string) =>
    jsonFetch<BootstrapResponse>('/api/import/workspace', {
      method: 'POST',
      body: JSON.stringify({ folderPath, content }),
    }),
  loadTest: (payload: LoadTestPayload & { runId?: string }) =>
    jsonFetch<{ result: LoadTestResult }>('/api/load-test', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  stopLoadTest: (runId: string) =>
    jsonFetch<{ stopped: boolean }>('/api/load-test/stop', {
      method: 'POST',
      body: JSON.stringify({ runId }),
    }),
  dynamicVariables: () =>
    jsonFetch<{ variables: Array<{ name: string; description: string }> }>(
      '/api/variables/dynamic'
    ),
  getMcpProfiles: (folderPath: string) =>
    jsonFetch<{ profiles: McpServerProfile[] }>(
      `/api/mcp/profiles?folderPath=${encodeURIComponent(folderPath)}`
    ),
  saveMcpProfiles: (folderPath: string, profiles: McpServerProfile[]) =>
    jsonFetch<{ profiles: McpServerProfile[] }>('/api/mcp/profiles', {
      method: 'PUT',
      body: JSON.stringify({ folderPath, profiles }),
    }),
  connectMcp: (folderPath: string, profile: McpServerProfile) =>
    jsonFetch<{ session: McpSessionInfo }>('/api/mcp/connect', {
      method: 'POST',
      body: JSON.stringify({ folderPath, profile }),
    }),
  disconnectMcp: (sessionId: string) =>
    jsonFetch<{ ok: boolean }>('/api/mcp/disconnect', {
      method: 'POST',
      body: JSON.stringify({ sessionId }),
    }),
  callMcpTool: (folderPath: string, sessionId: string, name: string, argsJson: string) =>
    jsonFetch<{ durationMs: number; result: unknown }>('/api/mcp/call-tool', {
      method: 'POST',
      body: JSON.stringify({ folderPath, sessionId, name, argsJson }),
    }),
  readMcpResource: (sessionId: string, uri: string) =>
    jsonFetch<{ durationMs: number; result: unknown }>('/api/mcp/read-resource', {
      method: 'POST',
      body: JSON.stringify({ sessionId, uri }),
    }),
  getMcpPrompt: (sessionId: string, name: string, argsJson: string) =>
    jsonFetch<{ durationMs: number; result: unknown }>('/api/mcp/get-prompt', {
      method: 'POST',
      body: JSON.stringify({ sessionId, name, argsJson }),
    }),
  getMcpLogs: (sessionId: string) =>
    jsonFetch<{ logs: McpLogEntry[] }>(
      `/api/mcp/logs/${encodeURIComponent(sessionId)}`
    ),
  loadTestMcpTool: (payload: {
    folderPath: string;
    sessionId: string;
    toolName: string;
    argsJson: string;
    concurrency: number;
    totalRequests: number;
  }) =>
    jsonFetch<{ result: LoadTestResult }>('/api/mcp/load-test', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getDummyMcpStatus: () =>
    jsonFetch<{ running: boolean; port: number; url: string }>('/api/mcp/dummy/status'),
  startDummyMcp: (port = 4312) =>
    jsonFetch<{ running: boolean; port: number; url: string }>('/api/mcp/dummy/start', {
      method: 'POST',
      body: JSON.stringify({ port }),
    }),
  stopDummyMcp: () =>
    jsonFetch<{ running: boolean; port: number; url: string }>('/api/mcp/dummy/stop', {
      method: 'POST',
    }),
  connectWs: (folderPath: string, url: string, headers: KeyValuePair[]) =>
    jsonFetch<{ sessionId: string; status: string; messages: WsMessage[] }>(
      '/api/ws/connect',
      {
        method: 'POST',
        body: JSON.stringify({ folderPath, url, headers }),
      }
    ),
  sendWs: (folderPath: string, sessionId: string, data: string) =>
    jsonFetch<{ messages: WsMessage[] }>('/api/ws/send', {
      method: 'POST',
      body: JSON.stringify({ folderPath, sessionId, data }),
    }),
  getWsState: (sessionId: string) =>
    jsonFetch<{ status: string; messages: WsMessage[] }>(
      `/api/ws/state/${encodeURIComponent(sessionId)}`
    ),
  disconnectWs: (sessionId: string) =>
    jsonFetch<{ ok: boolean }>('/api/ws/disconnect', {
      method: 'POST',
      body: JSON.stringify({ sessionId }),
    }),
  connectSse: (folderPath: string, url: string, headers: KeyValuePair[]) =>
    jsonFetch<{ sessionId: string; status: string; events: SseEventItem[] }>(
      '/api/sse/connect',
      {
        method: 'POST',
        body: JSON.stringify({ folderPath, url, headers }),
      }
    ),
  getSseState: (sessionId: string) =>
    jsonFetch<{ status: string; events: SseEventItem[] }>(
      `/api/sse/state/${encodeURIComponent(sessionId)}`
    ),
  disconnectSse: (sessionId: string) =>
    jsonFetch<{ ok: boolean }>('/api/sse/disconnect', {
      method: 'POST',
      body: JSON.stringify({ sessionId }),
    }),
  runCollection: (payload: CollectionRunPayload) =>
    jsonFetch<{ result: CollectionRunResult }>('/api/runner/run', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  streamRunner: async (
    payload: CollectionRunPayload & { concurrency?: number },
    onEvent: (ev: RunnerStreamEvent) => void,
    signal?: AbortSignal
  ) => {
    const res = await fetch('/api/runner/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(text || `Runner stream failed: ${res.status}`);
    }
    const reader = res.body?.getReader();
    if (!reader) return;
    const decoder = new TextDecoder();
    let buffer = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          onEvent(JSON.parse(trimmed) as RunnerStreamEvent);
        } catch {
          // ignore malformed line
        }
      }
    }
    if (buffer.trim()) {
      try {
        onEvent(JSON.parse(buffer.trim()) as RunnerStreamEvent);
      } catch {
        // ignore
      }
    }
  },
  watchProject: (folderPath: string) =>
    jsonFetch<{ stamp: number }>(
      `/api/projects/watch?folderPath=${encodeURIComponent(folderPath)}`
    ),
  getFlows: (folderPath: string) =>
    jsonFetch<{ flows: ApiFlow[] }>(
      `/api/flows?folderPath=${encodeURIComponent(folderPath)}`
    ),
  saveFlows: (folderPath: string, flows: ApiFlow[]) =>
    jsonFetch<{ flows: ApiFlow[] }>('/api/flows', {
      method: 'PUT',
      body: JSON.stringify({ folderPath, flows }),
    }),
  runFlow: (folderPath: string, flow: ApiFlow) =>
    jsonFetch<{ result: FlowRunResult }>('/api/flows/run', {
      method: 'POST',
      body: JSON.stringify({ folderPath, flow }),
    }),
  runFlowStream: async (
    folderPath: string,
    flow: ApiFlow,
    onEvent: (ev: FlowProgressEvent) => void
  ): Promise<void> => {
    const res = await fetch('/api/flows/run-stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ folderPath, flow }),
    });
    if (!res.ok || !res.body) {
      throw new Error(`Flow stream failed (${res.status})`);
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (line.trim()) {
          onEvent(JSON.parse(line) as FlowProgressEvent);
        }
      }
    }
    if (buffer.trim()) {
      onEvent(JSON.parse(buffer) as FlowProgressEvent);
    }
  },
  fetchOAuth2Token: (payload: {
    folderPath?: string;
    tokenUrl: string;
    clientId: string;
    clientSecret: string;
    scope?: string;
  }) =>
    jsonFetch<{ accessToken: string; tokenType: string; expiresIn?: number }>(
      '/api/auth/oauth2-token',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),
  runBenchmark: (payload: {
    folderPath: string;
    collectionId: string;
    iterations?: number;
    concurrency?: number;
  }) =>
    jsonFetch<{ result: CollectionBenchmarkResult }>('/api/dashboard/benchmark', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getMockStatus: () =>
    jsonFetch<{
      running: boolean;
      port: number;
      url: string;
      collectionName: string;
      routeCount: number;
    }>('/api/mock/status'),
  startMock: (folderPath: string, collectionId: string, port = 4311) =>
    jsonFetch<{
      running: boolean;
      port: number;
      url: string;
      collectionName: string;
      routeCount: number;
    }>('/api/mock/start', {
      method: 'POST',
      body: JSON.stringify({ folderPath, collectionId, port }),
    }),
  stopMock: () =>
    jsonFetch<{
      running: boolean;
      port: number;
      url: string;
      collectionName: string;
      routeCount: number;
    }>('/api/mock/stop', {
      method: 'POST',
      body: '{}',
    }),
  generateMocksFromOpenApi: (payload: { specText?: string; url?: string }) =>
    jsonFetch<{
      mockRoutes: MockRouteConfig[];
      statefulResources: StatefulMockResource[];
    }>('/api/mock/from-openapi', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getCookies: (folderPath: string) =>
    jsonFetch<{ cookies: StoredCookie[] }>(
      `/api/cookies?folderPath=${encodeURIComponent(folderPath)}`
    ),
  clearCookies: (folderPath: string) =>
    jsonFetch<{ ok: boolean }>(
      `/api/cookies?folderPath=${encodeURIComponent(folderPath)}`,
      { method: 'DELETE' }
    ),
  importDotenv: (folderPath: string, name: string, content: string) =>
    jsonFetch<{ environment: Environment }>('/api/import/dotenv', {
      method: 'POST',
      body: JSON.stringify({ folderPath, name, content }),
    }),
  getConsoleLogs: () => jsonFetch<{ logs: ConsoleLogEntry[] }>('/api/console'),
  clearConsoleLogs: () =>
    jsonFetch<{ ok: boolean }>('/api/console', { method: 'DELETE' }),
  introspectGraphql: (folderPath: string, url: string, headers: KeyValuePair[]) =>
    jsonFetch<{
      queries: Array<{ name: string; args?: Array<{ name: string }> }>;
      mutations: Array<{ name: string; args?: Array<{ name: string }> }>;
      types: Array<{ name: string; kind: string; fieldCount: number }>;
    }>('/api/graphql/introspect', {
      method: 'POST',
      body: JSON.stringify({ folderPath, url, headers }),
    }),
  inspectProto: (protoContent?: string, protoPath?: string) =>
    jsonFetch<{ services: GrpcServiceInfo[] }>('/api/grpc/inspect', {
      method: 'POST',
      body: JSON.stringify({ protoContent, protoPath }),
    }),
  invokeGrpc: (payload: {
    target: string;
    serviceFullName: string;
    methodName: string;
    payloadJson: string;
    metadata?: KeyValuePair[];
    useTls?: boolean;
    protoContent?: string;
    protoPath?: string;
  }) =>
    jsonFetch<{ durationMs: number; response: unknown }>('/api/grpc/invoke', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getMonitors: (folderPath: string) =>
    jsonFetch<{ monitors: MonitorConfig[]; runs: MonitorRunRecord[] }>(
      `/api/monitors?folderPath=${encodeURIComponent(folderPath)}`
    ),
  saveMonitors: (folderPath: string, monitors: MonitorConfig[]) =>
    jsonFetch<{ monitors: MonitorConfig[] }>('/api/monitors', {
      method: 'PUT',
      body: JSON.stringify({ folderPath, monitors }),
    }),
  runMonitorOnce: (folderPath: string, monitor: MonitorConfig) =>
    jsonFetch<{ record: MonitorRunRecord; runs: MonitorRunRecord[] }>(
      '/api/monitors/run',
      {
        method: 'POST',
        body: JSON.stringify({ folderPath, monitor }),
      }
    ),
  getMonitorRuns: () =>
    jsonFetch<{ runs: MonitorRunRecord[] }>('/api/monitors/runs'),
  startOAuth2Pkce: (payload: {
    folderPath?: string;
    authUrl: string;
    tokenUrl: string;
    clientId: string;
    clientSecret?: string;
    scope?: string;
  }) =>
    jsonFetch<{ state: string; authorizeUrl: string; redirectUri: string }>(
      '/api/auth/oauth2-pkce/start',
      { method: 'POST', body: JSON.stringify(payload) }
    ),
  getOAuth2PkceStatus: (state: string) =>
    jsonFetch<{ status: 'pending' | 'success' | 'error'; accessToken?: string; error?: string }>(
      `/api/auth/oauth2-pkce/status/${encodeURIComponent(state)}`
    ),
  getProxyStatus: () =>
    jsonFetch<{
      running: boolean;
      port: number;
      url: string;
      entries: Array<{
        id: string;
        timestamp: string;
        method: HttpMethod;
        url: string;
        status: number;
        durationMs: number;
      }>;
    }>('/api/proxy/status'),
  startProxy: (port = 8888) =>
    jsonFetch<{ running: boolean; port: number; url: string }>('/api/proxy/start', {
      method: 'POST',
      body: JSON.stringify({ port }),
    }),
  stopProxy: () =>
    jsonFetch<{ running: boolean; port: number; url: string }>('/api/proxy/stop', {
      method: 'POST',
    }),
  clearProxy: () => jsonFetch('/api/proxy/clear', { method: 'POST' }),
  saveProxyEntries: (folderPath: string, collectionId: string, entryIds: string[]) =>
    jsonFetch<{ collection: Collection; added: number }>('/api/proxy/save', {
      method: 'POST',
      body: JSON.stringify({ folderPath, collectionId, entryIds }),
    }),
  getBuiltinMcpStatus: () =>
    jsonFetch<{ running: boolean; activeSessions: number }>('/api/mcp/builtin/status'),
  startBuiltinMcp: () =>
    jsonFetch<{ running: boolean; activeSessions: number }>('/api/mcp/builtin/start', {
      method: 'POST',
    }),
  stopBuiltinMcp: () =>
    jsonFetch<{ running: boolean; activeSessions: number }>('/api/mcp/builtin/stop', {
      method: 'POST',
    }),
  getGitRepos: () => jsonFetch<{ repos: string[] }>('/api/workbench/git-helper/repos'),
  removeGitRepo: (repoPath: string) =>
    jsonFetch<{ repos: string[] }>('/api/workbench/git-helper/repos/remove', {
      method: 'POST',
      body: JSON.stringify({ repoPath }),
    }),
  openGitRepo: (repoPath?: string) =>
    jsonFetch<{
      repoRoot: string;
      branch: string;
      upstream: string;
      ahead: number;
      behind: number;
      branches: string[];
      remoteBranches: string[];
      tags: string[];
      stashes: Array<{ index: number; ref: string; message: string }>;
      statusFiles: Array<{ path: string; staged: string; unstaged: string; untracked: boolean; conflicted?: boolean }>;
      history: Array<{ hash: string; shortHash: string; author: string; date: string; subject: string }>;
      unstagedDiff: string;
      stagedDiff: string;
      savedRepos: string[];
    }>('/api/workbench/git-helper/open', {
      method: 'POST',
      body: JSON.stringify({ repoPath }),
    }),
  getGitFileDiff: (repoPath: string, filePath: string, staged?: boolean, untracked?: boolean) =>
    jsonFetch<{ diffText: string }>('/api/workbench/git-helper/file-diff', {
      method: 'POST',
      body: JSON.stringify({ repoPath, filePath, staged, untracked }),
    }),
  discardGitChanges: (repoPath: string, filePath: string, untracked?: boolean) =>
    jsonFetch<Awaited<ReturnType<typeof api.openGitRepo>>>('/api/workbench/git-helper/discard', {
      method: 'POST',
      body: JSON.stringify({ repoPath, filePath, untracked }),
    }),
  getGitCommitDetails: (repoPath: string, hash: string) =>
    jsonFetch<{
      hash: string;
      author: string;
      date: string;
      subject: string;
      body: string;
      files: string[];
      diffText: string;
    }>('/api/workbench/git-helper/commit-details', {
      method: 'POST',
      body: JSON.stringify({ repoPath, hash }),
    }),
  deleteGitBranch: (repoPath: string, branch: string, force?: boolean) =>
    jsonFetch<{ output: string; snapshot: Awaited<ReturnType<typeof api.openGitRepo>> }>(
      '/api/workbench/git-helper/delete-branch',
      { method: 'POST', body: JSON.stringify({ repoPath, branch, force }) }
    ),
  rebaseGitBranch: (repoPath: string, ontoBranch: string) =>
    jsonFetch<{ output: string; snapshot: Awaited<ReturnType<typeof api.openGitRepo>> }>(
      '/api/workbench/git-helper/rebase',
      { method: 'POST', body: JSON.stringify({ repoPath, ontoBranch }) }
    ),
  fetchGitRemote: (repoPath: string) =>
    jsonFetch<{ output: string; snapshot: Awaited<ReturnType<typeof api.openGitRepo>> }>(
      '/api/workbench/git-helper/fetch',
      { method: 'POST', body: JSON.stringify({ repoPath }) }
    ),
  stashGitChanges: (repoPath: string, message?: string) =>
    jsonFetch<{ output: string; snapshot: Awaited<ReturnType<typeof api.openGitRepo>> }>(
      '/api/workbench/git-helper/stash/create',
      { method: 'POST', body: JSON.stringify({ repoPath, message }) }
    ),
  applyGitStash: (repoPath: string, index: number, pop?: boolean) =>
    jsonFetch<{ output: string; snapshot: Awaited<ReturnType<typeof api.openGitRepo>> }>(
      '/api/workbench/git-helper/stash/apply',
      { method: 'POST', body: JSON.stringify({ repoPath, index, pop }) }
    ),
  dropGitStash: (repoPath: string, index: number) =>
    jsonFetch<{ output: string; snapshot: Awaited<ReturnType<typeof api.openGitRepo>> }>(
      '/api/workbench/git-helper/stash/drop',
      { method: 'POST', body: JSON.stringify({ repoPath, index }) }
    ),
  stageGitFiles: (repoPath: string, paths?: string[]) =>
    jsonFetch<ReturnType<typeof api.openGitRepo> extends Promise<infer T> ? T : never>(
      '/api/workbench/git-helper/stage',
      { method: 'POST', body: JSON.stringify({ repoPath, paths }) }
    ),
  unstageGitFiles: (repoPath: string, paths?: string[]) =>
    jsonFetch<ReturnType<typeof api.openGitRepo> extends Promise<infer T> ? T : never>(
      '/api/workbench/git-helper/unstage',
      { method: 'POST', body: JSON.stringify({ repoPath, paths }) }
    ),
  commitGitChanges: (repoPath: string, message: string) =>
    jsonFetch<{ output: string; snapshot: Awaited<ReturnType<typeof api.openGitRepo>> }>(
      '/api/workbench/git-helper/commit',
      { method: 'POST', body: JSON.stringify({ repoPath, message }) }
    ),
  getGitCommitDiff: (repoPath: string, hash: string) =>
    jsonFetch<{ diffText: string }>('/api/workbench/git-helper/commit-diff', {
      method: 'POST',
      body: JSON.stringify({ repoPath, hash }),
    }),
  compareGitRefs: (repoPath: string, baseRef: string, targetRef: string) =>
    jsonFetch<{
      diffText: string;
      commits: Array<{ hash: string; shortHash: string; author: string; date: string; subject: string }>;
      files: Array<{ path: string; status: string; insertions: number; deletions: number; area: string }>;
    }>('/api/workbench/git-helper/compare', {
      method: 'POST',
      body: JSON.stringify({ repoPath, baseRef, targetRef }),
    }),
  checkoutGitBranch: (repoPath: string, branch: string, createNew?: boolean, startPoint?: string) =>
    jsonFetch<{ output: string; snapshot: Awaited<ReturnType<typeof api.openGitRepo>> }>(
      '/api/workbench/git-helper/checkout',
      { method: 'POST', body: JSON.stringify({ repoPath, branch, createNew, startPoint }) }
    ),
  mergeGitBranch: (repoPath: string, sourceBranch: string) =>
    jsonFetch<{ output: string; snapshot: Awaited<ReturnType<typeof api.openGitRepo>> }>(
      '/api/workbench/git-helper/merge',
      { method: 'POST', body: JSON.stringify({ repoPath, sourceBranch }) }
    ),
  pullGitBranch: (repoPath: string, remote?: string, branch?: string) =>
    jsonFetch<{ output: string; snapshot: Awaited<ReturnType<typeof api.openGitRepo>> }>(
      '/api/workbench/git-helper/pull',
      { method: 'POST', body: JSON.stringify({ repoPath, remote, branch }) }
    ),
  pushGitBranch: (repoPath: string, remote?: string, branch?: string) =>
    jsonFetch<{ output: string; snapshot: Awaited<ReturnType<typeof api.openGitRepo>> }>(
      '/api/workbench/git-helper/push',
      { method: 'POST', body: JSON.stringify({ repoPath, remote, branch }) }
    ),
  squashGitCommits: (repoPath: string, count: number, message: string) =>
    jsonFetch<{ output: string; snapshot: Awaited<ReturnType<typeof api.openGitRepo>> }>(
      '/api/workbench/git-helper/squash',
      { method: 'POST', body: JSON.stringify({ repoPath, count, message }) }
    ),
  cherryPickGitCommit: (repoPath: string, hash: string) =>
    jsonFetch<{ output: string; snapshot: Awaited<ReturnType<typeof api.openGitRepo>> }>(
      '/api/workbench/git-helper/cherry-pick',
      { method: 'POST', body: JSON.stringify({ repoPath, hash }) }
    ),
  revertGitCommit: (repoPath: string, hash: string) =>
    jsonFetch<{ output: string; snapshot: Awaited<ReturnType<typeof api.openGitRepo>> }>(
      '/api/workbench/git-helper/revert',
      { method: 'POST', body: JSON.stringify({ repoPath, hash }) }
    ),
  readGitConflict: (repoPath: string, filePath: string) =>
    jsonFetch<{ content: string }>('/api/workbench/git-helper/conflict/read', {
      method: 'POST',
      body: JSON.stringify({ repoPath, filePath }),
    }),
  resolveGitConflict: (
    repoPath: string,
    filePath: string,
    resolution: 'ours' | 'theirs' | 'both' | 'custom',
    customContent?: string
  ) =>
    jsonFetch<Awaited<ReturnType<typeof api.openGitRepo>>>('/api/workbench/git-helper/conflict/resolve', {
      method: 'POST',
      body: JSON.stringify({ repoPath, filePath, resolution, customContent }),
    }),
  readGitDiff: (payload: { repoPath?: string; scope?: 'all' | 'staged' | 'unstaged' | 'branch'; baseBranch?: string }) =>
    jsonFetch<{ branch: string; repoRoot: string; diffText: string; statusSummary: string }>(
      '/api/workbench/git-helper/read-diff',
      { method: 'POST', body: JSON.stringify(payload) }
    ),
  draftGitArtifacts: (payload: { diffText: string; style?: 'conventional' | 'simple' | 'detailed'; baseBranch?: string }) =>
    jsonFetch<{
      commitMessage: string;
      prDescription: string;
      releaseNotes: string;
      stats: {
        filesChanged: number;
        insertions: number;
        deletions: number;
        inferredType: string;
        inferredScope: string;
        areas: string[];
        files: Array<{ path: string; status: string; insertions: number; deletions: number; area: string }>;
      };
    }>('/api/workbench/git-helper/draft', { method: 'POST', body: JSON.stringify(payload) }),
  listWebhookBins: () =>
    jsonFetch<{ bins: import('../shared/workbenchTypes').WebhookBin[] }>('/api/webhooks/bins'),
  createWebhookBin: (payload: {
    name?: string;
    slug?: string;
    description?: string;
    statusCode?: number;
    responseBody?: string;
    secret?: string;
  }) =>
    jsonFetch<{ bin: import('../shared/workbenchTypes').WebhookBin }>('/api/webhooks/bins', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateWebhookBin: (
    id: string,
    payload: {
      name?: string;
      description?: string;
      statusCode?: number;
      responseBody?: string;
      secret?: string;
    }
  ) =>
    jsonFetch<{ bin: import('../shared/workbenchTypes').WebhookBin }>(`/api/webhooks/bins/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteWebhookBin: (id: string) =>
    jsonFetch<{ deleted: boolean }>(`/api/webhooks/bins/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  listWebhookCaptures: (binId: string, limit = 200) =>
    jsonFetch<{ captures: import('../shared/workbenchTypes').WebhookCapture[] }>(
      `/api/webhooks/bins/${encodeURIComponent(binId)}/captures?limit=${limit}`
    ),
  clearWebhookCaptures: (binId: string) =>
    jsonFetch<{ ok: boolean }>(`/api/webhooks/bins/${encodeURIComponent(binId)}/captures`, {
      method: 'DELETE',
    }),
  deleteWebhookCapture: (id: string) =>
    jsonFetch<{ deleted: boolean }>(`/api/webhooks/captures/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  replayWebhookCapture: (id: string, targetUrl: string) =>
    jsonFetch<{ status: number; statusText: string; durationMs: number; body: string }>(
      `/api/webhooks/captures/${encodeURIComponent(id)}/replay`,
      {
        method: 'POST',
        body: JSON.stringify({ targetUrl }),
      }
    ),
};
