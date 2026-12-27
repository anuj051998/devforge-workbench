import type { StoredCookie } from '../../shared/types.js';
import { cookieRepository } from '../repository/index.js';

export class CookieService {
  async getCookies(folderPath: string): Promise<StoredCookie[]> {
    return cookieRepository.findByFolder(folderPath);
  }

  async saveCookies(folderPath: string, cookies: StoredCookie[]): Promise<StoredCookie[]> {
    return cookieRepository.replaceForFolder(folderPath, cookies);
  }

  async upsertResponseCookies(
    folderPath: string,
    url: string,
    incoming: Array<{ name: string; value: string; raw: string }>
  ): Promise<void> {
    if (incoming.length === 0) return;
    let domain = '';
    try {
      domain = new URL(url).hostname.toLowerCase();
    } catch {
      return;
    }

    const existing = await this.getCookies(folderPath);
    const map = new Map<string, StoredCookie>();
    for (const c of existing) {
      map.set(`${c.domain.toLowerCase()}::${c.name}`, c);
    }
    for (const c of incoming) {
      map.set(`${domain}::${c.name}`, {
        domain,
        name: c.name,
        value: c.value,
        raw: c.raw,
      });
    }
    await this.saveCookies(folderPath, Array.from(map.values()));
  }

  async buildCookieHeaderForUrl(
    folderPath: string,
    url: string
  ): Promise<string | undefined> {
    let host = '';
    try {
      host = new URL(url).hostname.toLowerCase();
    } catch {
      return undefined;
    }
    const cookies = await this.getCookies(folderPath);
    const matched = cookies.filter(
      (c) => host === c.domain.toLowerCase() || host.endsWith(`.${c.domain.toLowerCase()}`)
    );
    if (matched.length === 0) return undefined;
    return matched.map((c) => `${c.name}=${c.value}`).join('; ');
  }
}

export const cookieService = new CookieService();
