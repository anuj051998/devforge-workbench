import path from 'node:path';
import type { Environment } from '../../shared/types.js';
import type { EnvironmentEntity } from '../Entities/index.js';
import { getRepository, makeScopedId } from './db.js';

export class EnvironmentRepository {
  private get repo() {
    return getRepository<EnvironmentEntity>('environments', ['folderPath']);
  }

  async findByFolder(folderPath: string): Promise<Environment[]> {
    const resolved = path.resolve(folderPath);
    const rows = await this.repo.findAll({ filter: { folderPath: resolved } });
    return rows
      .map((r) => r.environment)
      .sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''));
  }

  async save(folderPath: string, environment: Environment): Promise<Environment> {
    const resolved = path.resolve(folderPath);
    const id = makeScopedId(resolved, environment.id);
    const existing = await this.repo.findById(id);
    if (existing) {
      await this.repo.update(id, { folderPath: resolved, environment });
    } else {
      await this.repo.create({ id, folderPath: resolved, environment });
    }
    return environment;
  }

  async delete(folderPath: string, envId: string): Promise<boolean> {
    return this.repo.delete(makeScopedId(folderPath, envId));
  }
}

export const environmentRepository = new EnvironmentRepository();
