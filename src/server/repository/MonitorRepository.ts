import path from 'node:path';
import type { MonitorConfig } from '../../shared/types.js';
import type { MonitorEntity } from '../Entities/index.js';
import { getRepository } from './db.js';

export class MonitorRepository {
  private get repo() {
    return getRepository<MonitorEntity>('monitors', ['folderPath']);
  }

  async findByFolder(folderPath: string): Promise<MonitorConfig[]> {
    const resolved = path.resolve(folderPath);
    const rows = await this.repo.findAll({ filter: { folderPath: resolved } });
    return rows.map((r) => r.monitor);
  }

  async replaceForFolder(
    folderPath: string,
    monitors: MonitorConfig[]
  ): Promise<MonitorConfig[]> {
    const resolved = path.resolve(folderPath);
    await this.repo.deleteMany({ folderPath: resolved });
    if (monitors.length > 0) {
      await this.repo.createMany(
        monitors.map((monitor) => ({
          id: `${resolved.toLowerCase()}::${monitor.id}`,
          folderPath: resolved,
          monitor,
        }))
      );
    }
    return monitors;
  }
}

export const monitorRepository = new MonitorRepository();
