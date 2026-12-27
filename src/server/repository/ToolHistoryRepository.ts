import type { ToolHistoryEntity } from '../Entities/index.js';
import { getRepository } from './db.js';

export class ToolHistoryRepository {
  private get repo() {
    return getRepository<ToolHistoryEntity>('tool_history', ['tool', 'createdAt']);
  }

  async listByTool(tool: string, limit = 200): Promise<ToolHistoryEntity[]> {
    return this.repo.findAll({
      filter: { tool },
      sortBy: 'createdAt',
      order: 'desc',
      limit,
    });
  }

  async record(
    tool: string,
    summary: string,
    request: unknown,
    response: unknown,
    id?: string
  ): Promise<ToolHistoryEntity> {
    if (id) {
      const existing = await this.repo.findById(id);
      if (existing) {
        const updated = await this.repo.update(id, { tool, summary, request, response });
        if (updated) return updated;
      }
    }
    const created = await this.repo.create({ id, tool, summary, request, response });
    const total = await this.repo.count({ tool });
    if (total > 200) {
      const stale = await this.repo.findAll({
        filter: { tool },
        sortBy: 'createdAt',
        order: 'desc',
        skip: 200,
      });
      for (const item of stale) {
        await this.repo.delete(item.id);
      }
    }
    return created;
  }

  async clearByTool(tool: string): Promise<number> {
    return this.repo.deleteMany({ tool });
  }

  async deleteById(id: string): Promise<boolean> {
    return this.repo.delete(id);
  }
}

export const toolHistoryRepository = new ToolHistoryRepository();
