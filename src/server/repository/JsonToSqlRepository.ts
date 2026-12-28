import type { JsonToSqlEntity } from '../Entities/index.js';
import { getRepository } from './db.js';

export class JsonToSqlRepository {
  private get repo() {
    return getRepository<JsonToSqlEntity>('json_to_sql_items', ['createdAt']);
  }

  async listAll(limit = 200): Promise<JsonToSqlEntity[]> {
    return this.repo.findAll({ sortBy: 'createdAt', order: 'desc', limit });
  }

  async create(data: Omit<JsonToSqlEntity, 'id' | 'createdAt' | 'updatedAt'>): Promise<JsonToSqlEntity> {
    return this.repo.create(data);
  }

  async delete(id: string): Promise<boolean> {
    return this.repo.delete(id);
  }

  async clearAll(): Promise<void> {
    await this.repo.clear();
  }
}

export const jsonToSqlRepository = new JsonToSqlRepository();
