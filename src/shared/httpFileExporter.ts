import type { Collection, CollectionFolder, HttpRequestItem } from './types.js';

export function requestToHttpBlock(req: HttpRequestItem, folderPrefix = ''): string {
  const title = folderPrefix ? `${folderPrefix} / ${req.name}` : req.name;
  const lines: string[] = [`### ${title}`, `${req.method.toUpperCase()} ${req.url || 'http://127.0.0.1'}`];

  const headerKeys = new Set<string>();
  for (const h of req.headers ?? []) {
    if (h.enabled && h.key.trim()) {
      headerKeys.add(h.key.trim().toLowerCase());
      lines.push(`${h.key.trim()}: ${h.value}`);
    }
  }

  if (req.auth?.type === 'bearer' && req.auth.bearerToken && !headerKeys.has('authorization')) {
    lines.push(`Authorization: Bearer ${req.auth.bearerToken}`);
    headerKeys.add('authorization');
  } else if (req.auth?.type === 'basic' && !headerKeys.has('authorization')) {
    const raw = `${req.auth.basicUsername ?? ''}:${req.auth.basicPassword ?? ''}`;
    lines.push(`Authorization: Basic ${typeof btoa === 'function' ? btoa(raw) : Buffer.from(raw).toString('base64')}`);
    headerKeys.add('authorization');
  } else if (req.auth?.type === 'apikey' && req.auth.apiKeyName && req.auth.apiKeyIn !== 'query') {
    if (!headerKeys.has(req.auth.apiKeyName.toLowerCase())) {
      lines.push(`${req.auth.apiKeyName}: ${req.auth.apiKeyValue ?? ''}`);
    }
  }

  let bodyText = '';
  if (req.body?.mode === 'json' || req.body?.mode === 'raw') {
    if (!headerKeys.has('content-type')) {
      const lang = req.body.mode === 'json' ? 'json' : req.body.rawLanguage ?? 'text';
      const ct =
        lang === 'json'
          ? 'application/json'
          : lang === 'xml'
            ? 'application/xml'
            : lang === 'html'
              ? 'text/html'
              : 'text/plain';
      lines.push(`Content-Type: ${ct}`);
    }
    bodyText = req.body.raw ?? '';
  } else if (req.body?.mode === 'graphql') {
    if (!headerKeys.has('content-type')) {
      lines.push('Content-Type: application/json');
    }
    let varsObj: unknown = {};
    try {
      varsObj = JSON.parse(req.body.graphqlVariables || '{}');
    } catch {
      varsObj = {};
    }
    bodyText = JSON.stringify(
      { query: req.body.graphqlQuery ?? '', variables: varsObj },
      null,
      2
    );
  } else if (req.body?.mode === 'urlencoded') {
    if (!headerKeys.has('content-type')) {
      lines.push('Content-Type: application/x-www-form-urlencoded');
    }
    bodyText = (req.body.urlencoded ?? [])
      .filter((p) => p.enabled && p.key.trim())
      .map((p) => `${encodeURIComponent(p.key.trim())}=${encodeURIComponent(p.value)}`)
      .join('&');
  }

  if (bodyText.trim()) {
    lines.push('', bodyText);
  }

  return lines.join('\n');
}

export function collectionToHttpFile(col: Collection): string {
  const sections: string[] = [`# ${col.name}`];

  const varLines = (col.variables ?? [])
    .filter((v) => v.enabled && v.key.trim() && !v.secret)
    .map((v) => `@${v.key.trim()} = ${v.value}`);
  if (varLines.length > 0) {
    sections.push(varLines.join('\n'));
  }

  for (const r of col.requests ?? []) {
    sections.push(requestToHttpBlock(r));
  }

  const walk = (folder: CollectionFolder, prefix: string) => {
    const nextPrefix = prefix ? `${prefix} / ${folder.name}` : folder.name;
    for (const r of folder.requests ?? []) {
      sections.push(requestToHttpBlock(r, nextPrefix));
    }
    for (const sub of folder.folders ?? []) {
      walk(sub, nextPrefix);
    }
  };

  for (const f of col.folders ?? []) {
    walk(f, '');
  }

  return sections.join('\n\n') + '\n';
}
