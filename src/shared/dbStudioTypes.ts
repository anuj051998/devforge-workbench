export interface DbTableColumn {
  name: string;
  type: string;
  notnull: boolean;
  pk: boolean;
}

export interface DbTableInfo {
  name: string;
  rowCount: number;
  columns: DbTableColumn[];
}

export interface DbQueryResult {
  columns: string[];
  rows: Array<Record<string, unknown>>;
  rowCount: number;
  changes?: number;
  durationMs: number;
  error?: string;
}
