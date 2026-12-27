import type { StoredCookie } from '../shared/types.js';
import { cookieService } from './services/CookieService.js';

export async function getCookies(folderPath: string): Promise<StoredCookie[]> {
  return cookieService.getCookies(folderPath);
}

export async function saveCookies(
  folderPath: string,
  cookies: StoredCookie[]
): Promise<StoredCookie[]> {
  return cookieService.saveCookies(folderPath, cookies);
}

export async function upsertResponseCookies(
  folderPath: string,
  url: string,
  incoming: Array<{ name: string; value: string; raw: string }>
): Promise<void> {
  return cookieService.upsertResponseCookies(folderPath, url, incoming);
}

export async function buildCookieHeaderForUrl(
  folderPath: string,
  url: string
): Promise<string | undefined> {
  return cookieService.buildCookieHeaderForUrl(folderPath, url);
}
