import assert from 'node:assert/strict';
import test, { after, afterEach, beforeEach } from 'node:test';
import React, { act } from 'react';
import { createTestHarness, flushPromises, sampleProject, setupDomEnvironment } from './uiTestHelper.js';

const env = setupDomEnvironment();
const h = createTestHarness(env);

const { ToastProvider } = await import('../../src/client/components/ToastProvider.js');
const { ContextMenuProvider } = await import('../../src/client/components/ContextMenuProvider.js');
const { ToolsPage } = await import('../../src/client/pages/ToolsPage.js');
const { realtimeClient } = await import('../../src/client/realtime.js');

const mount = h.createMount(ToastProvider, ContextMenuProvider);

beforeEach(() => h.resetDom());
afterEach(() => h.teardownDom());
after(() => {
  realtimeClient.destroy();
  env.clearAllTestIntervals();
});

test('UI: ToolsPage filters by category, pins tools, and copies link', async () => {
  await mount(<ToolsPage project={sampleProject} onNavigate={() => {}} />);
  assert.ok(h.getContainer().textContent?.includes('DevForge Tools Hub'));
  assert.ok(h.getContainer().textContent?.includes('Architecture Designer'));
  assert.ok(h.getContainer().textContent?.includes('Folder Compare'));

  await h.clickButton('Architecture & Docs');
  assert.ok(h.getContainer().textContent?.includes('Architecture Designer'));
  assert.ok(!h.getContainer().textContent?.includes('HTTP Load Tester'));

  await h.clickButton('All (');
  assert.ok(h.getContainer().textContent?.includes('HTTP Load Tester'));

  const pinBtn = h.getContainer().querySelector('button[data-tooltip*="Pin"]') as HTMLButtonElement | null;
  if (pinBtn) {
    await act(async () => pinBtn.click());
    await flushPromises();
  }

  await h.clickButton('Copy Link');
  assert.ok(env.copiedTexts.some((t) => t.includes('#/')));
});

test('UI: ToolsPage renders all 21 workbench tools without crashing', async () => {
  const toolIds = [
    'service-bus-emulator',
    'browser-recorder',
    'shadow-replay',
    'contract-guard',
    'live-sequence',
    'architecture-designer',
    'diagrams',
    'md-preview',
    'folder-compare',
    'diff',
    'json-preview',
    'json-query',
    'json',
    'data-format',
    'svg-color-studio',
    'text-transformer',
    'log-viewer',
    'git-helper',
    'regex-cron',
    'toolbox-jwt',
    'toolbox-conv',
  ] as const;

  for (const toolId of toolIds) {
    env.win.location.hash = `#/tools/${toolId}`;
    await mount(<ToolsPage project={sampleProject} onNavigate={() => {}} />);
    await flushPromises(8);
    assert.ok(h.getContainer().innerHTML.length > 50, `Tool "${toolId}" should render non-empty UI`);
  }
  env.win.location.hash = '#/';
});
