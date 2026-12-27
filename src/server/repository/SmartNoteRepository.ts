import path from 'node:path';
import type { SmartNoteEntity } from '../Entities/index.js';
import { getRepository } from './db.js';

export class SmartNoteRepository {
  private get repo() {
    return getRepository<SmartNoteEntity>('smart_notes', ['folderPath', 'updatedAt']);
  }

  async findByFolder(folderPath: string): Promise<SmartNoteEntity[]> {
    const resolved = path.resolve(folderPath);
    const rows = await this.repo.findAll({
      filter: { folderPath: resolved },
      sortBy: 'updatedAt',
      order: 'desc',
    });
    return rows.sort((a, b) => Number(b.pinned) - Number(a.pinned));
  }

  async save(
    folderPath: string,
    note: Omit<SmartNoteEntity, 'id' | 'createdAt' | 'updatedAt' | 'folderPath'> & {
      id?: string;
    }
  ): Promise<SmartNoteEntity> {
    const resolved = path.resolve(folderPath);
    if (note.id) {
      const existing = await this.repo.findById(note.id);
      if (existing) {
        const updated = await this.repo.update(note.id, {
          ...note,
          folderPath: resolved,
        });
        if (updated) return updated;
      }
    }
    return this.repo.create({ ...note, folderPath: resolved });
  }

  async delete(id: string): Promise<boolean> {
    return this.repo.delete(id);
  }
}

export const smartNoteRepository = new SmartNoteRepository();
