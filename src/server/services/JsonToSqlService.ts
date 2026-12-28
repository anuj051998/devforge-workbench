import type { JsonToSqlEntity } from '../Entities/index.js';
import { BadRequestError } from '../errors/HttpError.js';
import { jsonToSqlRepository } from '../repository/index.js';

export class JsonToSqlService {
  async listItems(): Promise<JsonToSqlEntity[]> {
    return jsonToSqlRepository.listAll();
  }

  async createItem(input: { name?: string; payload?: string }): Promise<JsonToSqlEntity> {
    if (!input.name?.trim()) {
      throw new BadRequestError('name is required');
    }
    return jsonToSqlRepository.create({
      name: input.name.trim(),
      payload: input.payload ?? '',
    });
  }

  async deleteItem(id: string): Promise<boolean> {
    return jsonToSqlRepository.delete(id);
  }

  async clearItems(): Promise<void> {
    await jsonToSqlRepository.clearAll();
  }
}

export const jsonToSqlService = new JsonToSqlService();
