import type { StoredCookie } from '../../shared/types.js';
import type { BaseEntity } from './BaseEntity.js';

export interface CookieEntity extends BaseEntity {
  folderPath: string;
  cookie: StoredCookie;
}
