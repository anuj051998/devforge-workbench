import type {
  ServiceBusEntityRecord,
  ServiceBusMessageEntity,
} from '../Entities/index.js';
import type { ServiceBusMessageRecord } from '../serviceBusEmulator.js';
import { getRepository } from './db.js';

export class ServiceBusRepository {
  private get entityRepo() {
    return getRepository<ServiceBusEntityRecord>('sb_entities', ['name']);
  }

  private get messageRepo() {
    return getRepository<ServiceBusMessageEntity>('sb_messages', ['entity', 'createdAt']);
  }

  async listEntities(): Promise<ServiceBusEntityRecord[]> {
    return this.entityRepo.findAll({ sortBy: 'createdAt', order: 'asc' });
  }

  async saveEntity(
    name: string,
    kind: 'queue' | 'topic',
    entityCreatedAt: string
  ): Promise<void> {
    const existing = await this.entityRepo.findById(name);
    if (existing) {
      await this.entityRepo.update(name, { name, kind, entityCreatedAt });
    } else {
      await this.entityRepo.create({ id: name, name, kind, entityCreatedAt });
    }
  }

  async deleteEntity(name: string): Promise<void> {
    await this.entityRepo.delete(name);
    await this.messageRepo.deleteMany({ entity: name });
  }

  async listMessages(): Promise<ServiceBusMessageRecord[]> {
    const rows = await this.messageRepo.findAll({ sortBy: 'createdAt', order: 'desc' });
    return rows.map((r) => r.message);
  }

  async saveMessage(message: ServiceBusMessageRecord): Promise<void> {
    const existing = await this.messageRepo.findById(message.id);
    if (existing) {
      await this.messageRepo.update(message.id, { entity: message.entity, message });
    } else {
      await this.messageRepo.create({
        id: message.id,
        entity: message.entity,
        message,
      });
    }
  }

  async deleteMessage(id: string): Promise<void> {
    await this.messageRepo.delete(id);
  }

  async purgeEntityMessages(entityName: string): Promise<void> {
    await this.messageRepo.deleteMany({ entity: entityName });
  }
}

export const serviceBusRepository = new ServiceBusRepository();
