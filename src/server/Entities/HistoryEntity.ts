import type { HistoryEntry } from '../../shared/types.js';
import type { BaseEntity } from './BaseEntity.js';

export interface HistoryEntity extends BaseEntity {
  folderPath: string;
  entry: HistoryEntry;
}
