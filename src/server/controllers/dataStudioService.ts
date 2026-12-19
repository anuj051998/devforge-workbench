import { DatabaseSync } from 'node:sqlite';
import type { DbQueryResult, DbTableColumn, DbTableInfo } from '../../shared/dbStudioTypes.js';

const memoryDb = new DatabaseSync(':memory:');

// Seed a sample table in memory so Data Studio is immediately testable
memoryDb.exec(`
  CREATE TABLE IF NOT EXISTS sample_orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_email TEXT NOT NULL,
    plan TEXT NOT NULL,
    amount REAL NOT NULL,
    status TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
`);
const countRow = memoryDb.prepare('SELECT COUNT(*) as c FROM sample_orders').get() as { c: number };
if (countRow.c === 0) {
  const ins = memoryDb.prepare(
    'INSERT INTO sample_orders (customer_email, plan, amount, status, created_at) VALUES (?, ?, ?, ?, ?)'
  );
  ins.run('alice@example.com', 'pro', 49.0, 'paid', '2026-12-01T10:00:00Z');
  ins.run('bob@corp.internal', 'enterprise', 299.0, 'paid', '2026-12-05T14:22:00Z');
  ins.run('carol@vendor.io', 'starter', 15.0, 'pending', '2026-12-10T09:15:00Z');
}

function getDb(dbPath?: string): { db: DatabaseSync; closeAfter: boolean } {
  const trimmed = dbPath?.trim();
  if (!trimmed || trimmed === ':memory:') {
    return { db: memoryDb, closeAfter: false };
  }
  return { db: new DatabaseSync(trimmed), closeAfter: true };
}

export function listTables(dbPath?: string): DbTableInfo[] {
  const { db, closeAfter } = getDb(dbPath);
  try {
    const tables = db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
      )
      .all() as Array<{ name: string }>;

    return tables.map((t) => {
      const safeName = t.name.replace(/"/g, '""');
      const cols = db.prepare(`PRAGMA table_info("${safeName}")`).all() as Array<{
        name: string;
        type: string;
        notnull: number;
        pk: number;
      }>;
      const cnt = db
        .prepare(`SELECT COUNT(*) as c FROM "${safeName}"`)
        .get() as { c: number };
      const columns: DbTableColumn[] = cols.map((c) => ({
        name: c.name,
        type: c.type || 'TEXT',
        notnull: Boolean(c.notnull),
        pk: Boolean(c.pk),
      }));
      return { name: t.name, rowCount: cnt.c, columns };
    });
  } finally {
    if (closeAfter) db.close();
  }
}

export function executeSqlQuery(
  sql: string,
  dbPath?: string,
  limit = 500
): DbQueryResult {
  const start = performance.now();
  const trimmed = sql.trim();
  if (!trimmed) {
    return {
      columns: [],
      rows: [],
      rowCount: 0,
      durationMs: 0,
      error: 'SQL query is empty.',
    };
  }
  const { db, closeAfter } = getDb(dbPath);
  try {
    const stmt = db.prepare(trimmed);
    const isSelect = /^\s*(SELECT|PRAGMA|WITH|EXPLAIN)\b/i.test(trimmed);
    if (isSelect) {
      const allRows = stmt.all() as Array<Record<string, unknown>>;
      const rows = allRows.slice(0, limit);
      const columns =
        rows.length > 0
          ? Object.keys(rows[0])
          : stmt.columns().map((c) => c.name);
      return {
        columns,
        rows,
        rowCount: allRows.length,
        durationMs: Math.round((performance.now() - start) * 100) / 100,
      };
    }
    const info = stmt.run();
    return {
      columns: ['changes', 'lastInsertRowid'],
      rows: [
        {
          changes: Number(info.changes),
          lastInsertRowid: Number(info.lastInsertRowid),
        },
      ],
      rowCount: 1,
      changes: Number(info.changes),
      durationMs: Math.round((performance.now() - start) * 100) / 100,
    };
  } catch (err) {
    return {
      columns: [],
      rows: [],
      rowCount: 0,
      durationMs: Math.round((performance.now() - start) * 100) / 100,
      error: err instanceof Error ? err.message : 'SQL execution failed',
    };
  } finally {
    if (closeAfter) db.close();
  }
}

export function importDatasetToMemoryTable(
  tableName: string,
  format: 'json' | 'csv',
  content: string
): { tableName: string; rowCount: number } {
  const safeTable =
    tableName.replace(/[^a-zA-Z0-9_]/g, '_').replace(/^(\d)/, '_$1') ||
    'imported_data';
  let records: Array<Record<string, unknown>> = [];

  if (format === 'json') {
    const parsed = JSON.parse(content);
    records = Array.isArray(parsed) ? parsed : [parsed];
  } else {
    const lines = content
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) {
      throw new Error('CSV must include a header row and at least one data row.');
    }
    const headers = lines[0].split(',').map((h) => h.trim().replace(/^"|"$/g, ''));
    for (let i = 1; i < lines.length; i++) {
      const vals = lines[i].split(',').map((v) => v.trim().replace(/^"|"$/g, ''));
      const row: Record<string, unknown> = {};
      headers.forEach((h, idx) => {
        row[h || `col_${idx}`] = vals[idx] ?? '';
      });
      records.push(row);
    }
  }

  if (records.length === 0) {
    throw new Error('No rows found to import.');
  }

  const colSet = new Set<string>();
  for (const r of records) {
    if (r && typeof r === 'object') {
      Object.keys(r).forEach((k) => colSet.add(k));
    }
  }
  const cols = [...colSet];
  const colDefs = cols.map((c) => `"${c.replace(/"/g, '""')}" TEXT`).join(', ');
  const quotedTable = `"${safeTable}"`;

  memoryDb.exec(`DROP TABLE IF EXISTS ${quotedTable}; CREATE TABLE ${quotedTable} (${colDefs});`);
  const placeholders = cols.map(() => '?').join(', ');
  const quotedCols = cols.map((c) => `"${c.replace(/"/g, '""')}"`).join(', ');
  const insert = memoryDb.prepare(
    `INSERT INTO ${quotedTable} (${quotedCols}) VALUES (${placeholders})`
  );

  for (const r of records) {
    const values = cols.map((c) => {
      const v = r[c];
      if (v === null || v === undefined) return null;
      return typeof v === 'object' ? JSON.stringify(v) : String(v);
    });
    insert.run(...values);
  }

  return { tableName: safeTable, rowCount: records.length };
}
