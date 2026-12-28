import type { StackTraceAnalyzerEntity } from '../Entities/index.js';
import { getRepository } from './db.js';

export class StackTraceAnalyzerRepository {
  private get repo() {
    return getRepository<StackTraceAnalyzerEntity>('stack_trace_analyzer_items', ['createdAt']);
  }

  async listAll(limit = 200): Promise<StackTraceAnalyzerEntity[]> {
    return this.repo.findAll({ sortBy: 'createdAt', order: 'desc', limit });
  }

  async create(data: Omit<StackTraceAnalyzerEntity, 'id' | 'createdAt' | 'updatedAt'>): Promise<StackTraceAnalyzerEntity> {
    return this.repo.create(data);
  }

  async delete(id: string): Promise<boolean> {
    return this.repo.delete(id);
  }

  async clearAll(): Promise<void> {
    await this.repo.clear();
  }
}

export const stackTraceAnalyzerRepository = new StackTraceAnalyzerRepository();
