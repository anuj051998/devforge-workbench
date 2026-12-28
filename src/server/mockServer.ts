import { randomUUID } from 'node:crypto';
import http from 'node:http';
import { runInQuickJsSandbox } from './scriptSandbox.js';
import { faker } from '@faker-js/faker';
import yaml from 'js-yaml';
import type {
  Collection,
  CollectionFolder,
  HttpMethod,
  HttpRequestItem,
  MockRouteConfig,
  StatefulMockResource,
} from '../shared/types.js';
import { pushConsoleLog } from './consoleLog.js';

interface CompiledMockRoute {
  method: string;
  pathPattern: string;
  status: number;
  delayMs: number;
  headers: Record<string, string>;
  requiredParams: Array<{ key: string; value: string }>;
  requiredQuery: Array<{ key: string; value: string }>;
  body: string;
  validationScript?: string;
}

interface StatefulStoreEntry {
  resource: StatefulMockResource;
  basePath: string;
  idField: string;
  rows: Array<Record<string, unknown>>;
}

let server: http.Server | null = null;
let activePort = 4311;
let activeCollectionName = '';
let activeRoutes: CompiledMockRoute[] = [];
let statefulStores: StatefulStoreEntry[] = [];

function parseSeedRows(seedJson: string): Array<Record<string, unknown>> {
  try {
    const parsed = JSON.parse(seedJson);
    if (Array.isArray(parsed)) {
      return parsed.filter(
        (x): x is Record<string, unknown> => Boolean(x) && typeof x === 'object' && !Array.isArray(x)
      );
    }
  } catch {
    // ignore invalid seed json
  }
  return [];
}

function initStatefulStores(col: Collection) {
  statefulStores = (col.statefulResources ?? [])
    .filter((r) => r.enabled && r.basePath.trim())
    .map((r) => ({
      resource: r,
      basePath: normalizeRoutePath(r.basePath).replace(/\/+$/, '') || '/',
      idField: r.idField?.trim() || 'id',
      rows: parseSeedRows(r.seedJson).map((row) => ({ ...row })),
    }));
}

export function resetStatefulMockResources(): { count: number } {
  for (const s of statefulStores) {
    s.rows = parseSeedRows(s.resource.seedJson).map((row) => ({ ...row }));
  }
  return { count: statefulStores.length };
}

async function handleStatefulCrud(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  reqMethod: string,
  reqPath: string,
  parsedUrl: URL
): Promise<boolean> {
  const cleanPath = reqPath.replace(/\/+$/, '') || '/';
  const store = statefulStores.find(
    (s) => cleanPath === s.basePath || cleanPath.startsWith(`${s.basePath}/`)
  );
  if (!store) return false;

  const itemId =
    cleanPath === store.basePath
      ? null
      : decodeURIComponent(cleanPath.slice(store.basePath.length + 1));
  if (itemId && itemId.includes('/')) return false;

  const cors = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'X-DevForgeWorkbench-Stateful-Mock': store.resource.name,
  };

  if (reqMethod === 'GET' && !itemId) {
    let items = store.rows;
    parsedUrl.searchParams.forEach((v, k) => {
      items = items.filter((row) => String(row[k] ?? '') === v);
    });
    res.writeHead(200, cors);
    res.end(JSON.stringify(items, null, 2));
    return true;
  }

  if (reqMethod === 'GET' && itemId) {
    const found = store.rows.find((r) => String(r[store.idField]) === itemId);
    res.writeHead(found ? 200 : 404, cors);
    res.end(JSON.stringify(found ?? { error: 'Not found', id: itemId }, null, 2));
    return true;
  }

  if (reqMethod === 'POST' && !itemId) {
    const raw = await readRawBody(req);
    let bodyObj: Record<string, unknown> = {};
    try {
      const p = JSON.parse(raw || '{}');
      if (p && typeof p === 'object' && !Array.isArray(p)) bodyObj = p;
    } catch {
      res.writeHead(400, cors);
      res.end(JSON.stringify({ error: 'Invalid JSON body' }));
      return true;
    }
    const newRow: Record<string, unknown> = {
      [store.idField]: bodyObj[store.idField] ?? randomUUID().slice(0, 8),
      ...bodyObj,
    };
    store.rows.push(newRow);
    res.writeHead(201, cors);
    res.end(JSON.stringify(newRow, null, 2));
    return true;
  }

  if ((reqMethod === 'PUT' || reqMethod === 'PATCH') && itemId) {
    const idx = store.rows.findIndex((r) => String(r[store.idField]) === itemId);
    if (idx === -1) {
      res.writeHead(404, cors);
      res.end(JSON.stringify({ error: 'Not found', id: itemId }));
      return true;
    }
    const raw = await readRawBody(req);
    let bodyObj: Record<string, unknown> = {};
    try {
      const p = JSON.parse(raw || '{}');
      if (p && typeof p === 'object' && !Array.isArray(p)) bodyObj = p;
    } catch {
      res.writeHead(400, cors);
      res.end(JSON.stringify({ error: 'Invalid JSON body' }));
      return true;
    }
    store.rows[idx] =
      reqMethod === 'PUT'
        ? { ...bodyObj, [store.idField]: store.rows[idx][store.idField] }
        : { ...store.rows[idx], ...bodyObj, [store.idField]: store.rows[idx][store.idField] };
    res.writeHead(200, cors);
    res.end(JSON.stringify(store.rows[idx], null, 2));
    return true;
  }

  if (reqMethod === 'DELETE' && itemId) {
    const idx = store.rows.findIndex((r) => String(r[store.idField]) === itemId);
    if (idx === -1) {
      res.writeHead(404, cors);
      res.end(JSON.stringify({ error: 'Not found', id: itemId }));
      return true;
    }
    const [removed] = store.rows.splice(idx, 1);
    res.writeHead(200, cors);
    res.end(JSON.stringify({ deleted: true, item: removed }, null, 2));
    return true;
  }

  return false;
}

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

function collectRoutes(col: Collection): CompiledMockRoute[] {
  const routes: CompiledMockRoute[] = [];

  for (const mr of col.mockRoutes ?? []) {
    if (!mr.enabled) continue;
    const hdrs: Record<string, string> = { 'Content-Type': 'application/json' };
    for (const h of mr.headers ?? []) {
      if (h.enabled && h.key.trim()) hdrs[h.key.trim()] = h.value;
    }
    routes.push({
      method: mr.method.toUpperCase(),
      pathPattern: normalizeRoutePath(mr.path),
      status: mr.status || 200,
      delayMs: Math.max(0, Math.min(30000, mr.delayMs ?? 0)),
      headers: hdrs,
      requiredParams: (mr.requiredParams ?? [])
        .filter((p) => p.enabled && p.key.trim())
        .map((p) => ({ key: p.key.trim(), value: p.value })),
      requiredQuery: (mr.requiredQuery ?? [])
        .filter((q) => q.enabled && q.key.trim())
        .map((q) => ({ key: q.key.trim(), value: q.value })),
      body: mr.responseBody ?? '{}',
      validationScript: mr.validationScript,
    });
  }

  const addReq = (r: HttpRequestItem) => {
    const ex = r.examples?.[0];
    routes.push({
      method: r.method.toUpperCase(),
      pathPattern: normalizeRoutePath(r.url),
      status: ex?.status ?? 200,
      delayMs: 0,
      headers: ex?.headers ?? { 'Content-Type': 'application/json' },
      requiredParams: [],
      requiredQuery: [],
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

function matchPathAndExtractParams(
  pattern: string,
  actual: string
): Record<string, string> | null {
  const pParts = pattern.split('/').filter(Boolean);
  const aParts = actual.split('/').filter(Boolean);
  if (pParts.length !== aParts.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < pParts.length; i++) {
    const p = pParts[i];
    const a = decodeURIComponent(aParts[i]);
    if (p.startsWith(':')) {
      params[p.slice(1)] = a;
    } else if (p.startsWith('{') && p.endsWith('}')) {
      params[p.slice(1, -1)] = a;
    } else if (p !== aParts[i]) {
      return null;
    }
  }
  return params;
}

function interpolateMockTemplate(
  template: string,
  ctx: {
    params: Record<string, string>;
    query: Record<string, string>;
    body: unknown;
  }
): string {
  return template.replace(/\{\{([^}]+)\}\}/g, (full, expr: string) => {
    const trimmed = expr.trim();
    if (trimmed.startsWith('params.')) {
      return ctx.params[trimmed.slice(7)] ?? '';
    }
    if (trimmed.startsWith('query.')) {
      return ctx.query[trimmed.slice(6)] ?? '';
    }
    if (trimmed.startsWith('body.') && ctx.body && typeof ctx.body === 'object') {
      const val = (ctx.body as Record<string, unknown>)[trimmed.slice(5)];
      return val === undefined ? '' : String(val);
    }
    return full;
  });
}

function readRawBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', () => resolve(''));
  });
}

export async function startMockServer(
  collection: Collection,
  port = 4311
): Promise<{
  running: boolean;
  port: number;
  url: string;
  collectionName: string;
  routeCount: number;
}> {
  await stopMockServer();
  activeRoutes = collectRoutes(collection);
  initStatefulStores(collection);
  activeCollectionName = collection.name;
  activePort = port;
  const mockDb: Record<string, unknown> = {};
  const resetDb = () => {
    for (const k of Object.keys(mockDb)) delete mockDb[k];
  };

  server = http.createServer(async (req, res) => {
    const reqMethod = (req.method ?? 'GET').toUpperCase();
    const parsedUrl = new URL(req.url ?? '/', `http://127.0.0.1:${port}`);
    const reqPath = parsedUrl.pathname;

    if (reqMethod === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': '*',
        'Access-Control-Allow-Headers': '*',
      });
      res.end();
      return;
    }

    if (await handleStatefulCrud(req, res, reqMethod, reqPath, parsedUrl)) {
      pushConsoleLog('http', 'info', `Stateful Mock ${reqMethod} ${reqPath}`);
      return;
    }

    let matched: CompiledMockRoute | null = null;
    let params: Record<string, string> = {};
    for (const rt of activeRoutes) {
      if (rt.method !== '*' && rt.method !== reqMethod) continue;
      const extracted = matchPathAndExtractParams(rt.pathPattern, reqPath);
      if (extracted) {
        matched = rt;
        params = extracted;
        break;
      }
    }

    if (!matched) {
      res.writeHead(404, {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
      });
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

    const query: Record<string, string> = {};
    parsedUrl.searchParams.forEach((v, k) => {
      query[k] = v;
    });

    const rawBody = await readRawBody(req);
    let parsedBody: unknown = rawBody;
    if (rawBody.trim()) {
      try {
        parsedBody = JSON.parse(rawBody);
      } catch {
        parsedBody = rawBody;
      }
    }

    // Validate required path params
    for (const rp of matched.requiredParams) {
      const actual = params[rp.key];
      if (actual === undefined || actual === '' || (rp.value && actual !== rp.value)) {
        res.writeHead(400, {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
        });
        res.end(
          JSON.stringify({
            error: `Path parameter "${rp.key}" validation failed`,
            expected: rp.value || '(non-empty)',
            actual: actual ?? null,
          })
        );
        return;
      }
    }

    // Validate required query params
    for (const rq of matched.requiredQuery) {
      const actual = query[rq.key];
      if (actual === undefined || actual === '' || (rq.value && actual !== rq.value)) {
        res.writeHead(400, {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
        });
        res.end(
          JSON.stringify({
            error: `Query parameter "${rq.key}" validation failed`,
            expected: rq.value || '(non-empty)',
            actual: actual ?? null,
          })
        );
        return;
      }
    }

    let finalStatus = matched.status;
    const finalHeaders: Record<string, string> = {
      'Access-Control-Allow-Origin': '*',
      ...matched.headers,
    };
    let finalBody = interpolateMockTemplate(matched.body, {
      params,
      query,
      body: parsedBody,
    });

    // Execute optional JS validation script
    if (matched.validationScript?.trim()) {
      let rejected: { status: number; message: string } | null = null;
      const sandboxRes = {
        status: finalStatus,
        headers: finalHeaders,
        body: finalBody,
      };

      try {
        let committedRes: { status?: number; headers?: Record<string, string>; body?: unknown } = sandboxRes;
        await runInQuickJsSandbox({
          code: `${matched.validationScript}\n;__host_commit(res, db);`,
          timeoutMs: 800,
          globalsJson: {
            req: {
              method: reqMethod,
              path: reqPath,
              params,
              query,
              headers: req.headers,
              body: parsedBody,
              rawBody,
            },
            res: sandboxRes,
            db: mockDb,
          },
          preludeCode: `
            globalThis.uuid = () => __host_uuid();
            globalThis.resetDb = () => { globalThis.db = {}; __host_reset_db(); };
            globalThis.assert = (cond, message = 'Validation failed') => {
              if (!cond) { __host_reject(400, String(message)); throw new Error(String(message)); }
            };
            globalThis.reject = (status = 400, message = 'Request rejected') => {
              __host_reject(Number(status) || 400, String(message));
              throw new Error(String(message));
            };
          `,
          hostFns: {
            __host_uuid: () => randomUUID(),
            __host_reset_db: () => {
              resetDb();
            },
            __host_reject: (status, message) => {
              rejected = { status: Number(status) || 400, message: String(message) };
            },
            __host_commit: (nextRes, nextDb) => {
              if (nextRes && typeof nextRes === 'object') {
                committedRes = nextRes as typeof committedRes;
              }
              if (nextDb && typeof nextDb === 'object') {
                for (const k of Object.keys(mockDb)) delete mockDb[k];
                Object.assign(mockDb, nextDb);
              }
            },
          },
        });
        finalStatus = typeof committedRes.status === 'number' ? committedRes.status : finalStatus;
        if (committedRes.headers && typeof committedRes.headers === 'object') {
          Object.assign(finalHeaders, committedRes.headers);
        }
        finalBody =
          typeof committedRes.body === 'string'
            ? committedRes.body
            : JSON.stringify(committedRes.body, null, 2);
      } catch (err) {
        const errStatus = (rejected as { status: number } | null)?.status ?? 400;
        const errMsg =
          (rejected as { message: string } | null)?.message ??
          (err instanceof Error ? err.message : 'Validation error');
        pushConsoleLog('http', 'warn', `Mock ${reqMethod} ${reqPath} -> ${errStatus}: ${errMsg}`);
        res.writeHead(errStatus, {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
        });
        res.end(JSON.stringify({ error: errMsg }));
        return;
      }
    }

    if (matched.delayMs > 0) {
      await new Promise((r) => setTimeout(r, matched.delayMs));
    }

    pushConsoleLog('http', 'info', `Mock ${reqMethod} ${reqPath} -> ${finalStatus}`);
    res.writeHead(finalStatus, finalHeaders);
    res.end(finalBody);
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

function resolveSchemaRef(doc: Record<string, unknown>, ref: string): Record<string, unknown> | null {
  if (!ref.startsWith('#/')) return null;
  const parts = ref.slice(2).split('/');
  let cur: unknown = doc;
  for (const p of parts) {
    if (!cur || typeof cur !== 'object') return null;
    cur = (cur as Record<string, unknown>)[p];
  }
  return cur && typeof cur === 'object' ? (cur as Record<string, unknown>) : null;
}

function synthesizeFromSchema(
  doc: Record<string, unknown>,
  schema: Record<string, unknown> | undefined,
  depth = 0,
  propName = ''
): unknown {
  if (!schema || depth > 5) return {};
  if (typeof schema.$ref === 'string') {
    const resolved = resolveSchemaRef(doc, schema.$ref);
    if (resolved) return synthesizeFromSchema(doc, resolved, depth + 1, propName);
  }
  if (schema.example !== undefined) return schema.example;
  if (Array.isArray(schema.enum) && schema.enum.length > 0) return schema.enum[0];
  if (Array.isArray(schema.allOf)) {
    const merged: Record<string, unknown> = {};
    for (const sub of schema.allOf) {
      const val = synthesizeFromSchema(doc, sub as Record<string, unknown>, depth + 1, propName);
      if (val && typeof val === 'object' && !Array.isArray(val)) Object.assign(merged, val);
    }
    return merged;
  }

  const type = schema.type;
  if (type === 'array') {
    const item = synthesizeFromSchema(
      doc,
      schema.items as Record<string, unknown> | undefined,
      depth + 1,
      propName
    );
    return [item];
  }
  if (type === 'object' || schema.properties) {
    const out: Record<string, unknown> = {};
    const props = (schema.properties as Record<string, Record<string, unknown>>) ?? {};
    for (const [k, propSchema] of Object.entries(props)) {
      out[k] = synthesizeFromSchema(doc, propSchema, depth + 1, k);
    }
    return out;
  }
  if (type === 'integer') {
    if (/age/i.test(propName)) return faker.number.int({ min: 18, max: 80 });
    if (/port/i.test(propName)) return faker.internet.port();
    return faker.number.int({ min: 1, max: 1000 });
  }
  if (type === 'number') {
    if (/price|amount|total|balance|cost/i.test(propName)) {
      return Number(faker.commerce.price({ min: 10, max: 500 }));
    }
    return Number(faker.number.float({ min: 1, max: 100, fractionDigits: 2 }));
  }
  if (type === 'boolean') return faker.datatype.boolean();
  if (type === 'string') {
    switch (schema.format) {
      case 'email':
        return faker.internet.email();
      case 'uuid':
        return faker.string.uuid();
      case 'date-time':
        return faker.date.recent().toISOString();
      case 'date':
        return faker.date.recent().toISOString().slice(0, 10);
      case 'uri':
      case 'url':
        return faker.internet.url();
      default: {
        const lower = propName.toLowerCase();
        if (lower.includes('email')) return faker.internet.email();
        if (lower === 'id' || lower.endsWith('id') || lower.includes('uuid')) {
          return faker.string.uuid();
        }
        if (lower.includes('firstname')) return faker.person.firstName();
        if (lower.includes('lastname')) return faker.person.lastName();
        if (lower.includes('name')) return faker.person.fullName();
        if (lower.includes('phone')) return faker.phone.number();
        if (lower.includes('city')) return faker.location.city();
        if (lower.includes('country')) return faker.location.country();
        if (lower.includes('address') || lower.includes('street')) {
          return faker.location.streetAddress();
        }
        if (lower.includes('avatar') || lower.includes('image')) return faker.image.avatar();
        if (lower.includes('url') || lower.includes('website')) return faker.internet.url();
        if (lower.includes('title')) return faker.lorem.words(3);
        if (lower.includes('desc') || lower.includes('summary')) return faker.lorem.sentence();
        if (lower.includes('company')) return faker.company.name();
        if (lower.includes('token')) return faker.string.alphanumeric(24);
        return faker.word.sample();
      }
    }
  }
  return {};
}

export function generateMocksFromOpenApi(rawText: string): {
  mockRoutes: MockRouteConfig[];
  statefulResources: StatefulMockResource[];
} {
  let doc: Record<string, unknown>;
  try {
    doc = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    doc = yaml.load(rawText) as Record<string, unknown>;
  }
  if (!doc || typeof doc !== 'object' || (!doc.openapi && !doc.swagger)) {
    throw new Error('Not a valid OpenAPI 3.x or Swagger 2.0 specification');
  }

  const paths = (doc.paths as Record<string, Record<string, unknown>>) ?? {};
  const mockRoutes: MockRouteConfig[] = [];
  const statefulResources: StatefulMockResource[] = [];
  const resourcePaths = new Set<string>();

  const validMethods = new Set(['get', 'post', 'put', 'patch', 'delete', 'head', 'options']);

  for (const [rawPath, pathObj] of Object.entries(paths)) {
    if (!pathObj || typeof pathObj !== 'object') continue;
    const colonPath = rawPath.replace(/\{([^}]+)\}/g, ':$1');

    // Detect CRUD collection path (e.g. /users with /users/{id})
    if (!rawPath.includes('{') && paths[`${rawPath.replace(/\/$/, '')}/{id}`]) {
      resourcePaths.add(rawPath.replace(/\/$/, '') || '/');
    }

    for (const [m, opObj] of Object.entries(pathObj)) {
      if (!validMethods.has(m.toLowerCase()) || !opObj || typeof opObj !== 'object') continue;
      const op = opObj as Record<string, unknown>;
      const responses = (op.responses as Record<string, Record<string, unknown>>) ?? {};
      const okKey =
        Object.keys(responses).find((k) => /^2\d\d$/.test(k)) ??
        Object.keys(responses)[0] ??
        '200';
      const status = /^\d+$/.test(okKey) ? Number(okKey) : 200;
      const respObj = responses[okKey] ?? {};
      const content = (respObj.content as Record<string, Record<string, unknown>>) ?? {};
      const jsonContent = content['application/json'] ?? Object.values(content)[0];
      const schema =
        (jsonContent?.schema as Record<string, unknown> | undefined) ??
        (respObj.schema as Record<string, unknown> | undefined);

      const sample = jsonContent?.example ?? synthesizeFromSchema(doc, schema);
      const bodyStr = typeof sample === 'string' ? sample : JSON.stringify(sample, null, 2);

      mockRoutes.push({
        id: randomUUID(),
        enabled: true,
        name: `${m.toUpperCase()} ${colonPath}`,
        method: m.toUpperCase() as HttpMethod,
        path: colonPath,
        status,
        delayMs: 0,
        headers: [{ id: randomUUID(), key: 'Content-Type', value: 'application/json', enabled: true }],
        requiredParams: [],
        requiredQuery: [],
        responseBody: bodyStr,
      });

      if (resourcePaths.has(rawPath.replace(/\/$/, '') || '/') && m.toLowerCase() === 'get') {
        const seedArr = Array.isArray(sample)
          ? [
            ...sample,
            synthesizeFromSchema(doc, (schema?.items as Record<string, unknown>) ?? schema),
            synthesizeFromSchema(doc, (schema?.items as Record<string, unknown>) ?? schema),
          ]
          : [sample, synthesizeFromSchema(doc, schema), synthesizeFromSchema(doc, schema)];
        statefulResources.push({
          id: randomUUID(),
          name: `${rawPath} CRUD`,
          basePath: rawPath.replace(/\/$/, '') || '/',
          idField: 'id',
          enabled: true,
          seedJson: JSON.stringify(seedArr, null, 2),
        });
      }
    }
  }

  return { mockRoutes, statefulResources };
}
