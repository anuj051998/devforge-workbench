import path from 'node:path';
import type { TableSchemaEntity } from '../Entities/index.js';
import { getRepository } from './db.js';

export class TableSchemaRepository {
  private get repo() {
    return getRepository<TableSchemaEntity>('table_schemas', ['folderPath', 'updatedAt']);
  }

  async findByFolder(folderPath: string): Promise<TableSchemaEntity[]> {
    const resolved = path.resolve(folderPath);
    return this.repo.findAll({
      filter: { folderPath: resolved },
      sortBy: 'updatedAt',
      order: 'desc',
    });
  }

  async save(
    folderPath: string,
    schema: Omit<TableSchemaEntity, 'id' | 'createdAt' | 'updatedAt' | 'folderPath'> & {
      id?: string;
    }
  ): Promise<TableSchemaEntity> {
    const resolved = path.resolve(folderPath);
    if (schema.id) {
      const existing = await this.repo.findById(schema.id);
      if (existing) {
        const updated = await this.repo.update(schema.id, {
          ...schema,
          folderPath: resolved,
        });
        if (updated) return updated;
      }
    }
    return this.repo.create({ ...schema, folderPath: resolved });
  }

  async delete(id: string): Promise<boolean> {
    return this.repo.delete(id);
  }
}

export const tableSchemaRepository = new TableSchemaRepository();
