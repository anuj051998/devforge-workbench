import { randomUUID } from 'node:crypto';
import { faker } from '@faker-js/faker';
import yaml from 'js-yaml';
import { Agent as UndiciAgent, fetch as undiciFetch } from 'undici';
import type {
  AuthConfig,
  BodyConfig,
  Collection,
  CollectionFolder,
  Environment,
  HttpMethod,
  HttpRequestItem,
  KeyValuePair,
  SavedExample,
} from '../shared/types.js';

const VALID_METHODS: Set<string> = new Set([
  'GET',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'HEAD',
  'OPTIONS',
]);

function normalizeMethod(m?: string): HttpMethod {
  const upper = (m ?? 'GET').toUpperCase();
  return VALID_METHODS.has(upper) ? (upper as HttpMethod) : 'GET';
}

function kv(key: string, value: string, enabled = true, description?: string, secret = false): KeyValuePair {
  return { id: randomUUID(), key, value, enabled, description, secret };
}

// ============================================================================
// 1. Postman Collection v2.0 / v2.1 & Environment Importer
// ============================================================================

function parsePostmanEvents(events: unknown): {
  preRequestScript?: string;
  postResponseScript?: string;
} {
  if (!Array.isArray(events)) return {};
  const preParts: string[] = [];
  const postParts: string[] = [];
  for (const ev of events) {
    if (!ev || typeof ev !== 'object') continue;
    const e = ev as Record<string, unknown>;
    const listen = String(e.listen ?? '').toLowerCase();
    const script = e.script as Record<string, unknown> | undefined;
    const exec = script?.exec;
    const code = Array.isArray(exec)
      ? exec.map(String).join('\n')
      : typeof exec === 'string'
        ? exec
        : '';
    if (!code.trim()) continue;
    if (listen === 'prerequest') preParts.push(code);
    else if (listen === 'test') postParts.push(code);
  }
  return {
    preRequestScript: preParts.length > 0 ? preParts.join('\n\n') : undefined,
    postResponseScript: postParts.length > 0 ? postParts.join('\n\n') : undefined,
  };
}

export function parsePostmanCollection(raw: unknown): Collection {
  const doc = typeof raw === 'string' ? JSON.parse(raw) : (raw as Record<string, unknown>);
  if (!doc || typeof doc !== 'object') {
    throw new Error('Invalid Postman collection JSON');
  }

  const info = (doc.info as Record<string, unknown>) ?? {};
  const name = String(info.name ?? 'Imported Postman Collection');
  const description = info.description ? String(info.description) : undefined;
  const auth = parsePostmanAuth(doc.auth);
  const colScripts = parsePostmanEvents(doc.event);

  const variables: KeyValuePair[] = Array.isArray(doc.variable)
    ? doc.variable.map((v: Record<string, unknown>) =>
      kv(
        String(v.key ?? ''),
        String(v.value ?? ''),
        v.disabled !== true,
        undefined,
        v.type === 'secret'
      )
    )
    : [];

  const { folders, requests } = parsePostmanItems(
    Array.isArray(doc.item) ? doc.item : []
  );

  return {
    id: randomUUID(),
    name,
    description,
    auth,
    preRequestScript: colScripts.preRequestScript,
    postResponseScript: colScripts.postResponseScript,
    variables,
    folders,
    requests,
  };
}

function parsePostmanItems(items: unknown[]): {
  folders: CollectionFolder[];
  requests: HttpRequestItem[];
} {
  const folders: CollectionFolder[] = [];
  const requests: HttpRequestItem[] = [];

  for (const rawItem of items) {
    if (!rawItem || typeof rawItem !== 'object') continue;
    const item = rawItem as Record<string, unknown>;

    if (Array.isArray(item.item)) {
      const nested = parsePostmanItems(item.item);
      folders.push({
        id: randomUUID(),
        name: String(item.name ?? 'Folder'),
        auth: parsePostmanAuth(item.auth),
        folders: nested.folders,
        requests: nested.requests,
      });
    } else if (item.request) {
      requests.push(parsePostmanRequest(item));
    }
  }

  return { folders, requests };
}

function parsePostmanRequest(item: Record<string, unknown>): HttpRequestItem {
  const req =
    typeof item.request === 'string'
      ? ({ method: 'GET', url: item.request } as Record<string, unknown>)
      : ((item.request as Record<string, unknown>) ?? {});

  const { url, params, pathParams } = parsePostmanUrl(req.url);

  const headers: KeyValuePair[] = Array.isArray(req.header)
    ? req.header.map((h: Record<string, unknown>) =>
      kv(
        String(h.key ?? ''),
        String(h.value ?? ''),
        h.disabled !== true,
        h.description ? String(h.description) : undefined
      )
    )
    : [];

  const auth = parsePostmanAuth(req.auth) ?? { type: 'inherit' };
  const body = parsePostmanBody(req.body);
  const itemScripts = parsePostmanEvents(item.event);

  const examples: SavedExample[] = Array.isArray(item.response)
    ? item.response.map((ex: Record<string, unknown>) => {
      const exHeaders: Record<string, string> = {};
      if (Array.isArray(ex.header)) {
        for (const h of ex.header as Array<Record<string, unknown>>) {
          if (h.key) exHeaders[String(h.key)] = String(h.value ?? '');
        }
      }
      return {
        id: randomUUID(),
        name: String(ex.name ?? 'Example'),
        status: Number(ex.code ?? 200),
        statusText: String(ex.status ?? 'OK'),
        headers: exHeaders,
        body: String(ex.body ?? ''),
        createdAt: new Date().toISOString(),
      };
    })
    : [];

  return {
    id: randomUUID(),
    kind: 'http',
    name: String(item.name ?? url ?? 'Request'),
    method: normalizeMethod(req.method ? String(req.method) : 'GET'),
    url,
    params,
    pathParams,
    headers,
    auth,
    body,
    preRequestScript: itemScripts.preRequestScript,
    postResponseScript: itemScripts.postResponseScript,
    examples: examples.length > 0 ? examples : undefined,
    description: req.description ? String(req.description) : undefined,
  };
}

function parsePostmanUrl(rawUrl: unknown): {
  url: string;
  params: KeyValuePair[];
  pathParams: KeyValuePair[];
} {
  if (typeof rawUrl === 'string') {
    return { url: rawUrl, params: [], pathParams: [] };
  }
  if (!rawUrl || typeof rawUrl !== 'object') {
    return { url: '', params: [], pathParams: [] };
  }
  const u = rawUrl as Record<string, unknown>;
  let url = String(u.raw ?? '');
  const qIdx = url.indexOf('?');
  if (qIdx !== -1) {
    url = url.slice(0, qIdx);
  }

  const params: KeyValuePair[] = Array.isArray(u.query)
    ? u.query.map((q: Record<string, unknown>) =>
      kv(
        String(q.key ?? ''),
        String(q.value ?? ''),
        q.disabled !== true,
        q.description ? String(q.description) : undefined
      )
    )
    : [];

  const pathParams: KeyValuePair[] = Array.isArray(u.variable)
    ? u.variable.map((v: Record<string, unknown>) =>
      kv(
        String(v.key ?? ''),
        String(v.value ?? ''),
        true,
        v.description ? String(v.description) : undefined
      )
    )
    : [];

  return { url, params, pathParams };
}

function parsePostmanAuth(rawAuth: unknown): AuthConfig | undefined {
  if (!rawAuth || typeof rawAuth !== 'object') return undefined;
  const a = rawAuth as Record<string, unknown>;
  const type = String(a.type ?? 'none').toLowerCase();

  const readPairs = (arr: unknown): Record<string, string> => {
    const out: Record<string, string> = {};
    if (Array.isArray(arr)) {
      for (const item of arr as Array<Record<string, unknown>>) {
        if (item.key) out[String(item.key)] = String(item.value ?? '');
      }
    }
    return out;
  };

  if (type === 'bearer') {
    const map = readPairs(a.bearer);
    return { type: 'bearer', bearerToken: map.token ?? '' };
  }
  if (type === 'basic') {
    const map = readPairs(a.basic);
    return {
      type: 'basic',
      basicUsername: map.username ?? '',
      basicPassword: map.password ?? '',
    };
  }
  if (type === 'apikey') {
    const map = readPairs(a.apikey);
    return {
      type: 'apikey',
      apiKeyName: map.key ?? 'X-API-Key',
      apiKeyValue: map.value ?? '',
      apiKeyIn: map.in === 'query' ? 'query' : 'header',
    };
  }
  if (type === 'noauth') return { type: 'none' };
  return undefined;
}

function parsePostmanBody(rawBody: unknown): BodyConfig {
  if (!rawBody || typeof rawBody !== 'object') return { mode: 'none' };
  const b = rawBody as Record<string, unknown>;
  const mode = String(b.mode ?? 'none');

  if (mode === 'raw') {
    const options = (b.options as Record<string, unknown>) ?? {};
    const rawLang =
      ((options.raw as Record<string, unknown>)?.language as string) ?? 'json';
    const isJson = rawLang === 'json';
    return {
      mode: isJson ? 'json' : 'raw',
      raw: String(b.raw ?? ''),
      rawLanguage: isJson
        ? 'json'
        : rawLang === 'xml' || rawLang === 'html' || rawLang === 'javascript'
          ? rawLang
          : 'text',
    };
  }

  if (mode === 'urlencoded' && Array.isArray(b.urlencoded)) {
    return {
      mode: 'urlencoded',
      urlencoded: b.urlencoded.map((item: Record<string, unknown>) =>
        kv(String(item.key ?? ''), String(item.value ?? ''), item.disabled !== true)
      ),
    };
  }

  if (mode === 'formdata' && Array.isArray(b.formdata)) {
    return {
      mode: 'formdata',
      formdata: b.formdata.map((item: Record<string, unknown>) =>
        kv(String(item.key ?? ''), String(item.value ?? ''), item.disabled !== true)
      ),
    };
  }

  if (mode === 'graphql' && b.graphql && typeof b.graphql === 'object') {
    const g = b.graphql as Record<string, unknown>;
    return {
      mode: 'graphql',
      graphqlQuery: String(g.query ?? ''),
      graphqlVariables:
        typeof g.variables === 'string'
          ? g.variables
          : g.variables
            ? JSON.stringify(g.variables, null, 2)
            : '',
    };
  }

  return { mode: 'none' };
}

export function parsePostmanEnvironment(raw: unknown): Environment {
  const doc = typeof raw === 'string' ? JSON.parse(raw) : (raw as Record<string, unknown>);
  if (!doc || typeof doc !== 'object') {
    throw new Error('Invalid Postman environment JSON');
  }
  const name = String(doc.name ?? 'Imported Environment');
  const values = Array.isArray(doc.values) ? doc.values : [];
  const variables: KeyValuePair[] = values.map((v: Record<string, unknown>) =>
    kv(
      String(v.key ?? ''),
      String(v.value ?? ''),
      v.enabled !== false,
      undefined,
      v.type === 'secret'
    )
  );
  return { id: randomUUID(), name, variables };
}

// ============================================================================
// 2. OpenAPI 3.x / Swagger 2.0 Importer (JSON or YAML)
// ============================================================================

export function parseOpenApiSpec(rawText: string, sourceUrl?: string): Collection {
  let doc: Record<string, unknown>;
  try {
    doc = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    doc = yaml.load(rawText) as Record<string, unknown>;
  }

  if (!doc || typeof doc !== 'object' || (!doc.openapi && !doc.swagger)) {
    throw new Error('Not a valid OpenAPI 3.x or Swagger 2.0 specification');
  }

  const info = (doc.info as Record<string, unknown>) ?? {};
  const title = String(info.title ?? 'OpenAPI Collection');
  const description = info.description ? String(info.description) : undefined;

  let sourceOrigin = '';
  let sourceProto = 'https';
  if (sourceUrl) {
    try {
      const parsed = new URL(sourceUrl);
      sourceOrigin = parsed.origin;
      sourceProto = parsed.protocol.replace(':', '') || 'https';
    } catch {
      // ignore invalid sourceUrl
    }
  }

  // Determine baseUrl
  let baseUrl = sourceOrigin || 'http://localhost:3000';
  if (Array.isArray(doc.servers) && doc.servers.length > 0) {
    const first = doc.servers[0] as Record<string, unknown>;
    if (first.url) {
      const rawServer = String(first.url).trim();
      if (rawServer.startsWith('/') && sourceOrigin) {
        baseUrl = new URL(rawServer, sourceOrigin).toString().replace(/\/+$/, '');
      } else {
        baseUrl = rawServer.replace(/\/+$/, '');
      }
    }
  } else if (doc.host) {
    const scheme =
      Array.isArray(doc.schemes) && doc.schemes.length > 0
        ? String(doc.schemes[0])
        : sourceProto;
    const basePath = doc.basePath ? String(doc.basePath) : '';
    baseUrl = `${scheme}://${String(doc.host)}${basePath}`.replace(/\/+$/, '');
  } else if (sourceOrigin && doc.basePath) {
    baseUrl = `${sourceOrigin}${String(doc.basePath)}`.replace(/\/+$/, '');
  }

  const variables: KeyValuePair[] = [kv('baseUrl', baseUrl, true, 'Base API URL')];

  const folderMap = new Map<string, CollectionFolder>();
  const rootRequests: HttpRequestItem[] = [];

  const paths = (doc.paths as Record<string, Record<string, unknown>>) ?? {};
  for (const [routePath, pathItem] of Object.entries(paths)) {
    if (!pathItem || typeof pathItem !== 'object') continue;
    const sharedParams = Array.isArray(pathItem.parameters) ? pathItem.parameters : [];

    for (const [methodKey, opRaw] of Object.entries(pathItem)) {
      const upper = methodKey.toUpperCase();
      if (!VALID_METHODS.has(upper) || !opRaw || typeof opRaw !== 'object') continue;

      const op = opRaw as Record<string, unknown>;
      const opParams = [
        ...sharedParams,
        ...(Array.isArray(op.parameters) ? op.parameters : []),
      ] as Array<Record<string, unknown>>;

      const queryParams: KeyValuePair[] = [];
      const pathParams: KeyValuePair[] = [];
      const headers: KeyValuePair[] = [];
      const formDataFields: NonNullable<BodyConfig['formdata']> = [];
      let body: BodyConfig = { mode: 'none' };

      for (const p of opParams) {
        const resolvedParam = resolveRef(p, doc) as Record<string, unknown>;
        const pIn = String(resolvedParam.in ?? '');
        const pName = String(resolvedParam.name ?? '');
        const pDesc = resolvedParam.description
          ? String(resolvedParam.description)
          : undefined;
        const exampleVal =
          resolvedParam.example !== undefined
            ? String(resolvedParam.example)
            : '';

        if (pIn === 'query') {
          queryParams.push(kv(pName, exampleVal, Boolean(resolvedParam.required), pDesc));
        } else if (pIn === 'path') {
          pathParams.push(kv(pName, exampleVal || `:${pName}`, true, pDesc));
        } else if (pIn === 'header') {
          headers.push(kv(pName, exampleVal, Boolean(resolvedParam.required), pDesc));
        } else if (pIn === 'body' && resolvedParam.schema) {
          // Swagger 2.0 body parameter
          const sample = generateSampleFromSchema(resolvedParam.schema, doc);
          body = {
            mode: 'json',
            raw: JSON.stringify(sample, null, 2),
            rawLanguage: 'json',
          };
        } else if (pIn === 'formData') {
          const isFile = resolvedParam.type === 'file';
          formDataFields.push({
            id: randomUUID(),
            key: pName,
            value: isFile ? '' : exampleVal,
            enabled: true,
            description: pDesc,
            type: isFile ? 'file' : 'text'
          });
        }
      }

      if (formDataFields.length > 0 && body.mode === 'none') {
        const consumes = Array.isArray(op.consumes)
          ? (op.consumes as string[]).map((c) => c.toLowerCase())
          : [];
        const hasFile = formDataFields.some((f) => f.type === 'file');
        if (!hasFile && consumes.includes('application/x-www-form-urlencoded')) {
          body = {
            mode: 'urlencoded',
            urlencoded: formDataFields.map((f) =>
              kv(f.key, f.value, f.enabled, f.description)
            ),
          };
        } else {
          body = {
            mode: 'formdata',
            formdata: formDataFields,
          };
        }
      }

      // OpenAPI 3.x requestBody
      if (op.requestBody && typeof op.requestBody === 'object') {
        const rb = resolveRef(op.requestBody, doc) as Record<string, unknown>;
        const content = (rb.content as Record<string, Record<string, unknown>>) ?? {};
        const jsonMedia = content['application/json'];
        const formMedia = content['multipart/form-data'];
        const urlEncMedia = content['application/x-www-form-urlencoded'];
        const fallbackMedia = Object.values(content)[0];

        if (jsonMedia?.schema) {
          const sample =
            jsonMedia.example !== undefined
              ? jsonMedia.example
              : generateSampleFromSchema(jsonMedia.schema, doc);
          body = {
            mode: 'json',
            raw: JSON.stringify(sample, null, 2),
            rawLanguage: 'json',
          };
        } else if (formMedia?.schema) {
          const schemaObj = resolveRef(formMedia.schema, doc) as Record<string, unknown>;
          const props = (schemaObj?.properties as Record<string, Record<string, unknown>>) ?? {};
          body = {
            mode: 'formdata',
            formdata: Object.entries(props).map(([k, pSchema]) => ({
              id: randomUUID(),
              key: k,
              value: '',
              enabled: true,
              fieldType: pSchema?.format === 'binary' ? 'file' : 'text',
            })),
          };
        } else if (urlEncMedia?.schema) {
          const schemaObj = resolveRef(urlEncMedia.schema, doc) as Record<string, unknown>;
          const props = (schemaObj?.properties as Record<string, Record<string, unknown>>) ?? {};
          body = {
            mode: 'urlencoded',
            urlencoded: Object.keys(props).map((k) => kv(k, '', true)),
          };
        } else if (fallbackMedia?.schema) {
          const sample =
            fallbackMedia.example !== undefined
              ? fallbackMedia.example
              : generateSampleFromSchema(fallbackMedia.schema, doc);
          body = {
            mode: 'json',
            raw: JSON.stringify(sample, null, 2),
            rawLanguage: 'json',
          };
        }
      }

      const cleanRoute = routePath.startsWith('/') ? routePath : `/${routePath}`;
      const reqItem: HttpRequestItem = {
        id: randomUUID(),
        kind: 'http',
        name: String(op.summary ?? op.operationId ?? `${upper} ${cleanRoute}`),
        method: upper as HttpMethod,
        url: `{{baseUrl}}${cleanRoute}`,
        params: queryParams,
        pathParams,
        headers,
        auth: { type: 'inherit' },
        body,
        description: op.description ? String(op.description) : undefined,
      };

      const tags = Array.isArray(op.tags) ? op.tags : [];
      if (tags.length > 0) {
        const tagName = String(tags[0]);
        let folder = folderMap.get(tagName);
        if (!folder) {
          folder = {
            id: randomUUID(),
            name: tagName,
            folders: [],
            requests: [],
          };
          folderMap.set(tagName, folder);
        }
        folder.requests.push(reqItem);
      } else {
        rootRequests.push(reqItem);
      }
    }
  }

  return {
    id: randomUUID(),
    name: title,
    description,
    variables,
    folders: Array.from(folderMap.values()),
    requests: rootRequests,
  };
}

function resolveRef(
  obj: unknown,
  root: Record<string, unknown>,
  seen = new Set<string>()
): unknown {
  if (!obj || typeof obj !== 'object') return obj;
  const rec = obj as Record<string, unknown>;
  if (typeof rec.$ref !== 'string') return obj;
  if (seen.has(rec.$ref)) return {};
  seen.add(rec.$ref);

  if (rec.$ref.startsWith('#/')) {
    const parts = rec.$ref.slice(2).split('/');
    let cur: unknown = root;
    for (const part of parts) {
      if (cur && typeof cur === 'object') {
        cur = (cur as Record<string, unknown>)[part];
      } else {
        return {};
      }
    }
    return resolveRef(cur, root, seen);
  }
  return obj;
}

function generateSampleFromSchema(
  rawSchema: unknown,
  root: Record<string, unknown>,
  depth = 0,
  propName = ''
): unknown {
  if (depth > 4 || !rawSchema || typeof rawSchema !== 'object') return {};
  const schema = resolveRef(rawSchema, root) as Record<string, unknown>;
  if (!schema || typeof schema !== 'object') return {};

  if (schema.example !== undefined) return schema.example;
  if (Array.isArray(schema.enum) && schema.enum.length > 0) return schema.enum[0];

  const type = String(schema.type ?? (schema.properties ? 'object' : 'string'));
  if (type === 'object') {
    const out: Record<string, unknown> = {};
    const props = (schema.properties as Record<string, unknown>) ?? {};
    for (const [k, propSchema] of Object.entries(props)) {
      out[k] = generateSampleFromSchema(propSchema, root, depth + 1, k);
    }
    return out;
  }
  if (type === 'array') {
    return [generateSampleFromSchema(schema.items, root, depth + 1, propName)];
  }
  if (type === 'integer') return faker.number.int({ min: 1, max: 1000 });
  if (type === 'number') return Number(faker.number.float({ min: 1, max: 500, fractionDigits: 2 }));
  if (type === 'boolean') return faker.datatype.boolean();
  if (schema.format === 'date-time') return faker.date.recent().toISOString();
  if (schema.format === 'date') return faker.date.recent().toISOString().slice(0, 10);
  if (schema.format === 'email' || /email/i.test(propName)) return faker.internet.email();
  if (schema.format === 'uuid' || /^id$|uuid/i.test(propName)) return faker.string.uuid();
  if (schema.format === 'uri' || schema.format === 'url' || /url/i.test(propName)) {
    return faker.internet.url();
  }
  if (/name/i.test(propName)) return faker.person.fullName();
  return faker.word.sample();
}

// ============================================================================
// 3. cURL Command Importer
// ============================================================================

export function parseCurlCommand(curlText: string): HttpRequestItem {
  const tokens = tokenizeShell(curlText.trim());
  if (tokens.length === 0) {
    throw new Error('Empty cURL command');
  }

  let method: HttpMethod = 'GET';
  let explicitMethod = false;
  let url = '';
  const headers: KeyValuePair[] = [];
  const dataParts: string[] = [];

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (i === 0 && tok.toLowerCase() === 'curl') continue;

    if ((tok === '-X' || tok === '--request') && tokens[i + 1]) {
      method = normalizeMethod(tokens[++i]);
      explicitMethod = true;
    } else if ((tok === '-H' || tok === '--header') && tokens[i + 1]) {
      const h = tokens[++i];
      const colon = h.indexOf(':');
      if (colon > 0) {
        headers.push(kv(h.slice(0, colon).trim(), h.slice(colon + 1).trim()));
      }
    } else if (
      (tok === '-d' || tok === '--data' || tok === '--data-raw' || tok === '--data-binary') &&
      tokens[i + 1]
    ) {
      dataParts.push(tokens[++i]);
    } else if (!tok.startsWith('-') && !url) {
      url = tok;
    }
  }

  if (!explicitMethod && dataParts.length > 0) {
    method = 'POST';
  }

  const rawBody = dataParts.join('&');
  let body: BodyConfig = { mode: 'none' };
  if (rawBody) {
    const looksJson = rawBody.trim().startsWith('{') || rawBody.trim().startsWith('[');
    body = {
      mode: looksJson ? 'json' : 'raw',
      raw: rawBody,
      rawLanguage: looksJson ? 'json' : 'text',
    };
  }

  return {
    id: randomUUID(),
    kind: 'http',
    name: url ? `${method} ${url}` : 'Imported cURL',
    method,
    url,
    params: [],
    pathParams: [],
    headers,
    auth: { type: 'none' },
    body,
  };
}

function tokenizeShell(input: string): string[] {
  const cleaned = input.replace(/\\\r?\n/g, ' ');
  const tokens: string[] = [];
  let cur = '';
  let quote: '"' | "'" | null = null;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (quote) {
      if (ch === quote) {
        quote = null;
      } else if (ch === '\\' && quote === '"' && i + 1 < cleaned.length) {
        cur += cleaned[++i];
      } else {
        cur += ch;
      }
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (/\s/.test(ch)) {
      if (cur.length > 0) {
        tokens.push(cur);
        cur = '';
      }
    } else {
      cur += ch;
    }
  }
  if (cur.length > 0) tokens.push(cur);
  return tokens;
}

export function parseHarArchive(rawText: string, fallbackName = 'HAR Capture'): Collection {
  const parsed = JSON.parse(rawText) as {
    log?: {
      entries?: Array<{
        request?: {
          method?: string;
          url?: string;
          headers?: Array<{ name?: string; value?: string }>;
          queryString?: Array<{ name?: string; value?: string }>;
          postData?: {
            mimeType?: string;
            text?: string;
            params?: Array<{ name?: string; value?: string }>;
          };
        };
      }>;
    };
  };

  const entries = parsed?.log?.entries;
  if (!Array.isArray(entries)) {
    throw new Error('Invalid HAR archive: missing log.entries array');
  }

  const requests: HttpRequestItem[] = [];
  for (const entry of entries) {
    const req = entry.request;
    if (!req?.url) continue;
    const method = (req.method ?? 'GET').toUpperCase() as HttpMethod;

    let cleanUrl = req.url;
    const params: KeyValuePair[] = [];
    try {
      const u = new URL(req.url);
      cleanUrl = `${u.origin}${u.pathname}`;
      u.searchParams.forEach((v, k) => {
        params.push({ id: randomUUID(), key: k, value: v, enabled: true });
      });
    } catch {
      if (Array.isArray(req.queryString)) {
        for (const q of req.queryString) {
          if (q.name) {
            params.push({ id: randomUUID(), key: q.name, value: q.value ?? '', enabled: true });
          }
        }
      }
    }

    const headers: KeyValuePair[] = [];
    for (const h of req.headers ?? []) {
      const name = h.name ?? '';
      if (!name || name.startsWith(':') || /^content-length$/i.test(name)) continue;
      headers.push({ id: randomUUID(), key: name, value: h.value ?? '', enabled: true });
    }

    let body: BodyConfig = { mode: 'none' };
    if (req.postData) {
      const mime = (req.postData.mimeType ?? '').toLowerCase();
      if (mime.includes('json')) {
        body = { mode: 'json', raw: req.postData.text ?? '' };
      } else if (mime.includes('x-www-form-urlencoded') && Array.isArray(req.postData.params)) {
        body = {
          mode: 'urlencoded',
          urlencoded: req.postData.params.map((p) => ({
            id: randomUUID(),
            key: p.name ?? '',
            value: p.value ?? '',
            enabled: true,
          })),
        };
      } else if (req.postData.text) {
        body = { mode: 'raw', raw: req.postData.text, rawLanguage: 'text' };
      }
    }

    let label = cleanUrl;
    try {
      const u = new URL(cleanUrl);
      label = `${method} ${u.pathname}`;
    } catch {
      label = `${method} ${cleanUrl}`;
    }

    requests.push({
      id: randomUUID(),
      kind: 'http',
      name: label,
      method,
      url: cleanUrl,
      params,
      pathParams: [],
      headers,
      auth: { type: 'none' },
      body,
    });
  }

  return {
    id: randomUUID(),
    name: fallbackName,
    description: `Imported ${requests.length} requests from HAR archive`,
    folders: [],
    requests,
    variables: [],
  };
}

function requestIdentityKey(r: HttpRequestItem): string {
  const urlClean = r.url.trim().split('?')[0].replace(/\/+$/, '');
  return `${r.method.toUpperCase()}::${urlClean}`;
}

function collectExistingKeys(col: Collection, out = new Set<string>()): Set<string> {
  col.requests.forEach((r) => out.add(requestIdentityKey(r)));
  const walk = (f: CollectionFolder) => {
    f.requests.forEach((r) => out.add(requestIdentityKey(r)));
    f.folders.forEach(walk);
  };
  col.folders.forEach(walk);
  return out;
}

export function mergeImportedCollection(
  existing: Collection,
  incoming: Collection
): { collection: Collection; addedCount: number; addedNames: string[] } {
  const merged = structuredClone(existing);
  const seenKeys = collectExistingKeys(merged);
  const addedNames: string[] = [];

  for (const r of incoming.requests) {
    const key = requestIdentityKey(r);
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      merged.requests.push(structuredClone(r));
      addedNames.push(`${r.method} ${r.name}`);
    }
  }

  const mergeFolder = (targetList: CollectionFolder[], incomingFolder: CollectionFolder) => {
    const match = targetList.find(
      (f) => f.name.trim().toLowerCase() === incomingFolder.name.trim().toLowerCase()
    );
    if (!match) {
      const cloned = structuredClone(incomingFolder);
      const countNew = (f: CollectionFolder) => {
        f.requests = f.requests.filter((r) => {
          const k = requestIdentityKey(r);
          if (seenKeys.has(k)) return false;
          seenKeys.add(k);
          addedNames.push(`${r.method} ${r.name}`);
          return true;
        });
        f.folders.forEach(countNew);
      };
      countNew(cloned);
      if (cloned.requests.length > 0 || cloned.folders.length > 0) {
        targetList.push(cloned);
      }
      return;
    }

    for (const r of incomingFolder.requests) {
      const key = requestIdentityKey(r);
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        match.requests.push(structuredClone(r));
        addedNames.push(`${r.method} ${r.name}`);
      }
    }
    for (const sub of incomingFolder.folders) {
      mergeFolder(match.folders, sub);
    }
  };

  for (const f of incoming.folders) {
    mergeFolder(merged.folders, f);
  }

  return {
    collection: merged,
    addedCount: addedNames.length,
    addedNames,
  };
}

export function parseCollectionByFormat(
  rawText: string,
  format?: 'openapi' | 'postman' | 'har'
): Collection {
  if (format === 'postman') return parsePostmanCollection(rawText);
  if (format === 'har') return parseHarArchive(rawText, 'HAR Import');
  if (format === 'openapi') return parseOpenApiSpec(rawText);
  try {
    const parsed = JSON.parse(rawText);
    if (parsed?.info && Array.isArray(parsed?.item)) return parsePostmanCollection(rawText);
    if (parsed?.log?.entries) return parseHarArchive(rawText, 'HAR Import');
  } catch {
    // YAML or OpenAPI fallback
  }
  return parseOpenApiSpec(rawText);
}

function isOpenApiText(text: string): boolean {
  const t = text.trim();
  if (!t || t.startsWith('<')) return false;
  try {
    const obj = JSON.parse(t) as Record<string, unknown>;
    return Boolean(obj && typeof obj === 'object' && (obj.openapi || obj.swagger));
  } catch {
    try {
      const obj = yaml.load(t) as Record<string, unknown>;
      return Boolean(obj && typeof obj === 'object' && (obj.openapi || obj.swagger));
    } catch {
      return false;
    }
  }
}

async function fetchTextSmart(targetUrl: string): Promise<{ ok: boolean; status: number; text: string; finalUrl: string }> {
  const headers = {
    Accept: 'application/json, application/yaml, text/yaml, application/x-yaml, text/html, */*',
  };
  try {
    const res = await undiciFetch(targetUrl, {
      redirect: 'follow',
      headers,
      signal: AbortSignal.timeout(15_000),
    });
    return {
      ok: res.ok,
      status: res.status,
      text: await res.text(),
      finalUrl: res.url || targetUrl,
    };
  } catch (err) {
    // Retry with relaxed TLS for localhost / internal self-signed dev servers
    const u = new URL(targetUrl);
    if (u.protocol === 'https:') {
      const agent = new UndiciAgent({ connect: { rejectUnauthorized: false } });
      try {
        const res = await undiciFetch(targetUrl, {
          redirect: 'follow',
          headers,
          dispatcher: agent,
          signal: AbortSignal.timeout(15_000),
        });
        return {
          ok: res.ok,
          status: res.status,
          text: await res.text(),
          finalUrl: res.url || targetUrl,
        };
      } finally {
        await agent.close().catch(() => { });
      }
    }
    throw err;
  }
}

function extractSpecUrlsFromHtmlOrConfig(body: string, baseUrl: string): string[] {
  const candidates: string[] = [];
  const addCandidate = (raw: string) => {
    try {
      const resolved = new URL(raw.trim(), baseUrl).toString();
      if (!candidates.includes(resolved)) candidates.push(resolved);
    } catch {
      // ignore invalid URL
    }
  };

  // 1. swagger-config JSON: { "url": "...", "urls": [{ "url": "..." }] } or { "configUrl": "..." }
  try {
    const json = JSON.parse(body) as Record<string, unknown>;
    if (typeof json.url === 'string') addCandidate(json.url);
    if (typeof json.configUrl === 'string') addCandidate(json.configUrl);
    if (Array.isArray(json.urls)) {
      for (const item of json.urls) {
        if (item && typeof item === 'object' && typeof (item as { url?: unknown }).url === 'string') {
          addCandidate((item as { url: string }).url);
        }
      }
    }
  } catch {
    // Not JSON — inspect HTML / JS
  }

  // 2. Swagger UI / Redoc HTML patterns
  const patterns = [
    /url\s*:\s*["']([^"']+\.(?:json|ya?ml)[^"']*)["']/gi,
    /url\s*:\s*["']([^"']*api-docs[^"']*)["']/gi,
    /spec-url\s*=\s*["']([^"']+)["']/gi,
    /configUrl\s*:\s*["']([^"']+)["']/gi,
    /<script[^>]+src=["']([^"']*swagger-ui-init\.js[^"']*)["']/gi,
  ];
  for (const rx of patterns) {
    let m: RegExpExecArray | null;
    while ((m = rx.exec(body)) !== null) {
      if (m[1]) addCandidate(m[1]);
    }
  }

  // 3. Common sibling spec endpoints
  try {
    const u = new URL(baseUrl);
    const origin = u.origin;
    const baseDir = u.pathname.endsWith('/') ? u.pathname : u.pathname.replace(/\/[^/]*$/, '/');
    for (const rel of [
      `${baseDir}swagger.json`,
      `${baseDir}openapi.json`,
      `${baseDir}v1/swagger.json`,
      `${origin}/swagger/v1/swagger.json`,
      `${origin}/v3/api-docs`,
      `${origin}/v3/api-docs/swagger-config`,
      `${origin}/v2/api-docs`,
      `${origin}/openapi.json`,
      `${origin}/swagger.json`,
      `${origin}/api-json`,
    ]) {
      addCandidate(rel);
    }
  } catch {
    // ignore
  }

  return candidates;
}

export async function fetchOpenApiSpecFromUrl(inputUrl: string): Promise<string> {
  const first = await fetchTextSmart(inputUrl);
  if (!first.ok) {
    throw new Error(`Failed to fetch OpenAPI URL: HTTP ${first.status}`);
  }
  if (isOpenApiText(first.text)) {
    return first.text;
  }

  // Attempt auto-discovery from Swagger UI HTML, swagger-ui-init.js, or swagger-config
  const candidates = extractSpecUrlsFromHtmlOrConfig(first.text, first.finalUrl);
  for (const candidateUrl of candidates) {
    try {
      const next = await fetchTextSmart(candidateUrl);
      if (!next.ok) continue;
      if (isOpenApiText(next.text)) {
        return next.text;
      }
      // One more hop for swagger-ui-init.js or swagger-config JSON
      const nested = extractSpecUrlsFromHtmlOrConfig(next.text, next.finalUrl);
      for (const nestedUrl of nested.slice(0, 4)) {
        const deep = await fetchTextSmart(nestedUrl);
        if (deep.ok && isOpenApiText(deep.text)) {
          return deep.text;
        }
      }
    } catch {
      // try next candidate
    }
  }

  throw new Error(
    'URL did not return a valid OpenAPI 3.x or Swagger 2.0 specification (and no spec link was found in the page)'
  );
}
