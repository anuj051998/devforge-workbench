import type { Collection, CollectionFolder, HttpRequestItem } from '../shared/types.js';

function collectRequests(col: Collection): HttpRequestItem[] {
  const out: HttpRequestItem[] = [...col.requests];
  const walk = (f: CollectionFolder) => {
    out.push(...f.requests);
    f.folders.forEach(walk);
  };
  col.folders.forEach(walk);
  return out;
}

export function exportCollectionAsOpenApi(col: Collection): Record<string, unknown> {
  const paths: Record<string, Record<string, unknown>> = {};
  const serversSet = new Set<string>();

  for (const req of collectRequests(col)) {
    let pathname = '/';
    const cleaned = req.url.replace(/\{\{[^}]+\}\}/g, 'var');
    try {
      const u = new URL(/^https?:\/\//i.test(cleaned) ? cleaned : `http://localhost${cleaned.startsWith('/') ? '' : '/'}${cleaned}`);
      pathname = u.pathname || '/';
      if (/^https?:\/\//i.test(req.url)) {
        serversSet.add(`${u.protocol}//${u.host}`);
      }
    } catch {
      pathname = req.url.split('?')[0] || '/';
    }

    // Convert :param to {param}
    pathname = pathname.replace(/:([a-zA-Z_][a-zA-Z0-9_]*)/g, '{$1}');
    if (!paths[pathname]) paths[pathname] = {};

    const parameters: Array<Record<string, unknown>> = [];
    for (const p of req.pathParams ?? []) {
      if (p.enabled && p.key.trim()) {
        parameters.push({
          name: p.key.trim(),
          in: 'path',
          required: true,
          schema: { type: 'string' },
          example: p.value || undefined,
        });
      }
    }
    for (const p of req.params ?? []) {
      if (p.enabled && p.key.trim()) {
        parameters.push({
          name: p.key.trim(),
          in: 'query',
          required: false,
          schema: { type: 'string' },
          example: p.value || undefined,
        });
      }
    }
    for (const h of req.headers ?? []) {
      if (h.enabled && h.key.trim()) {
        parameters.push({
          name: h.key.trim(),
          in: 'header',
          required: false,
          schema: { type: 'string' },
          example: h.value || undefined,
        });
      }
    }

    const op: Record<string, unknown> = {
      summary: req.name,
      description: req.description || undefined,
      parameters: parameters.length > 0 ? parameters : undefined,
      responses: {
        '200': {
          description: 'Successful response',
          ...(req.responseSchema?.trim()
            ? {
                content: {
                  'application/json': {
                    schema: (() => {
                      try {
                        return JSON.parse(req.responseSchema);
                      } catch {
                        return { type: 'object' };
                      }
                    })(),
                  },
                },
              }
            : {}),
        },
      },
    };

    if (req.method !== 'GET' && req.method !== 'HEAD' && req.body.mode !== 'none') {
      op.requestBody = {
        content: {
          [req.body.mode === 'urlencoded'
            ? 'application/x-www-form-urlencoded'
            : req.body.mode === 'formdata'
              ? 'multipart/form-data'
              : 'application/json']: {
            schema: { type: 'object' },
            example: req.body.raw || undefined,
          },
        },
      };
    }

    paths[pathname][req.method.toLowerCase()] = op;
  }

  return {
    openapi: '3.0.3',
    info: {
      title: col.name,
      version: '1.0.0',
      description: col.description || undefined,
    },
    servers:
      serversSet.size > 0
        ? Array.from(serversSet).map((url) => ({ url }))
        : [{ url: 'https://api.example.com' }],
    paths,
  };
}
