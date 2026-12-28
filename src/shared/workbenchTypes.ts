export type WorkbenchTabId =
  | 'diagrams'
  | 'json-query'
  | 'diff'
  | 'json'
  | 'folder-compare'
  | 'svg-color-studio'
  | 'text-transformer'
  | 'log-viewer'
  | 'git-helper'
  | 'har-curl-analyzer'
  | 'webhook-catcher'
  | 'image-compressor'
  | 'qr-studio'
  | 'toolbox-jwt'
  | 'toolbox-conv'
  | 'json-to-sql'
  | 'stack-trace-analyzer'
  | 'image-color-picker'
  | 'timezone-converter'
  | 'toolbox';

export interface JsonQueryResult {
  columns: string[];
  rows: Array<Record<string, unknown>>;
  rawResult?: unknown;
  rowCount: number;
  durationMs: number;
  error?: string;
}

export interface ToolsSeed {
  tab: WorkbenchTabId;
  key: number;
  jsonText?: string;
  diffLeft?: string;
  diffRight?: string;
  flowId?: string;
}

export interface SavedDiagram {
  id: string;
  name: string;
  type: 'flowchart' | 'sequence' | 'er' | 'state' | 'class' | 'other';
  code: string;
  updatedAt: string;
}

export interface CertInspectItem {
  index: number;
  subject: string;
  issuer: string;
  validFrom: string;
  validTo: string;
  daysRemaining: number;
  isExpired: boolean;
  serialNumber: string;
  fingerprint256: string;
  subjectAltName?: string;
  ca: boolean;
}

export interface CertInspectResponse {
  certificates: CertInspectItem[];
  error?: string;
}

export interface ShadowReplayRequestItem {
  id: string;
  name: string;
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS';
  urlOrPath: string;
  headers?: Record<string, string>;
  body?: string;
}

export interface ShadowReplayPayload {
  baseUrlA: string;
  baseUrlB: string;
  labelA?: string;
  labelB?: string;
  headersA?: Record<string, string>;
  headersB?: Record<string, string>;
  ignoreFields?: string[];
  requests: ShadowReplayRequestItem[];
}

export interface ShadowFieldDiff {
  path: string;
  kind: 'missing_in_shadow' | 'extra_in_shadow' | 'type_mismatch' | 'value_mismatch';
  leftVal?: unknown;
  rightVal?: unknown;
}

export interface ShadowTargetOutcome {
  status: number;
  durationMs: number;
  bodyText: string;
  parsedJson?: unknown;
  error?: string;
}

export interface ShadowReplayResultItem {
  id: string;
  name: string;
  method: ShadowReplayRequestItem['method'];
  path: string;
  verdict: 'match' | 'drift' | 'breaking' | 'error';
  statusMatch: boolean;
  latencyDeltaMs: number;
  left: ShadowTargetOutcome;
  right: ShadowTargetOutcome;
  diffs: ShadowFieldDiff[];
}

export interface ShadowReplayResponse {
  summary: {
    total: number;
    matches: number;
    drifts: number;
    breaking: number;
    errors: number;
    avgLatencyDeltaMs: number;
  };
  results: ShadowReplayResultItem[];
}

export interface SequenceTrafficItem {
  id: string;
  timestamp?: string;
  method: ShadowReplayRequestItem['method'];
  url: string;
  status: number;
  durationMs: number;
  requestHeaders?: Record<string, string>;
  requestBody?: string;
  responseBody?: string;
}

export interface SequenceGeneratePayload {
  items: SequenceTrafficItem[];
  groupBy?: 'host' | 'prefix';
  clientLabel?: string;
  title?: string;
}

export interface SequenceGenerateResponse {
  mermaidCode: string;
  participants: string[];
  callCount: number;
  errorCount: number;
}

export type FolderCompareMode = 'content' | 'text-normalized' | 'metadata';

export type FolderCompareStatus =
  | 'identical'
  | 'modified'
  | 'left-only'
  | 'right-only'
  | 'type-mismatch';

export interface FolderCompareEntry {
  relativePath: string;
  name: string;
  isDir: boolean;
  status: FolderCompareStatus;
  leftExists: boolean;
  rightExists: boolean;
  leftSize?: number;
  rightSize?: number;
  leftMtime?: string;
  rightMtime?: string;
  leftHash?: string;
  rightHash?: string;
  isBinary?: boolean;
  addedLines?: number;
  removedLines?: number;
}

export interface FolderCompareStats {
  totalFiles: number;
  identical: number;
  modified: number;
  leftOnly: number;
  rightOnly: number;
  typeMismatch: number;
  dirs: number;
}

export interface FolderCompareResponse {
  leftPath: string;
  rightPath: string;
  rightGitRef?: string;
  mode: FolderCompareMode;
  durationMs: number;
  stats: FolderCompareStats;
  entries: FolderCompareEntry[];
}

export interface FolderFileDiffResponse {
  relativePath: string;
  isBinary: boolean;
  leftExists: boolean;
  rightExists: boolean;
  leftText: string;
  rightText: string;
  leftSize?: number;
  rightSize?: number;
  leftHash?: string;
  rightHash?: string;
  leftImageDataUrl?: string;
  rightImageDataUrl?: string;
  truncated?: boolean;
}

export type FolderSyncDirection =
  | 'left-to-right'
  | 'right-to-left'
  | 'newer-wins';

export interface FolderSyncPlanItem {
  relativePath: string;
  action: 'create' | 'overwrite' | 'delete';
  targetSide: 'left' | 'right';
  isDir: boolean;
  size?: number;
}

export interface FolderSyncPlanResponse {
  direction: FolderSyncDirection;
  items: FolderSyncPlanItem[];
  summary: {
    create: number;
    overwrite: number;
    delete: number;
  };
}

export interface WebhookBin {
  id: string;
  name: string;
  slug: string;
  description?: string;
  statusCode: number;
  responseHeaders: Record<string, string>;
  responseBody: string;
  secret?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface WebhookCapture {
  id: string;
  binId: string;
  method: string;
  path: string;
  query: Record<string, string>;
  headers: Record<string, string>;
  body: string;
  contentType: string;
  sizeBytes: number;
  ip: string;
  hmacValid?: boolean;
  receivedAt: string;
}
