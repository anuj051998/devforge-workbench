import type { SmtpEmailEntity } from '../Entities/index.js';
import { getRepository } from './db.js';

export class SmtpEmailRepository {
  private get repo() {
    return getRepository<SmtpEmailEntity>('smtp_emails', ['createdAt']);
  }

  async listAll(limit = 200): Promise<SmtpEmailEntity[]> {
    return this.repo.findAll({ sortBy: 'createdAt', order: 'desc', limit });
  }

  async save(email: Omit<SmtpEmailEntity, 'id' | 'createdAt' | 'updatedAt'>): Promise<SmtpEmailEntity> {
    return this.repo.create(email);
  }

  async delete(id: string): Promise<boolean> {
    return this.repo.delete(id);
  }

  async clearAll(): Promise<void> {
    await this.repo.clear();
  }
}

export const smtpEmailRepository = new SmtpEmailRepository();
