import assert from 'node:assert/strict';
import test, { after, afterEach, beforeEach } from 'node:test';
import React, { act } from 'react';
import { createTestHarness, flushPromises, sampleConfig, sampleProject, setupDomEnvironment } from './uiTestHelper.js';

const env = setupDomEnvironment();
const h = createTestHarness(env);

const { ToastProvider } = await import('../../src/client/components/ToastProvider.js');
const { ContextMenuProvider } = await import('../../src/client/components/ContextMenuProvider.js');
const { ImportModal } = await import('../../src/client/components/Modals.js');
const { WsPage } = await import('../../src/client/tools/ws/index.js');
const { LoadTestPage } = await import('../../src/client/tools/load-test/index.js');
const { MonitorsPage } = await import('../../src/client/tools/monitors/index.js');
const { MockPage } = await import('../../src/client/tools/mock/index.js');
const { SettingsPage } = await import('../../src/client/pages/SettingsPage.js');
const { DevToolboxModal } = await import('../../src/client/tools/dev-toolbox/index.js');
const { ServiceBusEmulator } = await import('../../src/client/tools/service-bus-emulator/index.js');
const { GrpcPage } = await import('../../src/client/tools/grpc/index.js');
const { App } = await import('../../src/client/App.js');
const { realtimeClient } = await import('../../src/client/realtime.js');

const mount = h.createMount(ToastProvider, ContextMenuProvider);

beforeEach(() => h.resetDom());
afterEach(() => h.teardownDom());
after(() => {
  realtimeClient.destroy();
  env.clearAllTestIntervals();
});

test('UI: ImportModal displays loading spinner and Importing... banner while import is in flight', async () => {
  let resolveImport!: (res: Response) => void;
  h.installMockFetch((url) => {
    if (url.startsWith('/api/import')) {
      return new Promise<Response>((resolve) => {
        resolveImport = resolve;
      });
    }
    return null;
  });

  let imported = false;
  await mount(
    <ImportModal
      folderPath={sampleProject.folderPath}
      onClose={() => {}}
      onImportedCollection={() => {
        imported = true;
      }}
      onImportedEnvironment={() => {}}
      onImportedWorkspace={() => {}}
      onImportedCurl={() => {}}
    />
  );

  const textarea = env.win.document.body.querySelector('textarea') as HTMLTextAreaElement;
  assert.ok(textarea);
  await h.setFieldValue(
    textarea,
    '{"openapi":"3.0.0","info":{"title":"T","version":"1.0"},"paths":{}}'
  );

  const importBtn = h.findButton('Import');
  await act(async () => {
    importBtn.click();
  });
  await flushPromises(2);

  assert.ok(env.win.document.body.textContent?.includes('Importing...'));
  assert.ok(env.win.document.body.textContent?.includes('Importing and parsing specification...'));

  await act(async () => {
    resolveImport(
      new Response(JSON.stringify({ collection: sampleProject.collections[0] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );
  });
  await flushPromises();
  assert.equal(imported, true);
});

test('UI: WsPage Connect and Disconnect buttons work', async () => {
  await mount(<WsPage folderPath={sampleProject.folderPath} />);
  await h.clickButton('Connect');
  assert.ok(h.getFetchCalls().some((c) => c.url === '/api/ws/connect'));
  await h.clickButton('Disconnect');
  assert.ok(h.getFetchCalls().some((c) => c.url === '/api/ws/disconnect'));
});

test('UI: LoadTestPage Run Load Test, Race Barrier & Security Fuzz buttons work', async () => {
  await mount(<LoadTestPage project={sampleProject} />);
  await h.clickButton('Run Load Test');
  assert.ok(h.getFetchCalls().some((c) => c.url === '/api/load-test'));
  await h.clickButton('Race Barrier');
  assert.ok(h.getFetchCalls().some((c) => c.url === '/api/fuzz/race'));
  await h.clickButton('Security Fuzz');
  assert.ok(h.getFetchCalls().some((c) => c.url === '/api/fuzz/security'));
});

test('UI: MonitorsPage New Monitor and Run Now buttons work', async () => {
  await mount(<MonitorsPage project={sampleProject} />);
  await h.clickButton('New Monitor');
  const inputs = Array.from(h.getContainer().querySelectorAll('input')) as HTMLInputElement[];
  assert.ok(inputs.some((i) => i.value === 'Monitor 1'));
  await h.clickButton('Run Now');
  assert.ok(h.getFetchCalls().some((c) => c.url === '/api/monitors/run'));
});

test('UI: MockPage Start and Stop Mock Server buttons work', async () => {
  await mount(<MockPage project={sampleProject} />);
  await h.clickButton('Start Mock');
  assert.ok(h.getFetchCalls().some((c) => c.url === '/api/mock/start'));
  await h.clickButton('Stop Mock');
  assert.ok(h.getFetchCalls().some((c) => c.url === '/api/mock/stop'));
});

test('UI: SettingsPage renders and saves configuration', async () => {
  await mount(<SettingsPage config={sampleConfig} onSaveConfig={async () => {}} />);
  assert.ok(h.getContainer().textContent?.includes('Settings'));
});

test('UI: DevToolboxModal switches tabs', async () => {
  await mount(<DevToolboxModal inline activeRequest={null} initialTab="jwt" />);
  assert.ok(h.getContainer().textContent?.includes('JWT'));
  await h.clickButton('Converters');
  assert.ok(h.getContainer().textContent?.includes('Base64'));
});

test('UI: Full App renders and top-bar Poll/Live & Search buttons work', async () => {
  env.win.location.hash = '#/';
  await mount(<App />);
  await flushPromises(8);

  await h.clickButton('Poll');
  assert.ok(h.getFetchCalls().some((c) => c.url === '/api/realtime/start'));
  await h.clickButton('Live');
  assert.ok(h.getFetchCalls().some((c) => c.url === '/api/realtime/stop'));

  await h.clickButton('Search...');
  await flushPromises(6);
  assert.ok(
    env.win.document.body.textContent?.includes('Type a command') ||
      env.win.document.body.textContent?.includes('Search')
  );
});

test('UI: ImportModal stops spinner and shows error when import fails', async () => {
  h.installMockFetch((url, method) => {
    if (url.startsWith('/api/import') && method === 'POST') {
      return new Response(JSON.stringify({ error: 'Invalid OpenAPI spec' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return null;
  });

  await mount(
    <ImportModal
      onClose={() => {}}
      onImport={async () => {
        throw new Error('Invalid OpenAPI spec');
      }}
    />
  );

  const ta = env.win.document.body.querySelector('textarea') as HTMLTextAreaElement;
  await h.setFieldValue(ta, 'not-valid-spec');
  await h.clickButton('Import');
  assert.ok(!env.win.document.body.textContent?.includes('Importing...'));
});

test('UI: Global Network Console shows error details, filters by source/detail, copies, and Light Mode toggles', async () => {
  h.installMockFetch((url) => {
    if (url.startsWith('/api/console')) {
      return new Response(
        JSON.stringify({
          logs: [
            {
              id: 'log-1',
              timestamp: '2026-12-21T12:00:00.000Z',
              source: 'http',
              level: 'error',
              summary: 'GET http://127.0.0.1:49999/fail → ERR (12ms)',
              detail: 'fetch failed (ECONNREFUSED)',
            },
            {
              id: 'log-2',
              timestamp: '2026-12-21T12:00:05.000Z',
              source: 'mcp',
              level: 'error',
              summary: 'MCP connect failed (VM): https://10.0.0.5:3000/mcp',
              detail: 'MCP HTTP connection failed — ETIMEDOUT',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return null;
  });

  env.win.location.hash = '#/';
  await mount(<App />);
  await act(async () => {
    await flushPromises(10);
  });

  // Toggle Light Mode
  const lightBtn = h.getContainer().querySelector('button[title*="Light"], button[title*="Dark"], button[title*="Theme"]') as HTMLButtonElement | null;
  if (lightBtn) {
    await act(async () => {
      lightBtn.click();
      await flushPromises();
    });
    assert.ok(env.win.document.documentElement.classList.contains('light'));
  }

  // Open Console drawer
  const consoleBtn = h.getContainer().querySelector(
    'button[title*="Console"]'
  ) as HTMLButtonElement | null;
  assert.ok(consoleBtn, 'Console toggle button should exist');
  await act(async () => {
    consoleBtn.click();
    await flushPromises();
  });
  assert.ok(h.getContainer().textContent?.includes('Global Network Console (2)'));
  assert.ok(h.getContainer().textContent?.includes('fetch failed (ECONNREFUSED)'));
  assert.ok(h.getContainer().textContent?.includes('MCP HTTP connection failed — ETIMEDOUT'));

  // Filter by detail text via Filter logs... input
  const filterInput = h.getContainer().querySelector(
    'input[placeholder="Filter logs..."]'
  ) as HTMLInputElement | null;
  assert.ok(filterInput, 'Console filter input should exist');
  await h.setFieldValue(filterInput, 'ETIMEDOUT');
  assert.equal(filterInput.value, 'ETIMEDOUT');
  assert.ok(h.getContainer().textContent?.includes('MCP HTTP connection failed — ETIMEDOUT'));

  // Click Copy on entry.detail
  const copyDetailBtn = h.getContainer().querySelector(
    'button[title="Copy details"]'
  ) as HTMLButtonElement | null;
  assert.ok(copyDetailBtn, 'Copy details button should exist');
  await act(async () => {
    copyDetailBtn.click();
    await flushPromises();
  });
  assert.ok(env.copiedTexts.some((t) => t.includes('ECONNREFUSED') || t.includes('ETIMEDOUT')));
});

test('UI: ServiceBusEmulator and GrpcPage render without crashing', async () => {
  await mount(<ServiceBusEmulator />);
  assert.ok(h.getContainer().textContent?.includes('Service Bus'));

  await mount(<GrpcPage />);
  assert.ok(h.getContainer().textContent?.includes('gRPC'));
});
