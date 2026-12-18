import fs from 'node:fs/promises';
import path from 'node:path';
import type { StoredCookie } from '../shared/types.js';

export async function getCookies(folderPath: string): Promise<StoredCookie[]> {
  try {
    const raw = await fs.readFile(path.join(path.resolve(folderPath), 'cookies.json'), 'utf8');
    return JSON.parse(raw) as StoredCookie[];
  } catch {
    return [];
  }
}

export async function saveCookies(
  folderPath: string,
  cookies: StoredCookie[]
): Promise<StoredCookie[]> {
  const filePath = path.join(path.resolve(folderPath), 'cookies.json');
  await fs.writeFile(filePath, JSON.stringify(cookies, null, 2) + '\n', 'utf8');
  return cookies;
}

export async function upsertResponseCookies(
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

  const existing = await getCookies(folderPath);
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
  await saveCookies(folderPath, Array.from(map.values()));
}

export async function buildCookieHeaderForUrl(
  folderPath: string,
  url: string
): Promise<string | undefined> {
  let host = '';
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return undefined;
  }
  const cookies = await getCookies(folderPath);
  const matched = cookies.filter(
    (c) => host === c.domain.toLowerCase() || host.endsWith(`.${c.domain.toLowerCase()}`)
  );
  if (matched.length === 0) return undefined;
  return matched.map((c) => `${c.name}=${c.value}`).join('; ');
}
