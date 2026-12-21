import assert from 'node:assert/strict';
import test, { after, afterEach, beforeEach } from 'node:test';
import React from 'react';
import { createTestHarness, setupDomEnvironment } from './uiTestHelper.js';

const env = setupDomEnvironment();
const h = createTestHarness(env);

const { ToastProvider } = await import('../../src/client/components/ToastProvider.js');
const { ContextMenuProvider } = await import('../../src/client/components/ContextMenuProvider.js');
const { LoadingSpinner } = await import('../../src/client/components/shared/LoadingSpinner.js');
const { realtimeClient } = await import('../../src/client/realtime.js');
const { HomePage } = await import('../../src/client/pages/HomePage.js');
const { AboutPage } = await import('../../src/client/pages/AboutPage.js');

const mount = h.createMount(ToastProvider, ContextMenuProvider);

beforeEach(() => h.resetDom());
afterEach(() => h.teardownDom());
after(() => {
  realtimeClient.destroy();
  env.clearAllTestIntervals();
});

test('UI: LoadingSpinner renders inline and overlay modes', async () => {
  await mount(<LoadingSpinner label="Loading tools..." />);
  assert.ok(h.getContainer().textContent?.includes('Loading tools...'));

  await mount(<LoadingSpinner overlay label="Opening modal..." />);
  assert.ok(h.getContainer().textContent?.includes('Opening modal...'));
  assert.ok(h.getContainer().querySelector('.fixed.inset-0'));
});

test('UI: RealtimeClient defaults to polling and upgrades/downgrades on demand', async () => {
  await realtimeClient.disableLiveSocket();
  assert.equal(realtimeClient.isLiveEnabled(), false);

  await realtimeClient.enableLiveSocket();
  assert.equal(realtimeClient.isLiveEnabled(), true);
  assert.ok(h.getFetchCalls().some((c) => c.url === '/api/realtime/start' && c.method === 'POST'));

  await realtimeClient.disableLiveSocket();
  assert.equal(realtimeClient.isLiveEnabled(), false);
  assert.ok(h.getFetchCalls().some((c) => c.url === '/api/realtime/stop' && c.method === 'POST'));
});

test('UI: HomePage renders and all 4 CTA buttons + Copy button work', async () => {
  const navigated: string[] = [];
  await mount(<HomePage onNavigate={(p) => navigated.push(p)} />);

  assert.ok(h.getContainer().textContent?.includes('DevForge Workbench'));
  await h.clickButton('Open HTTP Studio');
  await h.clickButton('Explore All 30 Tools');
  await h.clickButton('Architecture Designer');
  await h.clickButton('Service Bus Emulator');

  assert.deepEqual(navigated, [
    'http',
    'tools',
    'tools/architecture-designer',
    'tools/service-bus-emulator',
  ]);

  await h.clickButton('Copy');
  assert.ok(env.copiedTexts.some((t) => t.includes('npx devforge-workbench init')));
});

test('UI: AboutPage renders packages & tools and navigates via buttons', async () => {
  const navigated: string[] = [];
  await mount(<AboutPage onNavigate={(p) => navigated.push(p)} />);
  assert.ok(h.getContainer().textContent?.includes('DevForge Workbench'));
  assert.ok(h.getContainer().textContent?.includes('Fastify'));

  const openBtn = Array.from(h.getContainer().querySelectorAll('button')).find((b) =>
    b.textContent?.includes('HTTP')
  );
  if (openBtn) {
    openBtn.click();
    assert.ok(navigated.length >= 1);
  }
});
