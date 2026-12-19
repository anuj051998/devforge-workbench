import type {
  CertInspectResponse,
  JsonQueryResult,
  SavedDiagram,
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
};
