import type { TimezoneConverterEntity } from '../Entities/index.js';
import { BadRequestError } from '../errors/HttpError.js';
import { timezoneConverterRepository } from '../repository/index.js';

export class TimezoneConverterService {
  async listItems(): Promise<TimezoneConverterEntity[]> {
    return timezoneConverterRepository.listAll();
  }

  async createItem(input: { name?: string; payload?: string }): Promise<TimezoneConverterEntity> {
    if (!input.name?.trim()) {
      throw new BadRequestError('name is required');
    }
    return timezoneConverterRepository.create({
      name: input.name.trim(),
      payload: input.payload ?? '',
    });
  }

  async deleteItem(id: string): Promise<boolean> {
    return timezoneConverterRepository.delete(id);
  }

  async clearItems(): Promise<void> {
    await timezoneConverterRepository.clearAll();
  }
}

export const timezoneConverterService = new TimezoneConverterService();
