import assert from 'node:assert/strict';
import test, { after, afterEach, beforeEach } from 'node:test';
import React, { act } from 'react';
import { createTestHarness, flushPromises, sampleProject, setupDomEnvironment } from './uiTestHelper.js';

const env = setupDomEnvironment();
const h = createTestHarness(env);

const { ToastProvider } = await import('../../src/client/components/ToastProvider.js');
const { ContextMenuProvider } = await import('../../src/client/components/ContextMenuProvider.js');
const { McpPage } = await import('../../src/client/tools/mcp/index.js');
const { realtimeClient } = await import('../../src/client/realtime.js');

const mount = h.createMount(ToastProvider, ContextMenuProvider);

beforeEach(() => h.resetDom());
afterEach(() => h.teardownDom());
after(() => {
  realtimeClient.destroy();
  env.clearAllTestIntervals();
});

test('UI: McpPage Built-in MCP Start, Connect, Tabs, and Stop buttons work end-to-end', async () => {
  await mount(<McpPage folderPath={sampleProject.folderPath} project={sampleProject} />);

  assert.ok(h.getContainer().textContent?.includes('DevForgeWorkbench Built-in MCP'));
  assert.ok(h.getContainer().textContent?.includes('STOPPED'));

  await h.clickButton('Start MCP');
  assert.ok(h.getContainer().textContent?.includes('/mcp RUNNING'));
  assert.ok(h.getFetchCalls().some((c) => c.url === '/api/mcp/builtin/start'));

  await h.clickButton('Connect DevForgeWorkbench MCP');
  assert.ok(h.getFetchCalls().some((c) => c.url === '/api/mcp/connect'));
  assert.ok(h.getContainer().textContent?.includes('echo'));

  await h.clickButton('Resources');
  await h.clickButton('Prompts');
  await h.clickButton('Logs');
  await h.clickButton('Tools');

  await h.clickButton('Stop MCP');
  assert.ok(h.getContainer().textContent?.includes('STOPPED'));
  assert.ok(h.getFetchCalls().some((c) => c.url === '/api/mcp/builtin/stop'));
});

test('UI: McpPage New Folder creates folder without moving active server', async () => {
  h.installMockFetch((url, method) => {
    if (url.startsWith('/api/mcp/profiles') && method === 'GET') {
      return new Response(
        JSON.stringify({
          profiles: [
            {
              id: 'srv-a',
              name: 'Server A',
              transport: 'http',
              url: 'http://localhost:3000/mcp',
              folderPath: 'Folder A',
              headers: [],
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return null;
  });

  await mount(<McpPage folderPath={sampleProject.folderPath} project={sampleProject} />);
  assert.ok(h.getContainer().textContent?.includes('Folder A'));
  assert.ok(h.getContainer().textContent?.includes('Server A'));

  const newFolderBtn = h.getContainer().querySelector(
    'button[title*="New Folder"]'
  ) as HTMLButtonElement | null;
  assert.ok(newFolderBtn, 'New Folder button should exist');
  await act(async () => newFolderBtn.click());
  await flushPromises();

  const folderInput = h.getContainer().querySelector(
    'input[placeholder*="Folder or Parent"]'
  ) as HTMLInputElement | null;
  assert.ok(folderInput, 'Folder name input should appear');
  await h.setFieldValue(folderInput, 'Folder B');
  await h.clickButton('Add');

  assert.ok(h.getContainer().textContent?.includes('Folder B'));
  const serverFolderInput = h.getContainer().querySelector(
    'input[placeholder="Folder (e.g. Prod/Auth)"]'
  ) as HTMLInputElement | null;
  assert.equal(serverFolderInput?.value, 'Folder A', 'Active server must remain in Folder A');

  const sslCheckbox = Array.from(h.getContainer().querySelectorAll('label')).find((l) =>
    l.textContent?.includes('Verify SSL certificates')
  )?.querySelector('button[role="checkbox"]') as HTMLButtonElement | null;
  assert.ok(sslCheckbox, 'Verify SSL checkbox should exist for HTTP MCP profiles');
  assert.equal(sslCheckbox.getAttribute('aria-checked'), 'false', 'SSL verification should be disabled by default');

  // Open Folder Environments modal for Folder A
  const folderEnvBtn = h.getContainer().querySelector('button[title*="Folder Environments"]') as HTMLButtonElement | null;
  if (folderEnvBtn) {
    await act(async () => {
      folderEnvBtn.click();
      await flushPromises();
    });
    assert.ok(h.getContainer().textContent?.includes('Folder A'));
  }

  // Delete Folder B using hover Delete Folder button
  const deleteFolderBtn = h.getContainer().querySelector(
    'button[title="Delete Folder Folder B"]'
  ) as HTMLButtonElement | null;
  assert.ok(deleteFolderBtn, 'Delete Folder button should exist');
  await act(async () => {
    deleteFolderBtn.click();
    await flushPromises();
  });
  assert.ok(!h.getContainer().textContent?.includes('Folder B'));
});
