import type { Environment } from '../../shared/types.js';
import type { BaseEntity } from './BaseEntity.js';

export interface EnvironmentEntity extends BaseEntity {
  folderPath: string;
  environment: Environment;
}
