import path from 'node:path';
import type { Collection } from '../../shared/types.js';
import type { CollectionEntity } from '../Entities/index.js';
import { getRepository, makeScopedId } from './db.js';

export class CollectionRepository {
  private get repo() {
    return getRepository<CollectionEntity>('collections', ['folderPath']);
  }

  async findByFolder(folderPath: string): Promise<Collection[]> {
    const resolved = path.resolve(folderPath);
    const rows = await this.repo.findAll({ filter: { folderPath: resolved } });
    return rows
      .map((r) => r.collection)
      .sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''));
  }

  async save(folderPath: string, collection: Collection): Promise<Collection> {
    const resolved = path.resolve(folderPath);
    const id = makeScopedId(resolved, collection.id);
    const existing = await this.repo.findById(id);
    if (existing) {
      await this.repo.update(id, { folderPath: resolved, collection });
    } else {
      await this.repo.create({ id, folderPath: resolved, collection });
    }
    return collection;
  }

  async delete(folderPath: string, collectionId: string): Promise<boolean> {
    return this.repo.delete(makeScopedId(folderPath, collectionId));
  }
}

export const collectionRepository = new CollectionRepository();
