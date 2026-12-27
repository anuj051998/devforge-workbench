import type { McpServerProfile } from '../../shared/types.js';
import type { BaseEntity } from './BaseEntity.js';

export interface McpProfileEntity extends BaseEntity {
  folderPath: string;
  profile: McpServerProfile;
}
