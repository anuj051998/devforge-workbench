import type { StoredCookie } from '../../shared/types.js';
import { cookieRepository } from '../repository/index.js';

interface ParsedCookieAttrs {
  domain?: string;
  hostOnly: boolean;
  path: string;
  secure: boolean;
  expiresAt?: number;
}

function defaultCookiePath(urlPathname: string): string {
  if (!urlPathname || !urlPathname.startsWith('/')) return '/';
  const lastSlash = urlPathname.lastIndexOf('/');
  return lastSlash <= 0 ? '/' : urlPathname.slice(0, lastSlash);
}

function pathMatches(reqPath: string, cookiePath: string): boolean {
  if (reqPath === cookiePath) return true;
  if (cookiePath === '/') return reqPath.startsWith('/');
  return reqPath.startsWith(cookiePath.endsWith('/') ? cookiePath : `${cookiePath}/`);
}

function parseSetCookieAttributes(raw: string, requestUrl: URL): ParsedCookieAttrs {
  const parts = raw.split(';').slice(1);
  let domain: string | undefined;
  let pathAttr: string | undefined;
  let secure = false;
  let expiresAt: number | undefined;
  let maxAgeSeen = false;

  for (const part of parts) {
    const eq = part.indexOf('=');
    const k = (eq === -1 ? part : part.slice(0, eq)).trim().toLowerCase();
    const v = eq === -1 ? '' : part.slice(eq + 1).trim();
    if (k === 'secure') secure = true;
    else if (k === 'path' && v.startsWith('/')) pathAttr = v;
    else if (k === 'domain' && v) domain = v.replace(/^\.+/, '').toLowerCase();
    else if (k === 'max-age') {
      const secs = Number(v);
      if (Number.isFinite(secs)) {
        maxAgeSeen = true;
        expiresAt = secs <= 0 ? 0 : Date.now() + secs * 1000;
      }
    } else if (k === 'expires' && !maxAgeSeen && v) {
      const ts = Date.parse(v);
      if (Number.isFinite(ts)) expiresAt = ts;
    }
  }

  return {
    domain,
    hostOnly: !domain,
    path: pathAttr ?? defaultCookiePath(requestUrl.pathname),
    secure,
    expiresAt,
  };
}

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
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(url);
    } catch {
      return;
    }
    const reqHost = parsedUrl.hostname.toLowerCase();

    const existing = await this.getCookies(folderPath);
    const map = new Map<string, StoredCookie>();
    for (const c of existing) {
      map.set(`${c.domain.toLowerCase()}::${c.path ?? '/'}::${c.name}`, c);
    }

    for (const c of incoming) {
      const attrs = parseSetCookieAttributes(c.raw, parsedUrl);
      const effectiveDomain = attrs.domain ?? reqHost;
      // Reject domain attribute if it does not domain-match the request host
      if (
        attrs.domain &&
        reqHost !== attrs.domain &&
        !reqHost.endsWith(`.${attrs.domain}`)
      ) {
        continue;
      }
      const key = `${effectiveDomain}::${attrs.path}::${c.name}`;
      if (attrs.expiresAt !== undefined && attrs.expiresAt <= Date.now()) {
        map.delete(key);
        continue;
      }
      map.set(key, {
        domain: effectiveDomain,
        hostOnly: attrs.hostOnly,
        path: attrs.path,
        secure: attrs.secure,
        expiresAt: attrs.expiresAt,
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
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(url);
    } catch {
      return undefined;
    }
    const host = parsedUrl.hostname.toLowerCase();
    const reqPath = parsedUrl.pathname || '/';
    const isHttps = parsedUrl.protocol === 'https:';
    const now = Date.now();

    const cookies = await this.getCookies(folderPath);
    const matched = cookies.filter((c) => {
      const storedAttrs = c.raw ? parseSetCookieAttributes(c.raw, parsedUrl) : null;
      const secure = c.secure ?? storedAttrs?.secure ?? false;
      if (secure && !isHttps) return false;

      const exp = c.expiresAt ?? storedAttrs?.expiresAt;
      if (exp !== undefined && exp <= now) return false;

      const cookiePath = c.path ?? (c.raw ? parseSetCookieAttributes(c.raw, parsedUrl).path : '/');
      if (!pathMatches(reqPath, cookiePath)) return false;

      const targetDomain = c.domain.toLowerCase();
      const hostOnly = c.hostOnly ?? (storedAttrs ? storedAttrs.hostOnly : false);
      if (hostOnly) {
        return host === targetDomain;
      }
      return host === targetDomain || host.endsWith(`.${targetDomain}`);
    });
    if (matched.length === 0) return undefined;
    return matched.map((c) => `${c.name}=${c.value}`).join('; ');
  }
}

export const cookieService = new CookieService();
