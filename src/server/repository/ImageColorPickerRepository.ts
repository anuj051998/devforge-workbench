import type { ImageColorPickerEntity } from '../Entities/index.js';
import { getRepository } from './db.js';

export class ImageColorPickerRepository {
  private get repo() {
    return getRepository<ImageColorPickerEntity>('image_color_picker_items', ['createdAt']);
  }

  async listAll(limit = 200): Promise<ImageColorPickerEntity[]> {
    return this.repo.findAll({ sortBy: 'createdAt', order: 'desc', limit });
  }

  async create(data: Omit<ImageColorPickerEntity, 'id' | 'createdAt' | 'updatedAt'>): Promise<ImageColorPickerEntity> {
    return this.repo.create(data);
  }

  async delete(id: string): Promise<boolean> {
    return this.repo.delete(id);
  }

  async clearAll(): Promise<void> {
    await this.repo.clear();
  }
}

export const imageColorPickerRepository = new ImageColorPickerRepository();
