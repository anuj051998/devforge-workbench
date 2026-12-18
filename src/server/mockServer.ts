import http from 'node:http';
import type { Collection, CollectionFolder, HttpRequestItem } from '../shared/types.js';

interface MockRoute {
  method: string;
  pathPattern: string;
  status: number;
  headers: Record<string, string>;
  body: string;
}

let server: http.Server | null = null;
let activePort = 4311;
let activeCollectionName = '';
let activeRoutes: MockRoute[] = [];

function normalizeRoutePath(rawUrl: string): string {
  let cleaned = rawUrl.replace(/\{\{[^}]+\}\}/g, '');
  if (/^https?:\/\//i.test(cleaned)) {
    try {
      cleaned = new URL(cleaned).pathname;
    } catch {
      // keep cleaned
    }
  }
  const qIdx = cleaned.indexOf('?');
  if (qIdx >= 0) cleaned = cleaned.slice(0, qIdx);
  if (!cleaned.startsWith('/')) cleaned = '/' + cleaned;
  return cleaned || '/';
}

function collectRoutes(col: Collection): MockRoute[] {
  const routes: MockRoute[] = [];
  const addReq = (r: HttpRequestItem) => {
    const ex = r.examples?.[0];
    routes.push({
      method: r.method.toUpperCase(),
      pathPattern: normalizeRoutePath(r.url),
      status: ex?.status ?? 200,
      headers: ex?.headers ?? { 'Content-Type': 'application/json' },
      body:
        ex?.body ??
        JSON.stringify(
          {
            mock: true,
            request: r.name,
            method: r.method,
            path: normalizeRoutePath(r.url),
          },
          null,
          2
        ),
    });
  };
  const walk = (f: CollectionFolder) => {
    f.requests.forEach(addReq);
    f.folders.forEach(walk);
  };
  col.requests.forEach(addReq);
  col.folders.forEach(walk);
  return routes;
}

function matchPath(pattern: string, actual: string): boolean {
  if (pattern === actual) return true;
  const pParts = pattern.split('/').filter(Boolean);
  const aParts = actual.split('/').filter(Boolean);
  if (pParts.length !== aParts.length) return false;
  return pParts.every(
    (p, i) => p.startsWith(':') || (p.startsWith('{') && p.endsWith('}')) || p === aParts[i]
  );
}

export async function startMockServer(
  collection: Collection,
  port = 4311
): Promise<{ running: boolean; port: number; url: string; collectionName: string; routeCount: number }> {
  await stopMockServer();
  activeRoutes = collectRoutes(collection);
  activeCollectionName = collection.name;
  activePort = port;

  server = http.createServer((req, res) => {
    const reqMethod = (req.method ?? 'GET').toUpperCase();
    const reqPath = (req.url ?? '/').split('?')[0];

    const matched = activeRoutes.find(
      (rt) => rt.method === reqMethod && matchPath(rt.pathPattern, reqPath)
    );
    if (!matched) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          error: 'No matching mock route',
          method: reqMethod,
          path: reqPath,
          availableRoutes: activeRoutes.map((r) => `${r.method} ${r.pathPattern}`),
        })
      );
      return;
    }

    res.writeHead(matched.status, {
      'Access-Control-Allow-Origin': '*',
      ...matched.headers,
    });
    res.end(matched.body);
  });

  await new Promise<void>((resolve, reject) => {
    server!.once('error', reject);
    server!.listen(port, '127.0.0.1', () => resolve());
  });

  return getMockServerStatus();
}

export async function stopMockServer(): Promise<void> {
  if (!server) return;
  await new Promise<void>((resolve) => {
    server!.close(() => resolve());
  });
  server = null;
  activeRoutes = [];
  activeCollectionName = '';
}

export function getMockServerStatus() {
  return {
    running: Boolean(server),
    port: activePort,
    url: `http://127.0.0.1:${activePort}`,
    collectionName: activeCollectionName,
    routeCount: activeRoutes.length,
  };
}
