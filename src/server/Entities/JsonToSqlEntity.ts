import type { BaseEntity } from './BaseEntity.js';

export interface JsonToSqlEntity extends BaseEntity {
  name: string;
  payload: string;
}
