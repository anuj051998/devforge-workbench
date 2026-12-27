import type { GlobalConfig } from '../../shared/types.js';
import type { GlobalConfigEntity } from '../Entities/index.js';
import { getRepository } from './db.js';

const GLOBAL_CONFIG_ID = 'global-config';

export class GlobalConfigRepository {
  private get repo() {
    return getRepository<GlobalConfigEntity>('global_configs');
  }

  async get(): Promise<GlobalConfigEntity | undefined> {
    return this.repo.findById(GLOBAL_CONFIG_ID);
  }

  async save(config: GlobalConfig): Promise<GlobalConfigEntity> {
    const existing = await this.repo.findById(GLOBAL_CONFIG_ID);
    if (existing) {
      const updated = await this.repo.update(GLOBAL_CONFIG_ID, config);
      if (updated) return updated;
    }
    return this.repo.create({ id: GLOBAL_CONFIG_ID, ...config });
  }
}

export const globalConfigRepository = new GlobalConfigRepository();
