import type { StackTraceAnalyzerEntity } from '../Entities/index.js';
import { BadRequestError } from '../errors/HttpError.js';
import { stackTraceAnalyzerRepository } from '../repository/index.js';

export class StackTraceAnalyzerService {
  async listItems(): Promise<StackTraceAnalyzerEntity[]> {
    return stackTraceAnalyzerRepository.listAll();
  }

  async createItem(input: { name?: string; payload?: string }): Promise<StackTraceAnalyzerEntity> {
    if (!input.name?.trim()) {
      throw new BadRequestError('name is required');
    }
    return stackTraceAnalyzerRepository.create({
      name: input.name.trim(),
      payload: input.payload ?? '',
    });
  }

  async deleteItem(id: string): Promise<boolean> {
    return stackTraceAnalyzerRepository.delete(id);
  }

  async clearItems(): Promise<void> {
    await stackTraceAnalyzerRepository.clearAll();
  }
}

export const stackTraceAnalyzerService = new StackTraceAnalyzerService();
