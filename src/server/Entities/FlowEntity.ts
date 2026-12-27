import type { ApiFlow } from '../../shared/types.js';
import type { BaseEntity } from './BaseEntity.js';

export interface FlowEntity extends BaseEntity {
  folderPath: string;
  flow: ApiFlow;
}
