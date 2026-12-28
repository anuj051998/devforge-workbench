import assert from 'node:assert/strict';
import test, { after, afterEach, beforeEach } from 'node:test';
import React, { act } from 'react';
import { createTestHarness, flushPromises, sampleProject, setupDomEnvironment } from './uiTestHelper.js';

const env = setupDomEnvironment();
const h = createTestHarness(env);

const { ToastProvider } = await import('../../src/client/components/ToastProvider.js');
const { ContextMenuProvider } = await import('../../src/client/components/ContextMenuProvider.js');
const { RunHistorySidebar } = await import('../../src/client/components/shared/RunHistorySidebar.js');
const { RunComparisonModal } = await import('../../src/client/components/shared/RunComparisonModal.js');
const { RunnerPage } = await import('../../src/client/tools/runner/RunnerPage.js');
const { LoadTestPage } = await import('../../src/client/tools/load-test/LoadTestPage.js');
const { MonitorsPage } = await import('../../src/client/tools/monitors/MonitorsPage.js');
const { realtimeClient } = await import('../../src/client/realtime.js');

const mount = h.createMount(ToastProvider, ContextMenuProvider);

beforeEach(() => h.resetDom());
afterEach(() => h.teardownDom());
after(() => {
  realtimeClient.destroy();
  env.clearAllTestIntervals();
});

test('UI: RunHistorySidebar loads persisted runs, selects, and compares 2 runs', async () => {
  const originalFetch = globalThis.fetch;
  let deletedId = '';
  const mockItems = [
    {
      id: 'run-2',
      tool: 'collection-runner',
      summary: 'Users API · 100% ok · 45ms avg · 22.1 req/s',
      request: { folderPath: sampleProject.folderPath },
      response: { avgMs: 45 },
      createdAt: '2026-12-28T10:05:00.000Z',
      updatedAt: '2026-12-28T10:05:00.000Z',
    },
    {
      id: 'run-1',
      tool: 'collection-runner',
      summary: 'Users API · 90% ok · 80ms avg · 14.0 req/s',
      request: { folderPath: sampleProject.folderPath },
      response: { avgMs: 80 },
      createdAt: '2026-12-28T10:00:00.000Z',
      updatedAt: '2026-12-28T10:00:00.000Z',
    },
  ];

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.startsWith('/api/tool-history?')) {
      return new Response(JSON.stringify({ items: mockItems }), { status: 200 });
    }
    if (url.startsWith('/api/tool-history/') && init?.method === 'DELETE') {
      deletedId = url.split('/').pop() ?? '';
      return new Response(JSON.stringify({ ok: true, deleted: true }), { status: 200 });
    }
    return new Response(JSON.stringify({}), { status: 200 });
  }) as typeof fetch;

  try {
    let selectedSummary = '';
    let compared: [string, string] | null = null;

    await mount(
      <RunHistorySidebar
        tool="collection-runner"
        title="Run History"
        onSelectRun={(item) => {
          selectedSummary = item.summary;
        }}
        onCompareRuns={(base, target) => {
          compared = [base.id, target.id];
        }}
      />
    );
    await flushPromises();

    assert.ok(h.getContainer().textContent?.includes('45ms avg'));
    assert.ok(h.getContainer().textContent?.includes('80ms avg'));

    const clickRunRow = async (text: string) => {
      const row = Array.from(
        h.getContainer().querySelectorAll('[role="button"]')
      ).find((el) => el.textContent?.includes(text)) as HTMLElement | undefined;
      assert.ok(row, `Expected run row containing "${text}"`);
      await act(async () => {
        row.click();
      });
      await flushPromises();
    };

    await clickRunRow('45ms avg');
    assert.ok(selectedSummary.includes('45ms avg'));

    await h.clickButton('Compare 2 Runs');
    await clickRunRow('45ms avg');
    await clickRunRow('80ms avg');
    await h.clickButton('Compare (2/2)');

    assert.deepEqual(compared, ['run-1', 'run-2']);

    await h.clickButton('Exit Compare');
    const delBtn = h.getContainer().querySelector('button[title="Delete run"]') as HTMLButtonElement | null;
    assert.ok(delBtn);
    delBtn.click();
    await flushPromises();
    assert.equal(deletedId, 'run-2');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('UI: RunComparisonModal renders baseline, target, and metric deltas', async () => {
  const baseline = {
    id: 'run-1',
    tool: 'load-test',
    summary: 'GET /users · 100 req/s',
    request: {},
    response: {},
    createdAt: '2026-12-28T10:00:00.000Z',
    updatedAt: '2026-12-28T10:00:00.000Z',
  };
  const target = {
    id: 'run-2',
    tool: 'load-test',
    summary: 'GET /users · 150 req/s',
    request: {},
    response: {},
    createdAt: '2026-12-28T10:05:00.000Z',
    updatedAt: '2026-12-28T10:05:00.000Z',
  };

  await mount(
    <RunComparisonModal
      open={true}
      onClose={() => {}}
      title="Load Test Comparison"
      baseline={baseline}
      target={target}
      metrics={[
        { label: 'Throughput', baseVal: 100, targetVal: 150, unit: '/s', higherIsBetter: true },
        { label: 'p95 Latency', baseVal: 120, targetVal: 80, unit: 'ms', higherIsBetter: false },
      ]}
    />
  );

  const bodyText = document.body.textContent ?? '';
  assert.ok(bodyText.includes('Load Test Comparison'));
  assert.ok(bodyText.includes('RUN A (BASELINE)'));
  assert.ok(bodyText.includes('RUN B (TARGET)'));
  assert.ok(bodyText.includes('+50/s'));
  assert.ok(bodyText.includes('-40ms'));
});

test('UI: RunnerPage, LoadTestPage, and MonitorsPage render history sidebars', async () => {
  await mount(<RunnerPage project={sampleProject} />);
  await flushPromises();
  assert.ok(h.getContainer().textContent?.includes('Run History'));
  assert.ok(h.getContainer().textContent?.includes('Compare 2 Runs'));

  await mount(<LoadTestPage project={sampleProject} />);
  await flushPromises();
  assert.ok(h.getContainer().textContent?.includes('Load Test History'));
  assert.ok(h.getContainer().textContent?.includes('Compare 2 Runs'));

  await mount(<MonitorsPage project={sampleProject} />);
  await flushPromises();
  assert.ok(h.getContainer().textContent?.includes('Monitor History'));
  assert.ok(h.getContainer().textContent?.includes('Compare 2 Runs'));
});

test('toolStateStore exports and hydrates snapshots for SQLite session persistence', async () => {
  const { exportAllToolState, hydrateAllToolState, getToolState, setToolState } = await import(
    '../../src/client/state/toolStateStore.js'
  );
  setToolState('flows', 'selectedFlowId', 'flow-123');
  const snap = exportAllToolState();
  assert.equal(snap['flows::selectedFlowId'], 'flow-123');

  hydrateAllToolState({ 'flows::selectedFlowId': 'flow-999' });
  assert.equal(getToolState('flows', 'selectedFlowId', ''), 'flow-999');
});
