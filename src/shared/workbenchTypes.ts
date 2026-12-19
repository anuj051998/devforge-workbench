export type WorkbenchTabId =
  | 'diagrams'
  | 'diff'
  | 'json'
  | 'regex-cron'
  | 'cert';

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
