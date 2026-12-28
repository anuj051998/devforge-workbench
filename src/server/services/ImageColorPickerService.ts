import type { ImageColorPickerEntity } from '../Entities/index.js';
import { BadRequestError } from '../errors/HttpError.js';
import { imageColorPickerRepository } from '../repository/index.js';

export class ImageColorPickerService {
  async listItems(): Promise<ImageColorPickerEntity[]> {
    return imageColorPickerRepository.listAll();
  }

  async createItem(input: { name?: string; payload?: string }): Promise<ImageColorPickerEntity> {
    if (!input.name?.trim()) {
      throw new BadRequestError('name is required');
    }
    return imageColorPickerRepository.create({
      name: input.name.trim(),
      payload: input.payload ?? '',
    });
  }

  async deleteItem(id: string): Promise<boolean> {
    return imageColorPickerRepository.delete(id);
  }

  async clearItems(): Promise<void> {
    await imageColorPickerRepository.clearAll();
  }
}

export const imageColorPickerService = new ImageColorPickerService();
