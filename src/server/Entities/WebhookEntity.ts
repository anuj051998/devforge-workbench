import type { BaseEntity } from './BaseEntity.js';

export interface WebhookBinEntity extends BaseEntity {
  name: string;
  slug: string;
  description?: string;
  statusCode: number;
  responseHeaders: Record<string, string>;
  responseBody: string;
  secret?: string;
}

export interface WebhookCaptureEntity extends BaseEntity {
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
