import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import Fastify from 'fastify';
import {
  generateCreateTablesSql,
  generateJoinQueriesSql,
  generateMermaidEr,
  parseDdlSql,
  type TableDef,
  type TableRelationDef,
} from '../../src/client/tools/table-designer/sqlGenerator.js';
import { registerControllers } from '../../src/server/controllers/index.js';
import { closeAllRepositories } from '../../src/server/repository/index.js';
import { invalidateGlobalConfigCache } from '../../src/server/services/ProjectService.js';

const SAMPLE_TABLES: TableDef[] = [
  {
    id: 't_users',
    name: 'users',
    x: 40,
    y: 40,
    columns: [
      { id: 'c_u_id', name: 'id', type: 'UUID', primaryKey: true, nullable: false, unique: true },
      { id: 'c_u_email', name: 'email', type: 'VARCHAR(255)', primaryKey: false, nullable: false, unique: true },
    ],
  },
  {
    id: 't_orders',
    name: 'orders',
    x: 360,
    y: 40,
    columns: [
      { id: 'c_o_id', name: 'id', type: 'UUID', primaryKey: true, nullable: false, unique: true },
      { id: 'c_o_uid', name: 'user_id', type: 'UUID', primaryKey: false, nullable: false, unique: false },
      { id: 'c_o_total', name: 'total', type: 'NUMERIC(10,2)', primaryKey: false, nullable: false, unique: false, defaultValue: '0' },
    ],
  },
];

const SAMPLE_RELATIONS: TableRelationDef[] = [
  {
    id: 'r_1',
    fromTableId: 't_orders',
    fromColumnId: 'c_o_uid',
    toTableId: 't_users',
    toColumnId: 'c_u_id',
    kind: '1:N',
  },
];

test('Table Designer SQL & Mermaid generators produce valid DDL, JOINs, CRUD, and erDiagram', () => {
  const pgDdl = generateCreateTablesSql(SAMPLE_TABLES, SAMPLE_RELATIONS, 'postgres');
  assert.ok(pgDdl.includes('CREATE TABLE "users"'));
  assert.ok(pgDdl.includes('CREATE TABLE "orders"'));
  assert.ok(pgDdl.includes('CONSTRAINT "fk_orders_user_id" FOREIGN KEY ("user_id") REFERENCES "users" ("id")'));
  assert.ok(pgDdl.includes('DEFAULT 0'));

  const mysqlDdl = generateCreateTablesSql(SAMPLE_TABLES, SAMPLE_RELATIONS, 'mysql');
  assert.ok(mysqlDdl.includes('CREATE TABLE `orders`'));
  assert.ok(mysqlDdl.includes('FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)'));

  const mssqlDdl = generateCreateTablesSql(
    SAMPLE_TABLES,
    SAMPLE_RELATIONS,
    'mssql',
    [{ id: 'idx1', name: 'idx_orders_uid', tableName: 'orders', columns: ['user_id'], unique: false }],
    [{ id: 'v1', name: 'v_orders', query: 'SELECT * FROM [orders]' }]
  );
  assert.ok(mssqlDdl.includes('CREATE TABLE [orders]'));
  assert.ok(mssqlDdl.includes('FOREIGN KEY ([user_id]) REFERENCES [users] ([id])'));
  assert.ok(mssqlDdl.includes('CREATE INDEX [idx_orders_uid] ON [orders] ([user_id]);'));
  assert.ok(mssqlDdl.includes('CREATE VIEW [v_orders] AS'));

  const mssqlQueries = generateJoinQueriesSql(SAMPLE_TABLES, SAMPLE_RELATIONS, 'mssql');
  assert.ok(mssqlQueries.includes('SELECT TOP 50'));
  assert.ok(mssqlQueries.includes('VALUES (@p1, @p2);'));

  const queries = generateJoinQueriesSql(SAMPLE_TABLES, SAMPLE_RELATIONS, 'postgres');
  assert.ok(queries.includes('INNER JOIN "users" b ON a."user_id" = b."id"'));
  assert.ok(queries.includes('INSERT INTO "orders" ("user_id", "total") VALUES ($1, $2);'));

  const mermaid = generateMermaidEr(SAMPLE_TABLES, SAMPLE_RELATIONS);
  assert.ok(mermaid.startsWith('erDiagram'));
  assert.ok(mermaid.includes('orders }o--|| users : "1:N"'));
  assert.ok(mermaid.includes('UUID id PK'));

  const parsed = parseDdlSql(
    `
    CREATE TABLE [customers] (
      [id] UNIQUEIDENTIFIER PRIMARY KEY,
      [email] NVARCHAR(255) NOT NULL UNIQUE
    );
    CREATE TABLE [invoices] (
      [id] UNIQUEIDENTIFIER PRIMARY KEY,
      [customer_id] UNIQUEIDENTIFIER NOT NULL,
      [amount] DECIMAL(10, 2) NOT NULL DEFAULT 0,
      CONSTRAINT [fk_inv_cust] FOREIGN KEY ([customer_id]) REFERENCES [customers] ([id])
    );
    CREATE INDEX [idx_inv_cust] ON [invoices] ([customer_id]);
    CREATE VIEW [v_invoices] AS SELECT * FROM [invoices];
    `,
    [{ id: 'keep-cust', name: 'customers', x: 222, y: 333, columns: [] }]
  );
  assert.equal(parsed.tables.length, 2);
  assert.equal(parsed.tables[0].x, 222);
  assert.equal(parsed.tables[0].y, 333);
  assert.equal(parsed.tables[1].columns[2].type, 'DECIMAL(10, 2)');
  assert.equal(parsed.relations.length, 1);
  assert.equal(parsed.relations[0].fromTableId, parsed.tables[1].id);
  assert.equal(parsed.relations[0].toTableId, parsed.tables[0].id);
  assert.equal(parsed.indexes.length, 1);
  assert.equal(parsed.views.length, 1);
});

test('Productivity & Table Designer controllers persist CRUD in SQLite', async () => {
  const prevDataDir = process.env.DEVFORGE_DATA_DIR;
  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'dfw-prod-test-'));
  const dataDir = path.join(tmpRoot, 'data');
  const workspace = path.join(tmpRoot, 'ws');
  await fs.mkdir(dataDir, { recursive: true });
  await fs.mkdir(workspace, { recursive: true });

  process.env.DEVFORGE_DATA_DIR = dataDir;
  invalidateGlobalConfigCache();

  const app = Fastify();
  registerControllers(app);

  try {
    const openRes = await app.inject({
      method: 'POST',
      url: '/api/projects/open',
      payload: { folderPath: workspace, name: 'Productivity WS' },
    });
    assert.equal(openRes.statusCode, 200);
    const qs = `folderPath=${encodeURIComponent(workspace)}`;

    // 1. Smart Notes
    const noteCreate = await app.inject({
      method: 'POST',
      url: '/api/notes',
      payload: {
        folderPath: workspace,
        note: {
          title: 'Deploy Runbook',
          content: '# Steps\n- [ ] Check migrations',
          tags: ['ops', 'release'],
          pinned: true,
        },
      },
    });
    assert.equal(noteCreate.statusCode, 200);
    const noteId = noteCreate.json().note.id;
    assert.ok(noteId);

    const noteList = await app.inject({ method: 'GET', url: `/api/notes?${qs}` });
    assert.equal(noteList.statusCode, 200);
    assert.equal(noteList.json().notes.length, 1);
    assert.equal(noteList.json().notes[0].pinned, true);

    const noteDel = await app.inject({ method: 'DELETE', url: `/api/notes/${noteId}` });
    assert.equal(noteDel.statusCode, 200);

    // 2. Release Checklist
    const chkCreate = await app.inject({
      method: 'POST',
      url: '/api/checklists',
      payload: {
        folderPath: workspace,
        checklist: {
          title: 'v2.1 Release',
          items: [{ id: 'i1', text: 'Run bundle', done: false, priority: 'high' }],
        },
      },
    });
    assert.equal(chkCreate.statusCode, 200);
    const chkId = chkCreate.json().checklist.id;

    const chkUpdate = await app.inject({
      method: 'POST',
      url: '/api/checklists',
      payload: {
        folderPath: workspace,
        checklist: {
          id: chkId,
          title: 'v2.1 Release',
          items: [{ id: 'i1', text: 'Run bundle', done: true, priority: 'high' }],
        },
      },
    });
    assert.equal(chkUpdate.statusCode, 200);
    assert.equal(chkUpdate.json().checklist.items[0].done, true);

    await app.inject({ method: 'DELETE', url: `/api/checklists/${chkId}` });

    // 4. Table Designer
    const schemaCreate = await app.inject({
      method: 'POST',
      url: '/api/table-designer',
      payload: {
        folderPath: workspace,
        schema: {
          name: 'Commerce Schema',
          dialect: 'postgres',
          tables: SAMPLE_TABLES,
          relations: SAMPLE_RELATIONS,
        },
      },
    });
    assert.equal(schemaCreate.statusCode, 200);
    const schemaId = schemaCreate.json().schema.id;

    const schemaList = await app.inject({ method: 'GET', url: `/api/table-designer?${qs}` });
    assert.equal(schemaList.statusCode, 200);
    assert.equal(schemaList.json().schemas.length, 1);
    assert.equal(schemaList.json().schemas[0].name, 'Commerce Schema');

    await app.inject({ method: 'DELETE', url: `/api/table-designer/${schemaId}` });
  } finally {
    await app.close();
    closeAllRepositories();
    invalidateGlobalConfigCache();
    if (prevDataDir === undefined) delete process.env.DEVFORGE_DATA_DIR;
    else process.env.DEVFORGE_DATA_DIR = prevDataDir;
    await fs.rm(tmpRoot, { recursive: true, force: true });
  }
});
