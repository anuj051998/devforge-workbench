import type { ApiFlow, HistoryEntry, HttpMethod } from '../../../shared/types';
import type {
  CertInspectResponse,
  JsonQueryResult,
  SavedDiagram,
  SequenceGeneratePayload,
  SequenceGenerateResponse,
  SequenceTrafficItem,
  ShadowReplayPayload,
  ShadowReplayResponse,
} from '../../../shared/workbenchTypes';

async function wbFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(body || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export const workbenchApi = {
  listDiagrams: (folderPath: string) =>
    wbFetch<{ diagrams: SavedDiagram[] }>(
      `/api/workbench/diagrams?folderPath=${encodeURIComponent(folderPath)}`
    ),

  saveDiagram: (
    folderPath: string,
    diagram: Omit<SavedDiagram, 'id' | 'updatedAt'> & { id?: string }
  ) =>
    wbFetch<{ diagram: SavedDiagram }>('/api/workbench/diagrams', {
      method: 'POST',
      body: JSON.stringify({ folderPath, diagram }),
    }),

  deleteDiagram: (folderPath: string, id: string) =>
    wbFetch<{ ok: boolean }>(
      `/api/workbench/diagrams/${encodeURIComponent(id)}?folderPath=${encodeURIComponent(folderPath)}`,
      { method: 'DELETE' }
    ),

  inspectCert: (pem: string) =>
    wbFetch<CertInspectResponse>('/api/workbench/cert/inspect', {
      method: 'POST',
      body: JSON.stringify({ pem }),
    }),

  queryJson: (jsonText: string, mode: 'sql' | 'jsonpath', queryExpr: string) =>
    wbFetch<JsonQueryResult>('/api/workbench/json-query', {
      method: 'POST',
      body: JSON.stringify({ jsonText, mode, queryExpr }),
    }),

  runShadowReplay: (payload: ShadowReplayPayload) =>
    wbFetch<ShadowReplayResponse>('/api/workbench/shadow-replay', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  generateSequence: (payload: SequenceGeneratePayload) =>
    wbFetch<SequenceGenerateResponse>('/api/workbench/sequence/generate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  sequenceToFlow: (payload: {
    items: SequenceTrafficItem[];
    flowName?: string;
    folderPath?: string;
    saveToProject?: boolean;
  }) =>
    wbFetch<{ flow: ApiFlow }>('/api/workbench/sequence/to-flow', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getProxyStatus: () =>
    wbFetch<{
      running: boolean;
      port: number;
      entries: Array<{
        id: string;
        timestamp: string;
        method: HttpMethod;
        url: string;
        status: number;
        durationMs: number;
        requestHeaders: Record<string, string>;
        requestBody: string;
        responseBody: string;
      }>;
    }>('/api/proxy/status'),

  startProxy: (port = 8888) =>
    wbFetch<{ running: boolean; port: number }>('/api/proxy/start', {
      method: 'POST',
      body: JSON.stringify({ port }),
    }),

  stopProxy: () =>
    wbFetch<{ running: boolean; port: number }>('/api/proxy/stop', {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  clearProxy: () =>
    wbFetch<{ ok: boolean }>('/api/proxy/clear', {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  getHistory: (folderPath: string) =>
    wbFetch<{ history: HistoryEntry[] }>(
      `/api/history?folderPath=${encodeURIComponent(folderPath)}`
    ),
};
