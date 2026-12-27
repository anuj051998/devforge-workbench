import type { GlobalConfig } from '../../shared/types.js';
import type { BaseEntity } from './BaseEntity.js';

export interface GlobalConfigEntity extends BaseEntity, GlobalConfig {}
