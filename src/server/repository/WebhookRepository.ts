import type { WebhookBinEntity, WebhookCaptureEntity } from '../Entities/index.js';
import { getRepository } from './db.js';

export class WebhookBinRepository {
  private get repo() {
    return getRepository<WebhookBinEntity>('webhook_bins', ['slug', 'createdAt']);
  }

  async listAll(): Promise<WebhookBinEntity[]> {
    return this.repo.findAll({ sortBy: 'createdAt', order: 'desc' });
  }

  async findById(id: string): Promise<WebhookBinEntity | null> {
    return (await this.repo.findById(id)) ?? null;
  }

  async findBySlug(slug: string): Promise<WebhookBinEntity | null> {
    const items = await this.repo.findAll({ filter: { slug }, limit: 1 });
    return items[0] ?? null;
  }

  async create(
    data: Omit<WebhookBinEntity, 'id' | 'createdAt' | 'updatedAt'>
  ): Promise<WebhookBinEntity> {
    return this.repo.create(data);
  }

  async update(
    id: string,
    patch: Partial<Omit<WebhookBinEntity, 'id' | 'createdAt' | 'updatedAt'>>
  ): Promise<WebhookBinEntity | null> {
    return (await this.repo.update(id, patch)) ?? null;
  }

  async delete(id: string): Promise<boolean> {
    return this.repo.delete(id);
  }
}

export class WebhookCaptureRepository {
  private get repo() {
    return getRepository<WebhookCaptureEntity>('webhook_captures', ['binId', 'receivedAt']);
  }

  async listByBin(binId: string, limit = 200): Promise<WebhookCaptureEntity[]> {
    return this.repo.findAll({ filter: { binId }, sortBy: 'receivedAt', order: 'desc', limit });
  }

  async findById(id: string): Promise<WebhookCaptureEntity | null> {
    return (await this.repo.findById(id)) ?? null;
  }

  async create(
    data: Omit<WebhookCaptureEntity, 'id' | 'createdAt' | 'updatedAt'>
  ): Promise<WebhookCaptureEntity> {
    return this.repo.create(data);
  }

  async delete(id: string): Promise<boolean> {
    return this.repo.delete(id);
  }

  async clearByBin(binId: string): Promise<void> {
    const items = await this.repo.findAll({ filter: { binId } });
    for (const item of items) {
      await this.repo.delete(item.id);
    }
  }
}

export const webhookBinRepository = new WebhookBinRepository();
export const webhookCaptureRepository = new WebhookCaptureRepository();
