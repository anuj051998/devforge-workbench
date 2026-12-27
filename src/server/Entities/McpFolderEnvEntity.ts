import type { BaseEntity } from './BaseEntity.js';

export interface McpFolderEnvEntity extends BaseEntity {
  folderPath: string;
  folderEnvs: unknown[];
}
