export type WorkbenchTabId =
  | 'diagrams'
  | 'json-query'
  | 'diff'
  | 'json'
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
