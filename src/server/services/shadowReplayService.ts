import type {
  ShadowFieldDiff,
  ShadowReplayPayload,
  ShadowReplayRequestItem,
  ShadowReplayResponse,
  ShadowReplayResultItem,
  ShadowTargetOutcome,
} from '../../shared/workbenchTypes.js';

function resolveTargetUrl(baseUrl: string, urlOrPath: string): { fullUrl: string; displayPath: string } {
  const cleanBase = baseUrl.trim().replace(/\/+$/, '');
  const trimmed = urlOrPath.trim();
  let pathAndQuery = trimmed;

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const u = new URL(trimmed);
      pathAndQuery = `${u.pathname}${u.search}`;
    } catch {
      pathAndQuery = trimmed;
    }
  } else if (!pathAndQuery.startsWith('/')) {
    pathAndQuery = `/${pathAndQuery}`;
  }

  return {
    fullUrl: `${cleanBase}${pathAndQuery}`,
    displayPath: pathAndQuery || '/',
  };
}

function tryParseJson(text: string): unknown | undefined {
  if (!text.trim()) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function jsonType(val: unknown): string {
  if (val === null) return 'null';
  if (Array.isArray(val)) return 'array';
  return typeof val;
}

export function diffJsonValues(
  left: unknown,
  right: unknown,
  ignoreFields: Set<string>,
  path = '$',
  out: ShadowFieldDiff[] = []
): ShadowFieldDiff[] {
  const leafKey = path.split('.').pop()?.replace(/\[\d+\]/g, '') ?? '';
  if (leafKey && ignoreFields.has(leafKey)) return out;

  const lt = jsonType(left);
  const rt = jsonType(right);
  if (lt !== rt) {
    out.push({ path, kind: 'type_mismatch', leftVal: left, rightVal: right });
    return out;
  }

  if (lt === 'array') {
    const la = left as unknown[];
    const ra = right as unknown[];
    const maxLen = Math.max(la.length, ra.length);
    for (let i = 0; i < maxLen; i++) {
      const itemPath = `${path}[${i}]`;
      if (i >= ra.length) {
        out.push({ path: itemPath, kind: 'missing_in_shadow', leftVal: la[i] });
      } else if (i >= la.length) {
        out.push({ path: itemPath, kind: 'extra_in_shadow', rightVal: ra[i] });
      } else {
        diffJsonValues(la[i], ra[i], ignoreFields, itemPath, out);
      }
    }
    return out;
  }

  if (lt === 'object') {
    const lo = left as Record<string, unknown>;
    const ro = right as Record<string, unknown>;
    const keys = new Set([...Object.keys(lo), ...Object.keys(ro)]);
    for (const k of keys) {
      if (ignoreFields.has(k)) continue;
      const nextPath = `${path}.${k}`;
      if (!(k in ro)) {
        out.push({ path: nextPath, kind: 'missing_in_shadow', leftVal: lo[k] });
      } else if (!(k in lo)) {
        out.push({ path: nextPath, kind: 'extra_in_shadow', rightVal: ro[k] });
      } else {
        diffJsonValues(lo[k], ro[k], ignoreFields, nextPath, out);
      }
    }
    return out;
  }

  if (left !== right) {
    out.push({ path, kind: 'value_mismatch', leftVal: left, rightVal: right });
  }
  return out;
}

async function hitTarget(
  url: string,
  req: ShadowReplayRequestItem,
  extraHeaders?: Record<string, string>
): Promise<ShadowTargetOutcome> {
  const start = performance.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const headers: Record<string, string> = {
      ...(req.headers ?? {}),
      ...(extraHeaders ?? {}),
    };
    const hasBody = req.method !== 'GET' && req.method !== 'HEAD' && Boolean(req.body);
    if (hasBody && !Object.keys(headers).some((k) => k.toLowerCase() === 'content-type')) {
      headers['Content-Type'] = 'application/json';
    }
    const resp = await fetch(url, {
      method: req.method,
      headers,
      body: hasBody ? req.body : undefined,
      signal: controller.signal,
    });
    const bodyText = await resp.text();
    const durationMs = Math.round(performance.now() - start);
    return {
      status: resp.status,
      durationMs,
      bodyText: bodyText.slice(0, 50000),
      parsedJson: tryParseJson(bodyText),
    };
  } catch (err) {
    return {
      status: 0,
      durationMs: Math.round(performance.now() - start),
      bodyText: '',
      error: err instanceof Error ? err.message : 'Request failed',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function runShadowReplay(
  payload: ShadowReplayPayload
): Promise<ShadowReplayResponse> {
  const ignoreSet = new Set(
    (payload.ignoreFields ?? []).map((s) => s.trim()).filter(Boolean)
  );
  const results: ShadowReplayResultItem[] = [];

  for (const req of payload.requests) {
    const targetA = resolveTargetUrl(payload.baseUrlA, req.urlOrPath);
    const targetB = resolveTargetUrl(payload.baseUrlB, req.urlOrPath);

    const [left, right] = await Promise.all([
      hitTarget(targetA.fullUrl, req, payload.headersA),
      hitTarget(targetB.fullUrl, req, payload.headersB),
    ]);

    const statusMatch = left.status === right.status;
    const latencyDeltaMs = right.durationMs - left.durationMs;

    let diffs: ShadowFieldDiff[] = [];
    if (left.parsedJson !== undefined && right.parsedJson !== undefined) {
      diffs = diffJsonValues(left.parsedJson, right.parsedJson, ignoreSet);
    } else if (!left.error && !right.error && left.bodyText !== right.bodyText) {
      diffs = [
        {
          path: '$',
          kind: 'value_mismatch',
          leftVal: left.bodyText.slice(0, 500),
          rightVal: right.bodyText.slice(0, 500),
        },
      ];
    }

    let verdict: ShadowReplayResultItem['verdict'] = 'match';
    if (left.error || right.error) {
      verdict = 'error';
    } else if (
      !statusMatch ||
      diffs.some((d) => d.kind === 'missing_in_shadow' || d.kind === 'type_mismatch')
    ) {
      verdict = 'breaking';
    } else if (diffs.length > 0) {
      verdict = 'drift';
    }

    results.push({
      id: req.id,
      name: req.name,
      method: req.method,
      path: targetA.displayPath,
      verdict,
      statusMatch,
      latencyDeltaMs,
      left,
      right,
      diffs,
    });
  }

  const total = results.length;
  const matches = results.filter((r) => r.verdict === 'match').length;
  const drifts = results.filter((r) => r.verdict === 'drift').length;
  const breaking = results.filter((r) => r.verdict === 'breaking').length;
  const errors = results.filter((r) => r.verdict === 'error').length;
  const avgLatencyDeltaMs = total
    ? Math.round(results.reduce((acc, r) => acc + r.latencyDeltaMs, 0) / total)
    : 0;

  return {
    summary: { total, matches, drifts, breaking, errors, avgLatencyDeltaMs },
    results,
  };
}
