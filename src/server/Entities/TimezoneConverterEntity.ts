import type { BaseEntity } from './BaseEntity.js';

export interface TimezoneConverterEntity extends BaseEntity {
  name: string;
  payload: string;
}
