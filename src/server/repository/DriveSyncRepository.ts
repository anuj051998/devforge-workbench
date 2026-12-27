import type { DriveSyncEntity } from '../Entities/index.js';
import { getRepository } from './db.js';

const DEFAULT_CLIENT_ID = process.env.DEVFORGE_GDRIVE_CLIENT_ID || '';
const DEFAULT_CLIENT_SECRET = process.env.DEVFORGE_GDRIVE_CLIENT_SECRET || '';

export class DriveSyncRepository {
  private repo() {
    return getRepository<DriveSyncEntity>('drive_sync', ['updatedAt']);
  }

  async getOrInit(): Promise<DriveSyncEntity> {
    const existing = await this.repo().findById('default');
    if (existing) return existing;
    return this.repo().create({
      id: 'default',
      clientId: DEFAULT_CLIENT_ID,
      clientSecret: DEFAULT_CLIENT_SECRET,
    });
  }

  async update(patch: Partial<Omit<DriveSyncEntity, 'id' | 'createdAt' | 'updatedAt'>>): Promise<DriveSyncEntity> {
    const current = await this.getOrInit();
    const updated = await this.repo().update('default', {
      clientId: patch.clientId ?? current.clientId,
      clientSecret: patch.clientSecret ?? current.clientSecret,
      accessToken: 'accessToken' in patch ? patch.accessToken : current.accessToken,
      refreshToken: 'refreshToken' in patch ? patch.refreshToken : current.refreshToken,
      expiresAt: 'expiresAt' in patch ? patch.expiresAt : current.expiresAt,
      userEmail: 'userEmail' in patch ? patch.userEmail : current.userEmail,
      userName: 'userName' in patch ? patch.userName : current.userName,
      userPicture: 'userPicture' in patch ? patch.userPicture : current.userPicture,
      lastSyncAt: 'lastSyncAt' in patch ? patch.lastSyncAt : current.lastSyncAt,
      lastBackupFileId:
        'lastBackupFileId' in patch ? patch.lastBackupFileId : current.lastBackupFileId,
      lastBackupSize: 'lastBackupSize' in patch ? patch.lastBackupSize : current.lastBackupSize,
    });
    return updated ?? current;
  }
}

export const driveSyncRepository = new DriveSyncRepository();
