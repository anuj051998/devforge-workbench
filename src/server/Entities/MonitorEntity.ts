import type { MonitorConfig } from '../../shared/types.js';
import type { BaseEntity } from './BaseEntity.js';

export interface MonitorEntity extends BaseEntity {
  folderPath: string;
  monitor: MonitorConfig;
}
