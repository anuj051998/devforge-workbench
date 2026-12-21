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
};
