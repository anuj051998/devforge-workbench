export type DbEngine = 'sqlite' | 'mssql';

export interface DbConnectionProfile {
  id: string;
  name: string;
  engine: DbEngine;
  // SQLite
  sqlitePath?: string;
  // SQL Server (either connectionString OR structured fields)
  connectionString?: string;
  host?: string;
  port?: number;
  database?: string;
  user?: string;
  password?: string;
  encrypt?: boolean;
  trustServerCertificate?: boolean;
  updatedAt: string;
}

export interface DbTableColumn {
  name: string;
  type: string;
  notnull: boolean;
  pk: boolean;
  maxLength?: number | null;
}

export interface DbTableInfo {
  schema?: string;
  name: string;
  rowCount: number;
  columns: DbTableColumn[];
  indexes?: Array<{ name: string; unique: boolean; columns: string }>;
}

export interface DbObjectInfo {
  schema: string;
  name: string;
  kind: 'view' | 'procedure' | 'function';
}

export interface DbSchemaTree {
  databases: string[];
  currentDatabase?: string;
  tables: DbTableInfo[];
  views: DbObjectInfo[];
  procedures: DbObjectInfo[];
  functions: DbObjectInfo[];
}

export interface DbQueryResultSet {
  columns: string[];
  rows: Array<Record<string, unknown>>;
}

export interface DbQueryResult {
  columns: string[];
  rows: Array<Record<string, unknown>>;
  resultSets?: DbQueryResultSet[];
  rowCount: number;
  changes?: number;
  messages?: string[];
  durationMs: number;
  error?: string;
}

export interface SavedSqlQuery {
  id: string;
  name: string;
  sql: string;
  connectionId?: string;
  updatedAt: string;
}

export interface JsonQueryResult {
  columns: string[];
  rows: Array<Record<string, unknown>>;
  rawResult?: unknown;
  rowCount: number;
  durationMs: number;
  error?: string;
}
