import type { Collection } from '../../shared/types.js';
import type { BaseEntity } from './BaseEntity.js';

export interface CollectionEntity extends BaseEntity {
  folderPath: string;
  collection: Collection;
}
