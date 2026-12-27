import type { BaseEntity } from './BaseEntity.js';

export interface GitRepoEntity extends BaseEntity {
  repoPath: string;
  name: string;
  lastOpenedAt: string;
}
