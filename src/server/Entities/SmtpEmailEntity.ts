import type { BaseEntity } from './BaseEntity.js';

export interface SmtpEmailEntity extends BaseEntity {
  from: string;
  to: string[];
  subject: string;
  headers: Record<string, string>;
  textBody: string;
  htmlBody: string;
  raw: string;
  sizeBytes: number;
  receivedAt: string;
}
