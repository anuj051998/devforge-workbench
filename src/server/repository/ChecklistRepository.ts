import path from 'node:path';
import type { ChecklistEntity } from '../Entities/index.js';
import { getRepository } from './db.js';

export class ChecklistRepository {
  private get repo() {
    return getRepository<ChecklistEntity>('checklists', ['folderPath', 'updatedAt']);
  }

  async findByFolder(folderPath: string): Promise<ChecklistEntity[]> {
    const resolved = path.resolve(folderPath);
    return this.repo.findAll({
      filter: { folderPath: resolved },
      sortBy: 'updatedAt',
      order: 'desc',
    });
  }

  async save(
    folderPath: string,
    checklist: Omit<ChecklistEntity, 'id' | 'createdAt' | 'updatedAt' | 'folderPath'> & {
      id?: string;
    }
  ): Promise<ChecklistEntity> {
    const resolved = path.resolve(folderPath);
    if (checklist.id) {
      const existing = await this.repo.findById(checklist.id);
      if (existing) {
        const updated = await this.repo.update(checklist.id, {
          ...checklist,
          folderPath: resolved,
        });
        if (updated) return updated;
      }
    }
    return this.repo.create({ ...checklist, folderPath: resolved });
  }

  async delete(id: string): Promise<boolean> {
    return this.repo.delete(id);
  }
}

export const checklistRepository = new ChecklistRepository();
