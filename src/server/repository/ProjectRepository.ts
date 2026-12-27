import path from 'node:path';
import type { ProjectMeta } from '../../shared/types.js';
import type { ProjectEntity } from '../Entities/index.js';
import { getRepository } from './db.js';

export class ProjectRepository {
  private get repo() {
    return getRepository<ProjectEntity>('projects', ['folderPath']);
  }

  private key(folderPath: string): string {
    return path.resolve(folderPath).toLowerCase();
  }

  async findByFolder(folderPath: string): Promise<ProjectEntity | undefined> {
    return this.repo.findById(this.key(folderPath));
  }

  async upsert(
    folderPath: string,
    meta: ProjectMeta,
    initialized?: boolean
  ): Promise<ProjectEntity> {
    const resolved = path.resolve(folderPath);
    const id = this.key(resolved);
    const { id: projectId, ...restMeta } = meta;
    const existing = await this.repo.findById(id);
    if (existing) {
      const updated = await this.repo.update(id, {
        ...restMeta,
        projectId,
        folderPath: resolved,
        initialized: initialized ?? existing.initialized,
      });
      if (updated) return updated;
    }
    return this.repo.create({
      id,
      ...restMeta,
      projectId,
      folderPath: resolved,
      initialized: initialized ?? false,
    });
  }

  async markInitialized(folderPath: string): Promise<void> {
    const id = this.key(folderPath);
    await this.repo.update(id, { initialized: true });
  }
}

export const projectRepository = new ProjectRepository();
