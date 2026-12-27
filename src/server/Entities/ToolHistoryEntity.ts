import type { BaseEntity } from './BaseEntity.js';

export interface ToolHistoryEntity extends BaseEntity {
  tool: string;
  summary: string;
  request: unknown;
  response: unknown;
}
