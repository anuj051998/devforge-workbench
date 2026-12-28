import assert from 'node:assert/strict';
import test, { after, afterEach, beforeEach } from 'node:test';
import React from 'react';
import { createTestHarness, setupDomEnvironment } from './uiTestHelper.js';

const env = setupDomEnvironment();
const h = createTestHarness(env);

const { ToastProvider } = await import('../../src/client/components/ToastProvider.js');
const { ContextMenuProvider } = await import('../../src/client/components/ContextMenuProvider.js');
const { JsonToSqlPanel } = await import('../../src/client/tools/json-to-sql/JsonToSqlPanel.js');
const { generateInsertSql } = await import('../../src/client/tools/json-to-sql/sqlInsertGenerator.js');
const { realtimeClient } = await import('../../src/client/realtime.js');

const mount = h.createMount(ToastProvider, ContextMenuProvider);

beforeEach(() => h.resetDom());
afterEach(() => h.teardownDom());
after(() => {
  realtimeClient.destroy();
  env.clearAllTestIntervals();
});

test('generateInsertSql builds dialect-aware INSERT statements with field mapping', () => {
  const sql = generateInsertSql({
    rows: [
      { id: 1, fullName: "O'Reilly", isActive: true },
      { id: 2, fullName: 'Bob', isActive: false },
    ],
    tableName: 'users',
    dialect: 'mysql',
    batchSize: 50,
    includeCreateTable: true,
    mappings: [
      { sourcePath: 'id', columnName: 'id', enabled: true, sqlType: 'INT', fallbackExpr: 'NULL', valueMode: 'increment', incrementStart: 100, incrementStep: 5 },
      { sourcePath: 'fullName', columnName: 'full_name', enabled: true, sqlType: 'TEXT', fallbackExpr: 'NULL' },
      { sourcePath: 'isActive', columnName: 'is_active', enabled: true, sqlType: 'TEXT', fallbackExpr: 'pending', valueMode: 'default' },
    ],
  });
  assert.ok(sql.includes('CREATE TABLE `users`'));
  assert.ok(sql.includes('INSERT INTO `users` (`id`, `full_name`, `is_active`)'));
  assert.ok(sql.includes("(100, 'O''Reilly', 'pending')"));
  assert.ok(sql.includes("(105, 'Bob', 'pending')"));
});

test('UI: JsonToSqlPanel renders and generates bulk dummy rows', async () => {
  await mount(<JsonToSqlPanel />);
  const text = h.getContainer().textContent ?? '';
  assert.ok(text.includes('JSON → SQL Insert'));
  assert.ok(text.includes('Valid JSON'));
  assert.ok(text.includes('Upload .json'));
  assert.ok(text.includes('Field Mapping'));
  await h.clickButton('Generate Dummy');
  assert.ok(h.getContainer().textContent?.includes('10 rows'));
});
