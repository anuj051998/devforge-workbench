import type { TimezoneConverterEntity } from '../Entities/index.js';
import { getRepository } from './db.js';

export class TimezoneConverterRepository {
  private get repo() {
    return getRepository<TimezoneConverterEntity>('timezone_converter_items', ['createdAt']);
  }

  async listAll(limit = 200): Promise<TimezoneConverterEntity[]> {
    return this.repo.findAll({ sortBy: 'createdAt', order: 'desc', limit });
  }

  async create(data: Omit<TimezoneConverterEntity, 'id' | 'createdAt' | 'updatedAt'>): Promise<TimezoneConverterEntity> {
    return this.repo.create(data);
  }

  async delete(id: string): Promise<boolean> {
    return this.repo.delete(id);
  }

  async clearAll(): Promise<void> {
    await this.repo.clear();
  }
}

export const timezoneConverterRepository = new TimezoneConverterRepository();
