import { randomUUID } from 'node:crypto';
import type { ApiFlow, Collection, HttpRequestItem } from '../../shared/types.js';
import type {
  SequenceGeneratePayload,
  SequenceGenerateResponse,
  SequenceTrafficItem,
} from '../../shared/workbenchTypes.js';
import { autoWireFlowFromCollection } from '../flowAutoWirer.js';

function extractParticipantLabel(rawUrl: string, groupBy: 'host' | 'prefix'): string {
  try {
    const u = new URL(rawUrl);
    if (groupBy === 'prefix') {
      const segs = u.pathname
        .split('/')
        .map((s) => s.trim())
        .filter(Boolean)
        .filter((s) => !/^(api|v\d+)$/i.test(s));
      if (segs[0]) return `${segs[0]}-svc`;
    }
    return u.host || 'upstream';
  } catch {
    const seg = rawUrl.split('/').filter(Boolean)[0];
    return seg || 'upstream';
  }
}

function shortPath(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    const full = `${u.pathname}${u.search}`;
    return full.length > 52 ? `${full.slice(0, 49)}...` : full || '/';
  } catch {
    return rawUrl.length > 52 ? `${rawUrl.slice(0, 49)}...` : rawUrl || '/';
  }
}

function escapeMermaidText(text: string): string {
  return text.replace(/[\r\n;]+/g, ' ').replace(/#/g, '');
}

export function generateSequenceDiagram(
  payload: SequenceGeneratePayload
): SequenceGenerateResponse {
  const groupBy = payload.groupBy ?? 'host';
  const clientLabel = payload.clientLabel?.trim() || 'Client App';
  const items = payload.items ?? [];

  const participantMap = new Map<string, string>();
  participantMap.set(clientLabel, 'C');
  let pIdx = 1;

  for (const item of items) {
    const label = extractParticipantLabel(item.url, groupBy);
    if (!participantMap.has(label)) {
      participantMap.set(label, `S${pIdx++}`);
    }
  }

  const lines: string[] = ['sequenceDiagram', '  autonumber'];
  if (payload.title?.trim()) {
    lines.push(`  %% ${escapeMermaidText(payload.title.trim())}`);
  }
  for (const [label, id] of participantMap.entries()) {
    lines.push(`  participant ${id} as ${escapeMermaidText(label)}`);
  }

  let errorCount = 0;
  for (const item of items) {
    const targetLabel = extractParticipantLabel(item.url, groupBy);
    const targetId = participantMap.get(targetLabel) ?? 'S1';
    const pathText = escapeMermaidText(`${item.method} ${shortPath(item.url)}`);
    lines.push(`  C->>${targetId}: ${pathText}`);

    const isErr = item.status >= 400 || item.status === 0;
    if (isErr) {
      errorCount++;
      lines.push(
        `  ${targetId}--xC: ${item.status || 'ERR'} (${item.durationMs}ms)`
      );
      lines.push(
        `  Note over C,${targetId}: Error ${item.status || 'Network'} on ${escapeMermaidText(shortPath(item.url))}`
      );
    } else {
      lines.push(`  ${targetId}-->>C: ${item.status} (${item.durationMs}ms)`);
    }
  }

  return {
    mermaidCode: lines.join('\n'),
    participants: Array.from(participantMap.keys()),
    callCount: items.length,
    errorCount,
  };
}

export function buildAutoWiredFlowFromTraffic(
  items: SequenceTrafficItem[],
  flowName = 'Captured Sequence Flow'
): ApiFlow {
  const requests: HttpRequestItem[] = items.map((item, idx) => {
    const headers = Object.entries(item.requestHeaders ?? {})
      .filter(([k]) => !['host', 'content-length', 'connection'].includes(k.toLowerCase()))
      .map(([key, value]) => ({
        id: randomUUID(),
        key,
        value,
        enabled: true,
      }));

    return {
      id: randomUUID(),
      kind: 'http' as const,
      name: `${item.method} ${shortPath(item.url)} #${idx + 1}`,
      method: item.method,
      url: item.url,
      params: [],
      pathParams: [],
      headers,
      auth: { type: 'none' },
      body: item.requestBody
        ? { mode: 'json', raw: item.requestBody }
        : { mode: 'none' },
      examples: item.responseBody
        ? [
            {
              id: randomUUID(),
              name: `Captured ${item.status}`,
              status: item.status,
              statusText: String(item.status),
              headers: {},
              body: item.responseBody,
              createdAt: new Date().toISOString(),
            },
          ]
        : [],
    };
  });

  const tempCollection: Collection = {
    id: randomUUID(),
    name: flowName,
    folders: [],
    requests,
    variables: [],
  };

  return autoWireFlowFromCollection(tempCollection, flowName);
}
