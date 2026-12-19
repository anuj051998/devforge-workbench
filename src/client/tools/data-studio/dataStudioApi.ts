import type { DbQueryResult, DbTableInfo } from '../../../shared/dbStudioTypes';

async function dsFetch<T>(url: string, init?: RequestInit): Promise<T> {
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

export const dataStudioApi = {
  listTables: (dbPath?: string) =>
    dsFetch<{ tables: DbTableInfo[] }>(
      `/api/data-studio/tables${dbPath ? `?dbPath=${encodeURIComponent(dbPath)}` : ''}`
    ),

  runQuery: (sql: string, dbPath?: string, limit = 500) =>
    dsFetch<DbQueryResult>('/api/data-studio/query', {
      method: 'POST',
      body: JSON.stringify({ sql, dbPath, limit }),
    }),

  importDataset: (tableName: string, format: 'json' | 'csv', content: string) =>
    dsFetch<{ tableName: string; rowCount: number }>('/api/data-studio/import', {
      method: 'POST',
      body: JSON.stringify({ tableName, format, content }),
    }),
};
