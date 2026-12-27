import type { BaseEntity } from './BaseEntity.js';

export interface ServiceBusEntityRecord extends BaseEntity {
  name: string;
  kind: 'queue' | 'topic';
  entityCreatedAt: string;
}
