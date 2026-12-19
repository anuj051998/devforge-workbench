import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  executeSqlQuery,
  importDatasetToMemoryTable,
  listTables,
} from '../src/server/controllers/dataStudioService.js';

describe('dataStudioService', () => {
  it('lists seeded sample_orders table and executes SQL queries', () => {
    const tables = listTables(':memory:');
    assert.ok(tables.some((t) => t.name === 'sample_orders'));

    const res = executeSqlQuery(
      "SELECT plan, COUNT(*) as cnt FROM sample_orders GROUP BY plan ORDER BY cnt DESC;",
      ':memory:'
    );
    assert.equal(res.error, undefined);
    assert.ok(res.rows.length > 0);
  });

  it('imports CSV into an in-memory SQLite table and queries it', () => {
    const imp = importDatasetToMemoryTable(
      'test_users_csv',
      'csv',
      'id,name,role\n1,Alice,admin\n2,Bob,user'
    );
    assert.equal(imp.tableName, 'test_users_csv');
    assert.equal(imp.rowCount, 2);

    const q = executeSqlQuery(
      'SELECT name FROM test_users_csv WHERE role = \'admin\';',
      ':memory:'
    );
    assert.equal(q.rows.length, 1);
    assert.equal(q.rows[0].name, 'Alice');
  });
});
