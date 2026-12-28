export type HttpMethod =
  | 'GET'
  | 'POST'
  | 'PUT'
  | 'PATCH'
  | 'DELETE'
  | 'HEAD'
  | 'OPTIONS';

export interface FormDataFileItem {
  fileName: string;
  fileMime: string;
  fileBase64: string;
}

export interface KeyValuePair {
  id: string;
  key: string;
  value: string;
  enabled: boolean;
  description?: string;
  secret?: boolean;
  type?: 'text' | 'file' | 'json' | 'number' | 'boolean' | 'xml' | 'multiline';
  contentType?: string;
  fileName?: string;
  fileMime?: string;
  fileBase64?: string;
  files?: FormDataFileItem[];
}

export interface AuthConfig {
  type: 'inherit' | 'none' | 'bearer' | 'basic' | 'apikey' | 'oauth2' | 'awsv4';
  bearerToken?: string;
  basicUsername?: string;
  basicPassword?: string;
  apiKeyName?: string;
  apiKeyValue?: string;
  apiKeyIn?: 'header' | 'query';
  oauth2TokenUrl?: string;
  oauth2AuthUrl?: string;
  oauth2ClientId?: string;
  oauth2ClientSecret?: string;
  oauth2Scope?: string;
  awsAccessKeyId?: string;
  awsSecretAccessKey?: string;
  awsRegion?: string;
  awsService?: string;
  awsSessionToken?: string;
}

export interface BodyConfig {
  mode: 'none' | 'json' | 'raw' | 'urlencoded' | 'formdata' | 'binary' | 'graphql';
  raw?: string;
  rawLanguage?: 'json' | 'text' | 'xml' | 'html' | 'javascript';
  urlencoded?: KeyValuePair[];
  formdata?: KeyValuePair[];
  binaryFileName?: string;
  binaryMime?: string;
  binaryBase64?: string;
  graphqlQuery?: string;
  graphqlVariables?: string;
}

export interface SavedExample {
  id: string;
  name: string;
  status: number;
  statusText: string;
  headers: Record<string, string>;
  body: string;
  createdAt: string;
}

export interface HttpRequestItem {
  id: string;
  kind: 'http';
  name: string;
  method: HttpMethod;
  url: string;
  params: KeyValuePair[];
  pathParams: KeyValuePair[];
  headers: KeyValuePair[];
  auth: AuthConfig;
  body: BodyConfig;
  preRequestScript?: string;
  postResponseScript?: string;
  responseSchema?: string;
  examples?: SavedExample[];
  description?: string;
}

export interface CollectionFolder {
  id: string;
  name: string;
  auth?: AuthConfig;
  headers?: KeyValuePair[];
  variables?: KeyValuePair[];
  preRequestScript?: string;
  postResponseScript?: string;
  folders: CollectionFolder[];
  requests: HttpRequestItem[];
}

export interface Collection {
  id: string;
  name: string;
  description?: string;
  auth?: AuthConfig;
  headers?: KeyValuePair[];
  preRequestScript?: string;
  postResponseScript?: string;
  variables: KeyValuePair[];
  environments?: Environment[];
  activeEnvironmentId?: string | null;
  folders: CollectionFolder[];
  requests: HttpRequestItem[];
  mockRoutes?: MockRouteConfig[];
  statefulResources?: StatefulMockResource[];
  importSource?: CollectionImportSource;
}

export interface CollectionImportSource {
  kind: 'url' | 'file';
  location: string;
  format?: 'openapi' | 'postman' | 'har';
  lastSyncedAt?: string;
}

export interface Environment {
  id: string;
  name: string;
  variables: KeyValuePair[];
}

export interface ProjectSettings {
  timeoutMs: number;
  verifySsl: boolean;
  followRedirects: boolean;
  certPemPath?: string;
  keyPemPath?: string;
  pfxPath?: string;
  passphrase?: string;
}

export interface ProjectMeta {
  id: string;
  name: string;
  settings: ProjectSettings;
  activeEnvironmentId: string | null;
  auth?: AuthConfig;
  headers?: KeyValuePair[];
  variables?: KeyValuePair[];
  preRequestScript?: string;
  postResponseScript?: string;
  mockRoutes?: MockRouteConfig[];
  statefulResources?: StatefulMockResource[];
}

export interface StatefulMockResource {
  id: string;
  enabled: boolean;
  name: string;
  basePath: string;
  idField?: string;
  seedJson: string;
}

export interface MockRouteConfig {
  id: string;
  enabled: boolean;
  name: string;
  method: HttpMethod | '*';
  path: string;
  status: number;
  delayMs?: number;
  headers: KeyValuePair[];
  requiredParams?: KeyValuePair[];
  requiredQuery?: KeyValuePair[];
  responseBody: string;
  validationScript?: string;
}

export interface ProjectData {
  id: string;
  name: string;
  folderPath: string;
  settings: ProjectSettings;
  collections: Collection[];
  environments: Environment[];
  activeEnvironmentId: string | null;
  auth?: AuthConfig;
  headers?: KeyValuePair[];
  variables?: KeyValuePair[];
  preRequestScript?: string;
  postResponseScript?: string;
  mockRoutes?: MockRouteConfig[];
  statefulResources?: StatefulMockResource[];
}

export interface StatefulMockResource {
  id: string;
  enabled: boolean;
  name: string;
  basePath: string;
  idField?: string;
  seedJson: string;
}

export interface MockRouteConfig {
  id: string;
  enabled: boolean;
  name: string;
  method: HttpMethod | '*';
  path: string;
  status: number;
  delayMs?: number;
  headers: KeyValuePair[];
  requiredParams?: KeyValuePair[];
  requiredQuery?: KeyValuePair[];
  responseBody: string;
  validationScript?: string;
}

export interface HistoryEntry {
  id: string;
  timestamp: string;
  method: HttpMethod;
  url: string;
  resolvedUrl: string;
  status: number;
  statusText: string;
  durationMs: number;
  sizeBytes: number;
  requestSnapshot: HttpRequestItem;
}

export interface RecentFolder {
  path: string;
  name: string;
  lastOpenedAt: string;
  exists?: boolean;
}

export interface FeatureToggles {
  http: boolean;
  flows: boolean;
  mcp: boolean;
  ws: boolean;
  grpc: boolean;
  runner: boolean;
  monitors: boolean;
  mock: boolean;
  loadTest: boolean;
  environments: boolean;
  workbench?: boolean;
  gitHelper?: boolean;
  browserRecorder?: boolean;
  folderCompare?: boolean;
  smtpCatcher?: boolean;
  fakeDataGen?: boolean;
  harCurlAnalyzer?: boolean;
  smartNotes?: boolean;
  releaseChecklist?: boolean;
  tableDesigner?: boolean;
  portInspector?: boolean;
  webhookCatcher?: boolean;
}

export interface AppSettings {
  theme: 'dark' | 'light';
  accent: 'indigo' | 'emerald' | 'amber' | 'rose';
  splitLayout: 'vertical' | 'horizontal';
  compactSidebar?: boolean;
  colorizeMethods?: boolean;
  editorFontSize: number;
  tabSize: number;
  wordWrap: boolean;
  showLineNumbers?: boolean;
  autoClosePairs?: boolean;
  autoFormatJson?: boolean;
  defaultTimeoutMs: number;
  defaultVerifySsl?: boolean;
  defaultFollowRedirects?: boolean;
  maxRedirects?: number;
  defaultUserAgent?: string;
  noCacheHeader?: boolean;
  defaultHeaders?: KeyValuePair[];
  historyLimit?: number;
  proxyUrl?: string;
  previewCapKb: number;
  defaultConcurrency?: number;
  defaultFlowDelayMs?: number;
  flowStopOnError?: boolean;
  mcpTimeoutMs?: number;
  pinnedTools?: string[];
  recentTools?: string[];
  features?: FeatureToggles;
}

export interface GlobalConfig {
  recentFolders: RecentFolder[];
  activeFolderPath: string | null;
  globalVariables: KeyValuePair[];
  theme: 'dark' | 'light';
  settings?: AppSettings;
}

export interface TestAssertionResult {
  name: string;
  passed: boolean;
  error?: string;
}

export interface ExecuteRequestPayload {
  request: HttpRequestItem;
  collectionId?: string;
  folderAuth?: AuthConfig;
  projectFolderPath?: string;
}

export interface ExecuteResponsePayload {
  ok: boolean;
  status: number;
  statusText: string;
  durationMs: number;
  sizeBytes: number;
  resolvedUrl: string;
  requestHeaders: Record<string, string>;
  headers: Record<string, string>;
  cookies: Array<{ name: string; value: string; raw: string }>;
  body: string;
  contentType: string;
  error?: string;
  testResults?: TestAssertionResult[];
  scriptLogs?: string[];
  envUpdates?: Record<string, string>;
  visualizerHtml?: string;
  schemaErrors?: string[];
}

export interface StoredCookie {
  domain: string;
  hostOnly?: boolean;
  path?: string;
  secure?: boolean;
  expiresAt?: number;
  name: string;
  value: string;
  raw: string;
}

export interface EndpointBenchmarkStat {
  requestId: string;
  name: string;
  method: HttpMethod;
  url: string;
  count: number;
  successCount: number;
  failCount: number;
  minMs: number;
  avgMs: number;
  p95Ms: number;
  maxMs: number;
  avgBytes: number;
  testsPassed: number;
  testsFailed: number;
}

export interface CollectionBenchmarkResult {
  collectionName: string;
  totalRequests: number;
  succeeded: number;
  failed: number;
  successRate: number;
  totalTests: number;
  passedTests: number;
  failedTests: number;
  totalDurationMs: number;
  rps: number;
  minMs: number;
  avgMs: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  maxMs: number;
  totalBytes: number;
  statusCounts: Record<string, number>;
  endpoints: EndpointBenchmarkStat[];
}

export interface ConsoleLogEntry {
  id: string;
  timestamp: string;
  source: 'http' | 'script' | 'mcp' | 'ws' | 'flow' | 'monitor' | 'grpc' | 'system';
  level: 'info' | 'warn' | 'error';
  summary: string;
  detail?: string;
}

export interface MonitorConfig {
  id: string;
  name: string;
  targetType: 'collection' | 'flow';
  targetId: string;
  intervalSec: number;
  enabled: boolean;
  lastRunAt?: string;
}

export interface MonitorRunRecord {
  id: string;
  monitorId: string;
  timestamp: string;
  ok: boolean;
  durationMs: number;
  summary: string;
}

export interface GrpcServiceInfo {
  fullName: string;
  methods: Array<{
    name: string;
    requestType: string;
    responseType: string;
    requestStream: boolean;
    responseStream: boolean;
  }>;
}

export interface WorkspaceExportBundle {
  format: 'DevForgeWorkbench-workspace-v1';
  exportedAt: string;
  projectName: string;
  settings: ProjectSettings;
  collections: Collection[];
  environments: Environment[];
}

export interface LoadTestPayload {
  request: HttpRequestItem;
  collectionId?: string;
  folderAuth?: AuthConfig;
  projectFolderPath?: string;
  concurrency: number;
  totalRequests?: number;
  durationSeconds?: number;
}

export interface LoadTestResult {
  totalRequests: number;
  succeeded: number;
  failed: number;
  totalDurationMs: number;
  rps: number;
  minMs: number;
  avgMs: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  maxMs: number;
  totalBytes: number;
  statusCounts: Record<string, number>;
  sampleErrors: string[];
  latencyBuckets?: Array<{ label: string; count: number }>;
  latencyTimeline?: number[];
  recentCalls?: LoadTestCallSample[];
}

export interface LoadTestCallSample {
  index: number;
  status: number;
  durationMs: number;
  sizeBytes: number;
  ok: boolean;
  bodyPreview: string;
  error?: string;
}

export interface McpServerProfile {
  id: string;
  name: string;
  folderPath?: string;
  transport: 'stdio' | 'http';
  command?: string;
  args?: string;
  cwd?: string;
  env?: KeyValuePair[];
  url?: string;
  headers?: KeyValuePair[];
  validateSsl?: boolean;
  savedToolArgs?: Record<string, string>;
}

export interface McpFolderEnvs {
  folderPath: string;
  environments: Environment[];
  activeEnvironmentId: string | null;
}

export interface McpToolInfo {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

export interface McpResourceInfo {
  uri: string;
  name: string;
  description?: string;
  mimeType?: string;
}

export interface McpPromptInfo {
  name: string;
  description?: string;
  arguments?: Array<{ name: string; description?: string; required?: boolean }>;
}

export interface McpSessionInfo {
  sessionId: string;
  profileId: string;
  serverName: string;
  serverVersion: string;
  capabilities: Record<string, unknown>;
  tools: McpToolInfo[];
  resources: McpResourceInfo[];
  prompts: McpPromptInfo[];
}

export interface McpLogEntry {
  timestamp: string;
  level: 'info' | 'stderr' | 'rpc' | 'error';
  message: string;
}

export interface WsMessage {
  id: string;
  timestamp: string;
  direction: 'sent' | 'received' | 'system';
  data: string;
}

export interface SseEventItem {
  id: string;
  timestamp: string;
  event: string;
  eventId?: string;
  data: string;
}

export interface CollectionRunPayload {
  folderPath: string;
  collectionId: string;
  folderId?: string;
  iterations?: number;
  delayMs?: number;
  dataRows?: Array<Record<string, string>>;
}

export interface CollectionRunItemResult {
  iteration: number;
  requestId: string;
  name: string;
  method: HttpMethod;
  url: string;
  status: number;
  durationMs: number;
  sizeBytes?: number;
  tests: TestAssertionResult[];
  error?: string;
  response?: ExecuteResponsePayload;
}

export interface CollectionRunResult {
  collectionName: string;
  totalRequests: number;
  totalTests: number;
  passedTests: number;
  failedTests: number;
  durationMs: number;
  items: CollectionRunItemResult[];
}

export type RunnerStreamEvent =
  | { type: 'start'; total: number; collectionName: string }
  | {
    type: 'item';
    item: CollectionRunItemResult;
    completed: number;
    total: number;
    elapsedMs: number;
  }
  | { type: 'done'; stats?: CollectionBenchmarkResult; result?: CollectionRunResult }
  | { type: 'error'; error: string };

export interface FlowExtraction {
  id: string;
  varName: string;
  source: 'body' | 'header' | 'status';
  path: string; // e.g. "data.id" or "items.0.token"
}

export type FlowStepKind = 'request' | 'parallel' | 'loop' | 'delay' | 'condition';

export interface FlowStep {
  id: string;
  kind?: FlowStepKind;
  name: string;
  request: HttpRequestItem;
  extractions: FlowExtraction[];
  delayMs?: number;
  stopOnError?: boolean;
  branches?: FlowStep[];
  children?: FlowStep[];
  loopCount?: number;
  loopOverVar?: string;
  conditionExpr?: string;
  thenSteps?: FlowStep[];
  elseSteps?: FlowStep[];
}

export interface ApiFlow {
  id: string;
  name: string;
  description?: string;
  steps: FlowStep[];
}

export interface FlowStepResult {
  stepId: string;
  name: string;
  method: HttpMethod;
  resolvedUrl: string;
  status: number;
  ok: boolean;
  durationMs: number;
  extractedVars: Record<string, string>;
  tests: TestAssertionResult[];
  responseBody: string;
  error?: string;
  response?: ExecuteResponsePayload;
}

export interface FlowRunResult {
  flowId: string;
  flowName: string;
  ok: boolean;
  totalDurationMs: number;
  stepResults: FlowStepResult[];
}

export type FlowProgressEvent =
  | { type: 'step-start'; stepId: string; name: string }
  | { type: 'step-done'; result: FlowStepResult }
  | { type: 'flow-done'; result: FlowRunResult }
  | { type: 'error'; error: string };

export type RealtimeChannel =
  | 'http'
  | 'runner'
  | 'loadtest'
  | 'flow'
  | 'mcp'
  | 'ws'
  | 'sse'
  | 'grpc'
  | 'monitor'
  | 'console'
  | 'proxy';

export type RealtimeEvent =
  | {
    channel: 'console';
    timestamp: string;
    entry: ConsoleLogEntry;
  }
  | {
    channel: 'http';
    timestamp: string;
    phase: 'start' | 'done' | 'error';
    method: HttpMethod;
    url: string;
    status?: number;
    durationMs?: number;
    error?: string;
  }
  | {
    channel: 'loadtest';
    timestamp: string;
    runId: string;
    phase: 'start' | 'tick' | 'done';
    completed: number;
    total: number;
    succeeded: number;
    failed: number;
    elapsedMs: number;
    rps: number;
    avgMs: number;
    p95Ms: number;
    statusCounts: Record<string, number>;
    result?: LoadTestResult;
  }
  | {
    channel: 'runner';
    timestamp: string;
    runId: string;
    event: RunnerStreamEvent;
  }
  | {
    channel: 'flow';
    timestamp: string;
    flowId: string;
    event: FlowProgressEvent;
  }
  | {
    channel: 'mcp';
    timestamp: string;
    sessionId: string;
    phase: 'connecting' | 'connected' | 'disconnected' | 'log' | 'call-start' | 'call-done';
    serverName?: string;
    toolName?: string;
    durationMs?: number;
    ok?: boolean;
    log?: McpLogEntry;
  }
  | {
    channel: 'ws';
    timestamp: string;
    sessionId: string;
    phase: 'open' | 'message' | 'close' | 'error';
    message?: WsMessage;
  }
  | {
    channel: 'sse';
    timestamp: string;
    sessionId: string;
    phase: 'open' | 'event' | 'close' | 'error';
    event?: SseEventItem;
  }
  | {
    channel: 'grpc';
    timestamp: string;
    phase: 'start' | 'done' | 'error';
    service: string;
    method: string;
    durationMs?: number;
    error?: string;
  }
  | {
    channel: 'monitor';
    timestamp: string;
    monitorId: string;
    record: MonitorRunRecord;
  }
  | {
    channel: 'proxy';
    timestamp: string;
    entry: {
      id: string;
      timestamp: string;
      method: HttpMethod;
      url: string;
      status: number;
      durationMs: number;
    };
  };
