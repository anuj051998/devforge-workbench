import path from 'node:path';
import type { StoredCookie } from '../../shared/types.js';
import type { CookieEntity } from '../Entities/index.js';
import { getRepository } from './db.js';

export class CookieRepository {
  private get repo() {
    return getRepository<CookieEntity>('cookies', ['folderPath']);
  }

  async findByFolder(folderPath: string): Promise<StoredCookie[]> {
    const resolved = path.resolve(folderPath);
    const rows = await this.repo.findAll({ filter: { folderPath: resolved } });
    return rows.map((r) => r.cookie);
  }

  async replaceForFolder(
    folderPath: string,
    cookies: StoredCookie[]
  ): Promise<StoredCookie[]> {
    const resolved = path.resolve(folderPath);
    await this.repo.deleteMany({ folderPath: resolved });
    if (cookies.length > 0) {
      const seen = new Map<string, StoredCookie>();
      for (const c of cookies) {
        seen.set(`${c.domain.toLowerCase()}::${c.name}`, c);
      }
      await this.repo.createMany(
        Array.from(seen.entries()).map(([cookieKey, cookie]) => ({
          id: `${resolved.toLowerCase()}::${cookieKey}`,
          folderPath: resolved,
          cookie,
        }))
      );
    }
    return cookies;
  }
}

export const cookieRepository = new CookieRepository();
