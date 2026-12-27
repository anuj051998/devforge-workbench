import type { BaseEntity } from './BaseEntity.js';

export interface DriveSyncEntity extends BaseEntity {
  clientId: string;
  clientSecret: string;
  accessToken?: string;
  refreshToken?: string;
  expiresAt?: number;
  userEmail?: string;
  userName?: string;
  userPicture?: string;
  lastSyncAt?: string;
  lastBackupFileId?: string;
  lastBackupSize?: number;
}
