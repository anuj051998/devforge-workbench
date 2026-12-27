import type { ProjectMeta } from '../../shared/types.js';
import type { BaseEntity } from './BaseEntity.js';

export interface ProjectEntity extends BaseEntity, Omit<ProjectMeta, 'id'> {
  projectId: string;
  folderPath: string;
  initialized?: boolean;
}
