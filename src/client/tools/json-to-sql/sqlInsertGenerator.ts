export type SqlDialect = 'postgres' | 'mysql' | 'mssql' | 'sqlite';
export type SqlColType = 'TEXT' | 'INT' | 'DECIMAL(10,2)' | 'BOOLEAN' | 'TIMESTAMP' | 'JSON';

export interface FieldMapping {
  sourcePath: string;
  columnName: string;
  enabled: boolean;
  sqlType: SqlColType;
  fallbackExpr: string;
  valueMode?: 'json' | 'default' | 'increment';
  incrementStart?: number;
  incrementStep?: number;
}

export function toSnakeCase(s: string): string {
  return s
    .replace(/\./g, '_')
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/[^a-zA-Z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase();
}

function quoteIdent(name: string, dialect: SqlDialect): string {
  const clean = name.replace(/["`[\]]/g, '');
  if (dialect === 'mysql') return `\`${clean}\``;
  if (dialect === 'mssql') return `[${clean}]`;
  return `"${clean}"`;
}

export function inferSqlType(val: unknown): SqlColType {
  if (typeof val === 'boolean') return 'BOOLEAN';
  if (typeof val === 'number') return Number.isInteger(val) ? 'INT' : 'DECIMAL(10,2)';
  if (typeof val === 'object' && val !== null) return 'JSON';
  if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(val)) return 'TIMESTAMP';
  return 'TEXT';
}

export function getByPath(obj: Record<string, unknown>, path: string): unknown {
  const parts = path.split('.');
  let cur: unknown = obj;
  for (const p of parts) {
    if (cur && typeof cur === 'object' && !Array.isArray(cur)) {
      cur = (cur as Record<string, unknown>)[p];
    } else {
      return undefined;
    }
  }
  return cur;
}

export function flattenKeys(obj: Record<string, unknown>, prefix = '', depth = 0): string[] {
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const full = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v) && depth < 1) {
      const nested = flattenKeys(v as Record<string, unknown>, full, depth + 1);
      if (nested.length > 0) keys.push(...nested);
      else keys.push(full);
    } else {
      keys.push(full);
    }
  }
  return keys;
}

function formatFallback(expr: string, sqlType: SqlColType): string {
  const t = expr.trim();
  if (!t || /^null$/i.test(t)) return 'NULL';
  if (/^(true|false|current_timestamp|current_date)$/i.test(t)) return t.toUpperCase();
  if (/^[a-z_][a-z0-9_]*\s*\(.*\)$/i.test(t)) return t; // SQL function call e.g. NOW(), UUID()
  if (/^'.*'$/.test(t)) return t; // already single-quoted
  if (sqlType === 'INT' || sqlType === 'DECIMAL(10,2)' || /^-?\d+(\.\d+)?$/.test(t)) return t;
  return `'${t.replace(/'/g, "''")}'`;
}

function sqlLiteral(val: unknown, mapping: FieldMapping, dialect: SqlDialect): string {
  if (val === undefined || val === null) {
    return formatFallback(mapping.fallbackExpr, mapping.sqlType);
  }
  if (mapping.sqlType === 'BOOLEAN') {
    const b = Boolean(val);
    if (dialect === 'mssql' || dialect === 'sqlite') return b ? '1' : '0';
    return b ? 'TRUE' : 'FALSE';
  }
  if (mapping.sqlType === 'INT' || mapping.sqlType === 'DECIMAL(10,2)') {
    const n = Number(val);
    return Number.isFinite(n) ? String(n) : 'NULL';
  }
  const str = typeof val === 'object' ? JSON.stringify(val) : String(val);
  return `'${str.replace(/'/g, "''")}'`;
}

export function generateInsertSql(options: {
  rows: Array<Record<string, unknown>>;
  tableName: string;
  dialect: SqlDialect;
  mappings: FieldMapping[];
  batchSize: number;
  includeCreateTable: boolean;
}): string {
  const active = options.mappings.filter((m) => m.enabled && m.columnName.trim());
  if (active.length === 0) return '-- Enable at least one mapped column to generate SQL.';
  const tbl = quoteIdent(options.tableName.trim() || 'records', options.dialect);
  const lines: string[] = [];

  if (options.includeCreateTable) {
    const colDefs = active.map((m) => `  ${quoteIdent(m.columnName, options.dialect)} ${m.sqlType}`);
    lines.push(`CREATE TABLE ${tbl} (\n${colDefs.join(',\n')}\n);\n`);
  }

  if (options.rows.length === 0) {
    lines.push('-- No JSON rows to insert.');
    return lines.join('\n');
  }

  const colsSql = active.map((m) => quoteIdent(m.columnName, options.dialect)).join(', ');
  const size = Math.max(1, options.batchSize || 100);

  for (let i = 0; i < options.rows.length; i += size) {
    const chunk = options.rows.slice(i, i + size);
    const valuesSql = chunk.map((row, chunkIdx) => {
      const globalIdx = i + chunkIdx;
      const vals = active.map((m) => {
        if (m.valueMode === 'increment') {
          const start = Number.isFinite(m.incrementStart) ? Number(m.incrementStart) : 1;
          const step = Number.isFinite(m.incrementStep) ? Number(m.incrementStep) : 1;
          return sqlLiteral(start + globalIdx * step, m, options.dialect);
        }
        if (m.valueMode === 'default') {
          return sqlLiteral(null, m, options.dialect);
        }
        return sqlLiteral(getByPath(row, m.sourcePath), m, options.dialect);
      });
      return `  (${vals.join(', ')})`;
    });
    lines.push(`INSERT INTO ${tbl} (${colsSql})\nVALUES\n${valuesSql.join(',\n')};`);
  }

  return lines.join('\n\n');
}

export function makeDummyRows(count: number, mappings: FieldMapping[]): Array<Record<string, unknown>> {
  const firstNames = ['Aarav', 'Maya', 'Liam', 'Sophia', 'Noah', 'Zara', 'Ethan', 'Priya'];
  const roles = ['admin', 'developer', 'viewer', 'editor'];
  const out: Array<Record<string, unknown>> = [];

  for (let i = 1; i <= count; i++) {
    const row: Record<string, unknown> = {};
    const fields =
      mappings.length > 0
        ? mappings
        : [
            { sourcePath: 'id', columnName: 'id', enabled: true, sqlType: 'INT' as SqlColType, fallbackExpr: 'NULL' },
            { sourcePath: 'fullName', columnName: 'full_name', enabled: true, sqlType: 'TEXT' as SqlColType, fallbackExpr: 'NULL' },
            { sourcePath: 'email', columnName: 'email', enabled: true, sqlType: 'TEXT' as SqlColType, fallbackExpr: 'NULL' },
            { sourcePath: 'role', columnName: 'role', enabled: true, sqlType: 'TEXT' as SqlColType, fallbackExpr: 'NULL' },
            { sourcePath: 'isActive', columnName: 'is_active', enabled: true, sqlType: 'BOOLEAN' as SqlColType, fallbackExpr: 'NULL' },
            { sourcePath: 'balance', columnName: 'balance', enabled: true, sqlType: 'DECIMAL(10,2)' as SqlColType, fallbackExpr: 'NULL' },
          ];

    for (const f of fields) {
      const key = f.sourcePath.split('.')[0];
      const lower = f.sourcePath.toLowerCase();
      if (lower.includes('id')) row[key] = i;
      else if (lower.includes('email')) row[key] = `user${i}@example.com`;
      else if (lower.includes('name')) row[key] = `${firstNames[i % firstNames.length]} #${i}`;
      else if (lower.includes('role')) row[key] = roles[i % roles.length];
      else if (f.sqlType === 'BOOLEAN') row[key] = i % 2 === 0;
      else if (f.sqlType === 'INT') row[key] = i * 10;
      else if (f.sqlType === 'DECIMAL(10,2)') row[key] = Number((i * 19.75).toFixed(2));
      else if (f.sqlType === 'TIMESTAMP') row[key] = new Date(Date.now() - i * 3600_000).toISOString();
      else if (f.sqlType === 'JSON') row[key] = { seq: i, tag: 'bulk' };
      else row[key] = `sample_${key}_${i}`;
    }
    out.push(row);
  }
  return out;
}
