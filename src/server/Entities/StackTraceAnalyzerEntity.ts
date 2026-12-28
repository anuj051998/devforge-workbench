import type { BaseEntity } from './BaseEntity.js';

export interface StackTraceAnalyzerEntity extends BaseEntity {
  name: string;
  payload: string;
}
