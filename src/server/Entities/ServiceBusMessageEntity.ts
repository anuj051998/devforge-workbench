import type { ServiceBusMessageRecord } from '../serviceBusEmulator.js';
import type { BaseEntity } from './BaseEntity.js';

export interface ServiceBusMessageEntity extends BaseEntity {
  entity: string;
  message: ServiceBusMessageRecord;
}
