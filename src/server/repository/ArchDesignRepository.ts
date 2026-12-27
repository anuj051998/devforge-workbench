import path from 'node:path';
import type { ArchDesignEntity } from '../Entities/index.js';
import { getRepository, makeScopedId } from './db.js';

export class ArchDesignRepository {
  private get repo() {
    return getRepository<ArchDesignEntity>('arch_designs', ['folderPath', 'updatedAt']);
  }

  async findByFolder(
    folderPath: string
  ): Promise<Array<{ id: string } & Record<string, unknown>>> {
    const resolved = path.resolve(folderPath);
    const rows = await this.repo.findAll({
      filter: { folderPath: resolved },
      sortBy: 'updatedAt',
      order: 'desc',
    });
    return rows.map((r) => r.design);
  }

  async upsert(
    folderPath: string,
    design: { id: string } & Record<string, unknown>
  ): Promise<Array<{ id: string } & Record<string, unknown>>> {
    const resolved = path.resolve(folderPath);
    const id = makeScopedId(resolved, design.id);
    const existing = await this.repo.findById(id);
    if (existing) {
      await this.repo.update(id, { folderPath: resolved, designId: design.id, design });
    } else {
      await this.repo.create({ id, folderPath: resolved, designId: design.id, design });
    }
    return this.findByFolder(resolved);
  }

  async delete(
    folderPath: string,
    designId: string
  ): Promise<Array<{ id: string } & Record<string, unknown>>> {
    const resolved = path.resolve(folderPath);
    await this.repo.delete(makeScopedId(resolved, designId));
    return this.findByFolder(resolved);
  }
}

export const archDesignRepository = new ArchDesignRepository();
