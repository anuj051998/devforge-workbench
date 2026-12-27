import path from 'node:path';
import type { ApiFlow } from '../../shared/types.js';
import type { FlowEntity } from '../Entities/index.js';
import { getRepository } from './db.js';

export class FlowRepository {
  private get repo() {
    return getRepository<FlowEntity>('flows', ['folderPath']);
  }

  async findByFolder(folderPath: string): Promise<ApiFlow[]> {
    const resolved = path.resolve(folderPath);
    const rows = await this.repo.findAll({ filter: { folderPath: resolved } });
    return rows.map((r) => r.flow);
  }

  async replaceForFolder(folderPath: string, flows: ApiFlow[]): Promise<ApiFlow[]> {
    const resolved = path.resolve(folderPath);
    await this.repo.deleteMany({ folderPath: resolved });
    if (flows.length > 0) {
      await this.repo.createMany(
        flows.map((flow) => ({
          id: `${resolved.toLowerCase()}::${flow.id}`,
          folderPath: resolved,
          flow,
        }))
      );
    }
    return flows;
  }
}

export const flowRepository = new FlowRepository();
