import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import sql from 'mssql';
import type {
  DbConnectionProfile,
  DbObjectInfo,
  DbQueryResult,
  DbSchemaTree,
  DbTableColumn,
  DbTableInfo,
  JsonQueryResult,
  SavedSqlQuery,
} from '../../shared/dbStudioTypes.js';

const memoryDb = new DatabaseSync(':memory:');

// Seed sample table in memory so Data Studio is immediately usable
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
const countRow = memoryDb
  .prepare('SELECT COUNT(*) as c FROM sample_orders')
  .get() as { c: number };
if (countRow.c === 0) {
  const ins = memoryDb.prepare(
    'INSERT INTO sample_orders (customer_email, plan, amount, status, created_at) VALUES (?, ?, ?, ?, ?)'
  );
  ins.run('alice@example.com', 'pro', 49.0, 'paid', '2026-12-01T10:00:00Z');
  ins.run('bob@corp.internal', 'enterprise', 299.0, 'paid', '2026-12-05T14:22:00Z');
  ins.run('carol@vendor.io', 'starter', 15.0, 'pending', '2026-12-10T09:15:00Z');
}

function studioDir(folderPath: string): string {
  return path.join(folderPath, '.localpost-data-studio');
}

// ---------------------------------------------------------------------------
// Saved Connections & Saved Queries
// ---------------------------------------------------------------------------

export async function listConnections(
  folderPath: string
): Promise<DbConnectionProfile[]> {
  try {
    const raw = await fs.readFile(
      path.join(studioDir(folderPath), 'connections.json'),
      'utf8'
    );
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as DbConnectionProfile[]) : [];
  } catch {
    return [];
  }
}

export async function saveConnection(
  folderPath: string,
  input: Omit<DbConnectionProfile, 'id' | 'updatedAt'> & { id?: string }
): Promise<DbConnectionProfile> {
  const dir = studioDir(folderPath);
  await fs.mkdir(dir, { recursive: true });
  const existing = await listConnections(folderPath);
  const saved: DbConnectionProfile = {
    ...input,
    id: input.id || randomUUID(),
    name: input.name.trim() || 'Untitled Connection',
    updatedAt: new Date().toISOString(),
  };
  const next = existing.some((c) => c.id === saved.id)
    ? existing.map((c) => (c.id === saved.id ? saved : c))
    : [saved, ...existing];
  await fs.writeFile(
    path.join(dir, 'connections.json'),
    JSON.stringify(next, null, 2),
    'utf8'
  );
  return saved;
}

export async function deleteConnection(
  folderPath: string,
  id: string
): Promise<void> {
  const existing = await listConnections(folderPath);
  const next = existing.filter((c) => c.id !== id);
  await fs.mkdir(studioDir(folderPath), { recursive: true });
  await fs.writeFile(
    path.join(studioDir(folderPath), 'connections.json'),
    JSON.stringify(next, null, 2),
    'utf8'
  );
}

export async function listSavedQueries(
  folderPath: string
): Promise<SavedSqlQuery[]> {
  try {
    const raw = await fs.readFile(
      path.join(studioDir(folderPath), 'queries.json'),
      'utf8'
    );
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedSqlQuery[]) : [];
  } catch {
    return [];
  }
}

export async function saveSqlQuery(
  folderPath: string,
  input: Omit<SavedSqlQuery, 'id' | 'updatedAt'> & { id?: string }
): Promise<SavedSqlQuery> {
  const dir = studioDir(folderPath);
  await fs.mkdir(dir, { recursive: true });
  const existing = await listSavedQueries(folderPath);
  const saved: SavedSqlQuery = {
    ...input,
    id: input.id || randomUUID(),
    name: input.name.trim() || 'Untitled Query',
    updatedAt: new Date().toISOString(),
  };
  const next = existing.some((q) => q.id === saved.id)
    ? existing.map((q) => (q.id === saved.id ? saved : q))
    : [saved, ...existing];
  await fs.writeFile(
    path.join(dir, 'queries.json'),
    JSON.stringify(next, null, 2),
    'utf8'
  );
  return saved;
}

export async function deleteSavedQuery(
  folderPath: string,
  id: string
): Promise<void> {
  const existing = await listSavedQueries(folderPath);
  const next = existing.filter((q) => q.id !== id);
  await fs.mkdir(studioDir(folderPath), { recursive: true });
  await fs.writeFile(
    path.join(studioDir(folderPath), 'queries.json'),
    JSON.stringify(next, null, 2),
    'utf8'
  );
}

// ---------------------------------------------------------------------------
// SQLite & MSSQL Pool Helpers
// ---------------------------------------------------------------------------

function getSqliteDb(dbPath?: string): { db: DatabaseSync; closeAfter: boolean } {
  const trimmed = dbPath?.trim();
  if (!trimmed || trimmed === ':memory:') {
    return { db: memoryDb, closeAfter: false };
  }
  return { db: new DatabaseSync(trimmed), closeAfter: true };
}

export function parseMssqlConnectionString(
  connStr: string,
  databaseOverride?: string
): { config: sql.config; integratedSecurity: boolean } {
  const parts = connStr
    .split(';')
    .map((p) => p.trim())
    .filter(Boolean);

  const kv = new Map<string, string>();
  for (const part of parts) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const rawKey = part.slice(0, eqIdx).trim().toLowerCase().replace(/\s+/g, '');
    let val = part.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    kv.set(rawKey, val);
  }

  let rawServer =
    kv.get('datasource') || kv.get('server') || kv.get('addr') || 'localhost';
  let port: number | undefined;
  let instanceName: string | undefined;

  if (rawServer.includes(',')) {
    const [host, portStr] = rawServer.split(',');
    rawServer = host.trim();
    const parsedPort = Number(portStr?.trim());
    if (Number.isFinite(parsedPort) && parsedPort > 0) port = parsedPort;
  } else if (rawServer.includes('\\')) {
    const [host, inst] = rawServer.split('\\');
    rawServer = host.trim();
    instanceName = inst?.trim() || undefined;
  }

  const database =
    databaseOverride ||
    kv.get('initialcatalog') ||
    kv.get('database') ||
    'master';
  const user = kv.get('userid') || kv.get('uid') || undefined;
  const password = kv.get('password') || kv.get('pwd') || undefined;
  const integrated = kv.get('integratedsecurity') || kv.get('trusted_connection') || '';
  const integratedSecurity = /^(true|sspi|yes|1)$/i.test(integrated);

  const encryptRaw = kv.get('encrypt');
  const trustRaw = kv.get('trustservercertificate');
  const cmdTimeoutRaw = kv.get('commandtimeout') || kv.get('connecttimeout');
  const requestTimeout = cmdTimeoutRaw !== undefined ? Number(cmdTimeoutRaw) * 1000 : 30000;

  const config: sql.config = {
    server: rawServer,
    ...(port ? { port } : instanceName ? {} : { port: 1433 }),
    database,
    ...(user ? { user } : {}),
    ...(password ? { password } : {}),
    options: {
      encrypt: encryptRaw ? /^(true|yes|1)$/i.test(encryptRaw) : false,
      trustServerCertificate: trustRaw ? /^(true|yes|1)$/i.test(trustRaw) : true,
      ...(instanceName ? { instanceName } : {}),
    },
    connectionTimeout: 10000,
    requestTimeout: Number.isFinite(requestTimeout) ? requestTimeout : 30000,
  };

  return { config, integratedSecurity };
}

async function openMssqlPool(
  profile: DbConnectionProfile,
  databaseOverride?: string
): Promise<sql.ConnectionPool> {
  if (profile.connectionString?.trim()) {
    const { config, integratedSecurity } = parseMssqlConnectionString(
      profile.connectionString.trim(),
      databaseOverride
    );
    if (integratedSecurity && !config.user) {
      throw new Error(
        `Windows Integrated Security ("Integrated Security=True") is not supported by the pure-JS SQL Server driver. Enable SQL Server Authentication + TCP/IP (port 1433) and include "User Id=...;Password=...;" in the connection string.`
      );
    }
    const pool = new sql.ConnectionPool(config);
    return await pool.connect();
  }

  const config: sql.config = {
    server: profile.host || 'localhost',
    port: profile.port || 1433,
    database: databaseOverride || profile.database || 'master',
    user: profile.user,
    password: profile.password,
    options: {
      encrypt: profile.encrypt ?? false,
      trustServerCertificate: profile.trustServerCertificate ?? true,
    },
    connectionTimeout: 10000,
    requestTimeout: 30000,
  };
  const pool = new sql.ConnectionPool(config);
  return await pool.connect();
}

export async function testConnection(
  profile: DbConnectionProfile
): Promise<{ ok: boolean; version?: string; durationMs: number; error?: string }> {
  const start = performance.now();
  if (profile.engine === 'sqlite') {
    try {
      const { db, closeAfter } = getSqliteDb(profile.sqlitePath);
      try {
        const row = db.prepare('SELECT sqlite_version() as v').get() as { v: string };
        return {
          ok: true,
          version: `SQLite ${row.v}`,
          durationMs: Math.round(performance.now() - start),
        };
      } finally {
        if (closeAfter) db.close();
      }
    } catch (err) {
      return {
        ok: false,
        durationMs: Math.round(performance.now() - start),
        error: err instanceof Error ? err.message : 'SQLite connection failed',
      };
    }
  }

  let pool: sql.ConnectionPool | null = null;
  try {
    pool = await openMssqlPool(profile);
    const res = await pool.request().query('SELECT @@VERSION as v');
    const ver = String(res.recordset?.[0]?.v ?? 'SQL Server').split('\n')[0];
    return {
      ok: true,
      version: ver,
      durationMs: Math.round(performance.now() - start),
    };
  } catch (err) {
    return {
      ok: false,
      durationMs: Math.round(performance.now() - start),
      error: err instanceof Error ? err.message : 'MSSQL connection failed',
    };
  } finally {
    await pool?.close().catch(() => {});
  }
}

// ---------------------------------------------------------------------------
// Schema Tree (SSMS Object Explorer)
// ---------------------------------------------------------------------------

export function listTables(dbPath?: string): DbTableInfo[] {
  const { db, closeAfter } = getSqliteDb(dbPath);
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
      const idxList = db.prepare(`PRAGMA index_list("${safeName}")`).all() as Array<{
        name: string;
        unique: number;
      }>;
      const columns: DbTableColumn[] = cols.map((c) => ({
        name: c.name,
        type: c.type || 'TEXT',
        notnull: Boolean(c.notnull),
        pk: Boolean(c.pk),
      }));
      return {
        schema: 'main',
        name: t.name,
        rowCount: cnt.c,
        columns,
        indexes: idxList.map((i) => ({
          name: i.name,
          unique: Boolean(i.unique),
          columns: '',
        })),
      };
    });
  } finally {
    if (closeAfter) db.close();
  }
}

export async function getSchemaTree(
  profile?: DbConnectionProfile,
  databaseOverride?: string
): Promise<DbSchemaTree> {
  if (!profile || profile.engine === 'sqlite') {
    const { db, closeAfter } = getSqliteDb(profile?.sqlitePath);
    try {
      const tables = listTables(profile?.sqlitePath);
      const viewRows = db
        .prepare("SELECT name FROM sqlite_master WHERE type='view' ORDER BY name")
        .all() as Array<{ name: string }>;
      return {
        databases: ['main'],
        currentDatabase: 'main',
        tables,
        views: viewRows.map((v) => ({
          schema: 'main',
          name: v.name,
          kind: 'view',
        })),
        procedures: [],
        functions: [],
      };
    } finally {
      if (closeAfter) db.close();
    }
  }

  let pool: sql.ConnectionPool | null = null;
  try {
    pool = await openMssqlPool(profile, databaseOverride);

    const dbRes = await pool
      .request()
      .query(
        'SELECT name FROM sys.databases WHERE state_desc = \'ONLINE\' ORDER BY name; SELECT DB_NAME() AS currentDb;'
      );
    const sets = Array.isArray(dbRes.recordsets) ? dbRes.recordsets : [];
    const databases = (sets[0] ?? []).map((r: { name: string }) => r.name);
    const currentDatabase =
      (sets[1]?.[0] as { currentDb?: string } | undefined)
        ?.currentDb ?? profile.database;

    const tblRes = await pool.request().query(`
      SELECT
        s.name AS schemaName,
        t.name AS tableName,
        ISNULL(SUM(p.rows), 0) AS rowCount
      FROM sys.tables t
      INNER JOIN sys.schemas s ON t.schema_id = s.schema_id
      LEFT JOIN sys.partitions p ON t.object_id = p.object_id AND p.index_id IN (0, 1)
      GROUP BY s.name, t.name
      ORDER BY s.name, t.name;
    `);

    const colRes = await pool.request().query(`
      SELECT
        c.TABLE_SCHEMA AS schemaName,
        c.TABLE_NAME AS tableName,
        c.COLUMN_NAME AS colName,
        c.DATA_TYPE AS dataType,
        c.IS_NULLABLE AS isNullable,
        c.CHARACTER_MAXIMUM_LENGTH AS maxLength,
        CASE WHEN pk.COLUMN_NAME IS NOT NULL THEN 1 ELSE 0 END AS isPk
      FROM INFORMATION_SCHEMA.COLUMNS c
      LEFT JOIN (
        SELECT ku.TABLE_SCHEMA, ku.TABLE_NAME, ku.COLUMN_NAME
        FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS tc
        JOIN INFORMATION_SCHEMA.KEY_COLUMN_USAGE ku
          ON tc.CONSTRAINT_NAME = ku.CONSTRAINT_NAME AND tc.TABLE_SCHEMA = ku.TABLE_SCHEMA
        WHERE tc.CONSTRAINT_TYPE = 'PRIMARY KEY'
      ) pk ON c.TABLE_SCHEMA = pk.TABLE_SCHEMA AND c.TABLE_NAME = pk.TABLE_NAME AND c.COLUMN_NAME = pk.COLUMN_NAME
      ORDER BY c.TABLE_SCHEMA, c.TABLE_NAME, c.ORDINAL_POSITION;
    `);

    const colMap = new Map<string, DbTableColumn[]>();
    for (const c of colRes.recordset as Array<{
      schemaName: string;
      tableName: string;
      colName: string;
      dataType: string;
      isNullable: string;
      maxLength: number | null;
      isPk: number;
    }>) {
      const key = `${c.schemaName}.${c.tableName}`;
      const list = colMap.get(key) ?? [];
      list.push({
        name: c.colName,
        type: c.maxLength ? `${c.dataType}(${c.maxLength === -1 ? 'MAX' : c.maxLength})` : c.dataType,
        notnull: c.isNullable === 'NO',
        pk: Boolean(c.isPk),
        maxLength: c.maxLength,
      });
      colMap.set(key, list);
    }

    const tables: DbTableInfo[] = (
      tblRes.recordset as Array<{
        schemaName: string;
        tableName: string;
        rowCount: number;
      }>
    ).map((t) => ({
      schema: t.schemaName,
      name: t.tableName,
      rowCount: Number(t.rowCount) || 0,
      columns: colMap.get(`${t.schemaName}.${t.tableName}`) ?? [],
    }));

    const objRes = await pool.request().query(`
      SELECT
        s.name AS schemaName,
        o.name AS objName,
        o.type AS objType
      FROM sys.objects o
      INNER JOIN sys.schemas s ON o.schema_id = s.schema_id
      WHERE o.type IN ('V', 'P', 'FN', 'IF', 'TF') AND o.is_ms_shipped = 0
      ORDER BY s.name, o.name;
    `);

    const views: DbObjectInfo[] = [];
    const procedures: DbObjectInfo[] = [];
    const functions: DbObjectInfo[] = [];

    for (const o of objRes.recordset as Array<{
      schemaName: string;
      objName: string;
      objType: string;
    }>) {
      const typ = o.objType.trim();
      if (typ === 'V') {
        views.push({ schema: o.schemaName, name: o.objName, kind: 'view' });
      } else if (typ === 'P') {
        procedures.push({
          schema: o.schemaName,
          name: o.objName,
          kind: 'procedure',
        });
      } else {
        functions.push({
          schema: o.schemaName,
          name: o.objName,
          kind: 'function',
        });
      }
    }

    return {
      databases,
      currentDatabase,
      tables,
      views,
      procedures,
      functions,
    };
  } finally {
    await pool?.close().catch(() => {});
  }
}

export async function getObjectDefinition(
  profile: DbConnectionProfile | undefined,
  schema: string,
  name: string,
  kind: 'table' | 'view' | 'procedure' | 'function',
  databaseOverride?: string
): Promise<{ ddl: string }> {
  if (!profile || profile.engine === 'sqlite') {
    const { db, closeAfter } = getSqliteDb(profile?.sqlitePath);
    try {
      const row = db
        .prepare('SELECT sql FROM sqlite_master WHERE name = ?')
        .get(name) as { sql?: string } | undefined;
      return { ddl: row?.sql || `-- No DDL found for ${name}` };
    } finally {
      if (closeAfter) db.close();
    }
  }

  let pool: sql.ConnectionPool | null = null;
  try {
    pool = await openMssqlPool(profile, databaseOverride);
    if (kind === 'table') {
      const cols = await pool
        .request()
        .input('schema', sql.NVarChar, schema)
        .input('table', sql.NVarChar, name)
        .query(`
          SELECT COLUMN_NAME, DATA_TYPE, CHARACTER_MAXIMUM_LENGTH, IS_NULLABLE
          FROM INFORMATION_SCHEMA.COLUMNS
          WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = @table
          ORDER BY ORDINAL_POSITION;
        `);
      const lines = (
        cols.recordset as Array<{
          COLUMN_NAME: string;
          DATA_TYPE: string;
          CHARACTER_MAXIMUM_LENGTH: number | null;
          IS_NULLABLE: string;
        }>
      ).map((c) => {
        const len = c.CHARACTER_MAXIMUM_LENGTH
          ? `(${c.CHARACTER_MAXIMUM_LENGTH === -1 ? 'MAX' : c.CHARACTER_MAXIMUM_LENGTH})`
          : '';
        return `  [${c.COLUMN_NAME}] ${c.DATA_TYPE}${len} ${c.IS_NULLABLE === 'NO' ? 'NOT NULL' : 'NULL'}`;
      });
      return {
        ddl: `CREATE TABLE [${schema}].[${name}] (\n${lines.join(',\n')}\n);`,
      };
    }

    const defRes = await pool
      .request()
      .input('fullName', sql.NVarChar, `${schema}.${name}`)
      .query('SELECT OBJECT_DEFINITION(OBJECT_ID(@fullName)) AS defText');
    const defText = (defRes.recordset?.[0] as { defText?: string } | undefined)
      ?.defText;
    return {
      ddl: defText || `-- Definition not available (may be encrypted) for [${schema}].[${name}]`,
    };
  } finally {
    await pool?.close().catch(() => {});
  }
}

// ---------------------------------------------------------------------------
// SQL Execution (SQLite & MSSQL with GO batches, multi-resultsets, messages)
// ---------------------------------------------------------------------------

export async function executeSqlQuery(
  queryText: string,
  profileOrDbPath?: DbConnectionProfile | string,
  limit = 500,
  databaseOverride?: string
): Promise<DbQueryResult> {
  const start = performance.now();
  const trimmed = queryText.trim();
  if (!trimmed) {
    return {
      columns: [],
      rows: [],
      rowCount: 0,
      durationMs: 0,
      error: 'SQL query is empty.',
    };
  }

  const profile: DbConnectionProfile | undefined =
    typeof profileOrDbPath === 'string'
      ? { id: 'adhoc', name: 'SQLite', engine: 'sqlite', sqlitePath: profileOrDbPath, updatedAt: '' }
      : profileOrDbPath;

  if (!profile || profile.engine === 'sqlite') {
    const { db, closeAfter } = getSqliteDb(profile?.sqlitePath);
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
          resultSets: [{ columns, rows }],
          rowCount: allRows.length,
          messages: [`(${allRows.length} row(s) returned)`],
          durationMs: Math.round((performance.now() - start) * 100) / 100,
        };
      }
      const info = stmt.run();
      const changes = Number(info.changes);
      return {
        columns: ['changes', 'lastInsertRowid'],
        rows: [{ changes, lastInsertRowid: Number(info.lastInsertRowid) }],
        rowCount: 1,
        changes,
        messages: [`(${changes} row(s) affected)`],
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

  // MSSQL Execution (supports GO batching, multiple resultsets, PRINT messages)
  let pool: sql.ConnectionPool | null = null;
  try {
    pool = await openMssqlPool(profile, databaseOverride);
    const batches = trimmed
      .split(/^\s*GO\s*;?\s*$/gim)
      .map((b) => b.trim())
      .filter(Boolean);

    const messages: string[] = [];
    const resultSets: Array<{ columns: string[]; rows: Array<Record<string, unknown>> }> = [];
    let totalAffected = 0;

    for (const batch of batches) {
      const req = pool.request();
      req.on('info', (info: { message?: string }) => {
        if (info?.message) messages.push(info.message);
      });
      const res = await req.query(batch);
      if (Array.isArray(res.rowsAffected)) {
        for (const n of res.rowsAffected) {
          totalAffected += n;
          messages.push(`(${n} row(s) affected)`);
        }
      }
      const sets = Array.isArray(res.recordsets) ? res.recordsets : [];
      for (const set of sets) {
        const sliced = (set as Array<Record<string, unknown>>).slice(0, limit);
        const columns =
          sliced.length > 0 ? Object.keys(sliced[0]) : [];
        resultSets.push({ columns, rows: sliced });
      }
    }

    const first = resultSets[0] ?? { columns: [], rows: [] };
    return {
      columns: first.columns,
      rows: first.rows,
      resultSets,
      rowCount: first.rows.length,
      changes: totalAffected,
      messages,
      durationMs: Math.round((performance.now() - start) * 100) / 100,
    };
  } catch (err) {
    return {
      columns: [],
      rows: [],
      rowCount: 0,
      durationMs: Math.round((performance.now() - start) * 100) / 100,
      error: err instanceof Error ? err.message : 'MSSQL execution failed',
    };
  } finally {
    await pool?.close().catch(() => {});
  }
}

// ---------------------------------------------------------------------------
// CSV / JSON Import & Instant JSON Query (SQL or JSONPath over JSON)
// ---------------------------------------------------------------------------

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

function evalJsonPath(data: unknown, expr: string): unknown {
  const clean = expr.trim().replace(/^\$\.?/, '');
  if (!clean) return data;
  const parts = clean
    .replace(/\[(\d+|\*)\]/g, '.$1')
    .split('.')
    .filter(Boolean);
  let current: unknown[] = [data];
  for (const part of parts) {
    const next: unknown[] = [];
    for (const item of current) {
      if (part === '*') {
        if (Array.isArray(item)) next.push(...item);
        else if (item && typeof item === 'object') {
          next.push(...Object.values(item as Record<string, unknown>));
        }
      } else if (Array.isArray(item) && /^\d+$/.test(part)) {
        const idx = Number(part);
        if (idx < item.length) next.push(item[idx]);
      } else if (item && typeof item === 'object' && part in item) {
        next.push((item as Record<string, unknown>)[part]);
      }
    }
    current = next;
  }
  return current.length === 1 ? current[0] : current;
}

export function queryJsonData(
  jsonText: string,
  mode: 'sql' | 'jsonpath',
  queryExpr: string
): JsonQueryResult {
  const start = performance.now();
  try {
    const parsed = JSON.parse(jsonText);

    if (mode === 'jsonpath') {
      const rawResult = evalJsonPath(parsed, queryExpr || '$');
      const arr = Array.isArray(rawResult) ? rawResult : [rawResult];
      const rows = arr.map((item, idx) =>
        item && typeof item === 'object' && !Array.isArray(item)
          ? (item as Record<string, unknown>)
          : { index: idx, value: item }
      );
      const colSet = new Set<string>();
      rows.forEach((r) => Object.keys(r).forEach((k) => colSet.add(k)));
      return {
        columns: [...colSet],
        rows,
        rawResult,
        rowCount: rows.length,
        durationMs: Math.round((performance.now() - start) * 100) / 100,
      };
    }

    // SQL over JSON: spin up an ephemeral in-memory SQLite DB with table `data` + `_raw` column
    const tempDb = new DatabaseSync(':memory:');
    try {
      const records: Array<Record<string, unknown>> = Array.isArray(parsed)
        ? parsed.map((r) =>
            r && typeof r === 'object' && !Array.isArray(r)
              ? (r as Record<string, unknown>)
              : { value: r }
          )
        : parsed && typeof parsed === 'object'
          ? [parsed as Record<string, unknown>]
          : [{ value: parsed }];

      const colSet = new Set<string>();
      records.forEach((r) => Object.keys(r).forEach((k) => colSet.add(k)));
      const cols = [...colSet];
      const colDefs = [
        ...cols.map((c) => {
          const sampleVal = records.find((r) => r[c] !== undefined && r[c] !== null)?.[c];
          const sqlType = typeof sampleVal === 'number' ? 'REAL' : 'TEXT';
          return `"${c.replace(/"/g, '""')}" ${sqlType}`;
        }),
        '"_raw" TEXT',
      ].join(', ');

      tempDb.exec(`CREATE TABLE data (${colDefs});`);
      const allCols = [...cols, '_raw'];
      const placeholders = allCols.map(() => '?').join(', ');
      const insert = tempDb.prepare(
        `INSERT INTO data (${allCols.map((c) => `"${c.replace(/"/g, '""')}"`).join(', ')}) VALUES (${placeholders})`
      );

      for (const r of records) {
        const vals = cols.map((c) => {
          const v = r[c];
          if (v === null || v === undefined) return null;
          if (typeof v === 'number') return v;
          if (typeof v === 'boolean') return v ? 1 : 0;
          return typeof v === 'object' ? JSON.stringify(v) : String(v);
        });
        vals.push(JSON.stringify(r));
        insert.run(...vals);
      }

      const stmt = tempDb.prepare(queryExpr.trim() || 'SELECT * FROM data LIMIT 100');
      const rows = stmt.all() as Array<Record<string, unknown>>;
      const columns =
        rows.length > 0
          ? Object.keys(rows[0])
          : stmt.columns().map((c) => c.name);
      return {
        columns,
        rows,
        rawResult: rows,
        rowCount: rows.length,
        durationMs: Math.round((performance.now() - start) * 100) / 100,
      };
    } finally {
      tempDb.close();
    }
  } catch (err) {
    return {
      columns: [],
      rows: [],
      rowCount: 0,
      durationMs: Math.round((performance.now() - start) * 100) / 100,
      error: err instanceof Error ? err.message : 'JSON query failed',
    };
  }
}
