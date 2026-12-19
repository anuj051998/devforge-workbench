import { randomUUID } from 'node:crypto';
import type {
  ApiFlow,
  Collection,
  CollectionFolder,
  FlowExtraction,
  FlowStep,
  HttpRequestItem,
} from '../shared/types.js';

function flattenCollectionRequests(col: Collection): HttpRequestItem[] {
  const out: HttpRequestItem[] = [...col.requests];
  const walk = (f: CollectionFolder) => {
    out.push(...f.requests);
    for (const sub of f.folders) walk(sub);
  };
  for (const f of col.folders) walk(f);
  return out;
}

function collectLeafJsonValues(
  obj: unknown,
  prefix = ''
): Array<{ path: string; key: string; value: string }> {
  const out: Array<{ path: string; key: string; value: string }> = [];
  if (obj === null || obj === undefined) return out;
  if (typeof obj === 'string' || typeof obj === 'number') {
    const s = String(obj);
    if (s.length >= 3 && s.length <= 256) {
      const key = prefix.split('.').pop()?.replace(/\[\d+\]/g, '') ?? 'val';
      out.push({ path: prefix, key, value: s });
    }
    return out;
  }
  if (Array.isArray(obj)) {
    obj.slice(0, 5).forEach((item, idx) => {
      out.push(...collectLeafJsonValues(item, `${prefix}[${idx}]`));
    });
    return out;
  }
  if (typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      const next = prefix ? `${prefix}.${k}` : k;
      out.push(...collectLeafJsonValues(v, next));
    }
  }
  return out;
}

function sanitizeVarName(raw: string): string {
  const clean = raw.replace(/[^a-zA-Z0-9_]/g, '_').replace(/^_+/, '');
  return clean || 'extractedVar';
}

export function autoWireFlowFromCollection(
  col: Collection,
  flowName?: string
): ApiFlow {
  const requests = flattenCollectionRequests(col);
  const steps: FlowStep[] = requests.map((r, idx) => ({
    id: randomUUID(),
    kind: 'request',
    name: `${idx + 1}. ${r.name}`,
    request: structuredClone(r),
    extractions: [],
    stopOnError: true,
  }));

  // Map produced leaf values from each step's saved example (or fallback body)
  const producedPerStep: Array<Array<{ path: string; key: string; value: string }>> = steps.map(
    (s) => {
      const exBody = s.request.examples?.[0]?.body;
      if (!exBody) return [];
      try {
        return collectLeafJsonValues(JSON.parse(exBody));
      } catch {
        return [];
      }
    }
  );

  const usedVarNames = new Set<string>();

  for (let i = 0; i < steps.length; i++) {
    const candidates = producedPerStep[i];
    if (candidates.length === 0) continue;

    for (const cand of candidates) {
      // Check if cand.value appears in any subsequent step j > i
      let matchedLater = false;
      let varName = sanitizeVarName(cand.key);
      if (usedVarNames.has(varName)) {
        varName = `${varName}_${i + 1}`;
      }

      for (let j = i + 1; j < steps.length; j++) {
        const target = steps[j].request;
        let hit = false;

        if (target.url.includes(cand.value)) {
          target.url = target.url.split(cand.value).join(`{{${varName}}}`);
          hit = true;
        }
        for (const h of target.headers) {
          if (h.value.includes(cand.value)) {
            h.value = h.value.split(cand.value).join(`{{${varName}}}`);
            hit = true;
          }
        }
        if (target.auth.bearerToken && target.auth.bearerToken.includes(cand.value)) {
          target.auth.bearerToken = target.auth.bearerToken
            .split(cand.value)
            .join(`{{${varName}}}`);
          hit = true;
        }
        if (target.body.raw && target.body.raw.includes(cand.value)) {
          target.body.raw = target.body.raw.split(cand.value).join(`{{${varName}}}`);
          hit = true;
        }
        if (hit) matchedLater = true;
      }

      if (matchedLater) {
        usedVarNames.add(varName);
        const ex: FlowExtraction = {
          id: randomUUID(),
          varName,
          source: 'body',
          path: cand.path,
        };
        steps[i].extractions.push(ex);
      }
    }
  }

  return {
    id: randomUUID(),
    name: flowName?.trim() || `${col.name} (Auto-Wired Flow)`,
    description: `Auto-wired ${steps.length} steps and ${usedVarNames.size} variable link(s) from ${col.name}.`,
    steps,
  };
}
