import type {
  DbConnectionProfile,
  DbQueryResult,
  DbSchemaTree,
  JsonQueryResult,
  SavedSqlQuery,
} from '../../../shared/dbStudioTypes';

async function dsFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    let msg = body || `HTTP ${res.status}`;
    try {
      const parsed = JSON.parse(body) as { error?: string };
      if (parsed?.error) msg = parsed.error;
    } catch {
      // keep raw text
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export const dataStudioApi = {
  listConnections: (folderPath: string) =>
    dsFetch<{ connections: DbConnectionProfile[] }>(
      `/api/data-studio/connections?folderPath=${encodeURIComponent(folderPath)}`
    ),

  saveConnection: (
    folderPath: string,
    connection: Omit<DbConnectionProfile, 'id' | 'updatedAt'> & { id?: string }
  ) =>
    dsFetch<{ connection: DbConnectionProfile }>('/api/data-studio/connections', {
      method: 'POST',
      body: JSON.stringify({ folderPath, connection }),
    }),

  deleteConnection: (folderPath: string, id: string) =>
    dsFetch<{ ok: boolean }>(
      `/api/data-studio/connections/${encodeURIComponent(id)}?folderPath=${encodeURIComponent(folderPath)}`,
      { method: 'DELETE' }
    ),

  testConnection: (connection: DbConnectionProfile) =>
    dsFetch<{ ok: boolean; version?: string; durationMs: number; error?: string }>(
      '/api/data-studio/connections/test',
      { method: 'POST', body: JSON.stringify({ connection }) }
    ),

  getSchemaTree: (connection?: DbConnectionProfile, database?: string) =>
    dsFetch<DbSchemaTree>('/api/data-studio/schema', {
      method: 'POST',
      body: JSON.stringify({ connection, database }),
    }),

  getObjectDdl: (
    connection: DbConnectionProfile | undefined,
    schema: string,
    name: string,
    kind: 'table' | 'view' | 'procedure' | 'function',
    database?: string
  ) =>
    dsFetch<{ ddl: string }>('/api/data-studio/ddl', {
      method: 'POST',
      body: JSON.stringify({ connection, database, schema, name, kind }),
    }),

  runQuery: (
    sql: string,
    connection?: DbConnectionProfile,
    database?: string,
    limit = 500
  ) =>
    dsFetch<DbQueryResult>('/api/data-studio/query', {
      method: 'POST',
      body: JSON.stringify({ sql, connection, database, limit }),
    }),

  listSavedQueries: (folderPath: string) =>
    dsFetch<{ queries: SavedSqlQuery[] }>(
      `/api/data-studio/queries?folderPath=${encodeURIComponent(folderPath)}`
    ),

  saveSqlQuery: (
    folderPath: string,
    query: Omit<SavedSqlQuery, 'id' | 'updatedAt'> & { id?: string }
  ) =>
    dsFetch<{ query: SavedSqlQuery }>('/api/data-studio/queries', {
      method: 'POST',
      body: JSON.stringify({ folderPath, query }),
    }),

  deleteSavedQuery: (folderPath: string, id: string) =>
    dsFetch<{ ok: boolean }>(
      `/api/data-studio/queries/${encodeURIComponent(id)}?folderPath=${encodeURIComponent(folderPath)}`,
      { method: 'DELETE' }
    ),

  importDataset: (tableName: string, format: 'json' | 'csv', content: string) =>
    dsFetch<{ tableName: string; rowCount: number }>('/api/data-studio/import', {
      method: 'POST',
      body: JSON.stringify({ tableName, format, content }),
    }),

  queryJson: (jsonText: string, mode: 'sql' | 'jsonpath', queryExpr: string) =>
    dsFetch<JsonQueryResult>('/api/data-studio/json-query', {
      method: 'POST',
      body: JSON.stringify({ jsonText, mode, queryExpr }),
    }),
};
