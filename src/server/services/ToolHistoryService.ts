import type { ToolHistoryEntity } from '../Entities/index.js';
import { toolHistoryRepository } from '../repository/index.js';

export class ToolHistoryService {
  list(tool: string, limit = 200): Promise<ToolHistoryEntity[]> {
    return toolHistoryRepository.listByTool(tool, limit);
  }

  record(
    tool: string,
    summary: string,
    request: unknown,
    response: unknown,
    id?: string
  ): Promise<ToolHistoryEntity> {
    return toolHistoryRepository.record(tool, summary, request, response, id);
  }

  clear(tool: string): Promise<number> {
    return toolHistoryRepository.clearByTool(tool);
  }

  deleteOne(id: string): Promise<boolean> {
    return toolHistoryRepository.deleteById(id);
  }
}

export const toolHistoryService = new ToolHistoryService();
