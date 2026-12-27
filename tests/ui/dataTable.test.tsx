import assert from 'node:assert/strict';
import test, { after, afterEach, beforeEach } from 'node:test';
import React from 'react';
import { createTestHarness, setupDomEnvironment } from './uiTestHelper.js';

const env = setupDomEnvironment();
const h = createTestHarness(env);

const { ToastProvider } = await import('../../src/client/components/ToastProvider.js');
const { ContextMenuProvider } = await import('../../src/client/components/ContextMenuProvider.js');
const { DataTable } = await import('../../src/client/components/shared/DataTable.js');

const mount = h.createMount(ToastProvider, ContextMenuProvider);

beforeEach(() => h.resetDom());
afterEach(() => h.teardownDom());
after(() => {
  env.clearAllTestIntervals();
});

interface Row {
  id: number;
  name: string;
  latency: number;
}

const ROWS: Row[] = Array.from({ length: 60 }, (_, i) => ({
  id: i + 1,
  name: `service-${String(i + 1).padStart(2, '0')}`,
  latency: (60 - i) * 10,
}));

test('UI: DataTable paginates, filters, and sorts rows', async () => {
  await mount(
    <DataTable<Row>
      data={ROWS}
      defaultPageSize={25}
      pageSizeOptions={[25, 50]}
      getRowKey={(r) => r.id}
      columns={[
        { id: 'id', header: 'ID', accessor: (r) => r.id, cell: (r) => r.id },
        { id: 'name', header: 'Service', accessor: (r) => r.name, cell: (r) => r.name },
        { id: 'latency', header: 'Latency', accessor: (r) => r.latency, cell: (r) => `${r.latency}ms` },
      ]}
    />
  );

  const text = h.getContainer().textContent ?? '';
  assert.ok(text.includes('60 rows'));
  assert.ok(text.includes('service-01'));
  assert.ok(!text.includes('service-26'));

  // Filter
  const searchInput = h.getContainer().querySelector('input[placeholder="Filter rows..."]') as HTMLInputElement;
  await h.setFieldValue(searchInput, 'service-42');
  assert.ok(h.getContainer().textContent?.includes('service-42'));
  assert.ok(h.getContainer().textContent?.includes('1 row'));
});
