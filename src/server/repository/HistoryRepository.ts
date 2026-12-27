import path from 'node:path';
import type { HistoryEntry } from '../../shared/types.js';
import type { HistoryEntity } from '../Entities/index.js';
import { getRepository, makeScopedId } from './db.js';

export class HistoryRepository {
  private get repo() {
    return getRepository<HistoryEntity>('history', ['folderPath', 'createdAt']);
  }

  async findByFolder(folderPath: string): Promise<HistoryEntry[]> {
    const resolved = path.resolve(folderPath);
    const rows = await this.repo.findAll({
      filter: { folderPath: resolved },
      sortBy: 'createdAt',
      order: 'desc',
    });
    return rows.map((r) => r.entry);
  }

  async append(
    folderPath: string,
    entry: HistoryEntry,
    limit = 100
  ): Promise<HistoryEntry[]> {
    const resolved = path.resolve(folderPath);
    const cap = Math.max(10, Math.min(500, limit || 100));
    await this.repo.create({
      id: makeScopedId(resolved, entry.id),
      folderPath: resolved,
      entry,
    });
    const all = await this.repo.findAll({
      filter: { folderPath: resolved },
      sortBy: 'createdAt',
      order: 'desc',
    });
    if (all.length > cap) {
      const toRemove = all.slice(cap);
      for (const item of toRemove) {
        await this.repo.delete(item.id);
      }
    }
    return all.slice(0, cap).map((r) => r.entry);
  }

  async clearByFolder(folderPath: string): Promise<void> {
    const resolved = path.resolve(folderPath);
    await this.repo.deleteMany({ folderPath: resolved });
  }
}

export const historyRepository = new HistoryRepository();
