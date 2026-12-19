import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  deleteConnection,
  deleteSavedQuery,
  executeSqlQuery,
  getSchemaTree,
  importDatasetToMemoryTable,
  listConnections,
  listSavedQueries,
  listTables,
  queryJsonData,
  saveConnection,
  saveSqlQuery,
} from '../src/server/controllers/dataStudioService.js';

describe('dataStudioService', () => {
  it('lists seeded sample_orders table and executes SQL queries', async () => {
    const tables = listTables(':memory:');
    assert.ok(tables.some((t) => t.name === 'sample_orders'));

    const res = await executeSqlQuery(
      'SELECT plan, COUNT(*) as cnt FROM sample_orders GROUP BY plan ORDER BY cnt DESC;',
      ':memory:'
    );
    assert.equal(res.error, undefined);
    assert.ok(res.rows.length > 0);
  });

  it('imports CSV into an in-memory SQLite table and queries it', async () => {
    const imp = importDatasetToMemoryTable(
      'test_users_csv',
      'csv',
      'id,name,role\n1,Alice,admin\n2,Bob,user'
    );
    assert.equal(imp.tableName, 'test_users_csv');
    assert.equal(imp.rowCount, 2);

    const q = await executeSqlQuery(
      "SELECT name FROM test_users_csv WHERE role = 'admin';",
      ':memory:'
    );
    assert.equal(q.rows.length, 1);
    assert.equal(q.rows[0].name, 'Alice');
  });

  it('persists saved connection strings and saved SQL queries in project folder', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lp-ds-test-'));
    try {
      const savedConn = await saveConnection(tmpDir, {
        name: 'UAT SQL Server',
        engine: 'mssql',
        connectionString:
          'Server=uat-db.internal,1433;Database=Orders;User Id=svc_dev;Password=secret;',
      });
      assert.ok(savedConn.id);

      const conns = await listConnections(tmpDir);
      assert.equal(conns.length, 1);
      assert.equal(conns[0].name, 'UAT SQL Server');

      const savedQ = await saveSqlQuery(tmpDir, {
        name: 'Top Orders',
        sql: 'SELECT TOP 10 * FROM dbo.Orders;',
        connectionId: savedConn.id,
      });
      const qs = await listSavedQueries(tmpDir);
      assert.equal(qs.length, 1);
      assert.equal(qs[0].name, 'Top Orders');

      await deleteSavedQuery(tmpDir, savedQ.id);
      await deleteConnection(tmpDir, savedConn.id);
      assert.equal((await listConnections(tmpDir)).length, 0);
      assert.equal((await listSavedQueries(tmpDir)).length, 0);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('queries JSON payloads using both SQL-over-JSON and JSONPath', async () => {
    const payload = JSON.stringify([
      { id: 1, service: 'auth', latencyMs: 40 },
      { id: 2, service: 'orders', latencyMs: 250 },
      { id: 3, service: 'orders', latencyMs: 150 },
    ]);

    const sqlRes = queryJsonData(
      payload,
      'sql',
      "SELECT service, COUNT(*) AS cnt, MAX(latencyMs) AS max_ms FROM data WHERE service = 'orders' GROUP BY service;"
    );
    assert.equal(sqlRes.error, undefined);
    assert.equal(sqlRes.rows.length, 1);
    assert.equal(sqlRes.rows[0].cnt, 2);
    assert.equal(sqlRes.rows[0].max_ms, 250);

    const jpRes = queryJsonData(payload, 'jsonpath', '$[*].service');
    assert.equal(jpRes.error, undefined);
    assert.equal(jpRes.rowCount, 3);

    const tree = await getSchemaTree();
    assert.ok(tree.tables.some((t) => t.name === 'sample_orders'));
  });
});
