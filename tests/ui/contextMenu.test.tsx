import assert from 'node:assert/strict';
import test, { after, afterEach, beforeEach } from 'node:test';
import React, { act } from 'react';
import { createTestHarness, flushPromises, setupDomEnvironment } from './uiTestHelper.js';

const env = setupDomEnvironment();
const h = createTestHarness(env);

const { ToastProvider } = await import('../../src/client/components/ToastProvider.js');
const { ContextMenuProvider } = await import('../../src/client/components/ContextMenuProvider.js');
const { realtimeClient } = await import('../../src/client/realtime.js');

const mount = h.createMount(ToastProvider, ContextMenuProvider);

beforeEach(() => h.resetDom());
afterEach(() => h.teardownDom());
after(() => {
  realtimeClient.destroy();
  env.clearAllTestIntervals();
});

test('UI: ContextMenuProvider opens Editor menu on input and Action menu on button', async () => {
  await mount(
    <ContextMenuProvider
      handlers={{
        onNewRequest: () => {},
        onOpenCommandPalette: () => {},
        onOpenFindReplace: () => {},
        onOpenDevToolbox: () => {},
        onNavigate: () => {},
        onSendJsonToTools: () => {},
      }}
    >
      <div>
        <input type="text" defaultValue='{"a":1}' aria-label="Test input" />
        <button type="button">Trigger Me</button>
      </div>
    </ContextMenuProvider>
  );

  const inp = h.getContainer().querySelector('input') as HTMLInputElement;
  await act(async () => {
    inp.dispatchEvent(
      new env.win.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 20 })
    );
  });
  await flushPromises();
  assert.ok(h.getContainer().textContent?.includes('Format JSON'));
  assert.ok(h.getContainer().textContent?.includes('Insert {{$guid}}'));

  const btn = h.findButton('Trigger Me');
  await act(async () => {
    btn.dispatchEvent(
      new env.win.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 30, clientY: 30 })
    );
  });
  await flushPromises();
  assert.ok(h.getContainer().textContent?.includes('Copy Label'));
});

test('UI: ContextMenuProvider opens on CodeMirror .cm-content and closes on Escape', async () => {
  await mount(
    <ContextMenuProvider>
      <div className="cm-editor">
        <div className="cm-content" contentEditable suppressContentEditableWarning>
          {'{"hello":"world"}'}
        </div>
      </div>
    </ContextMenuProvider>
  );

  const cmContent = h.getContainer().querySelector('.cm-content') as HTMLElement;
  await act(async () => {
    cmContent.dispatchEvent(
      new env.win.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 25, clientY: 25 })
    );
    await flushPromises();
  });
  assert.ok(h.getContainer().textContent?.includes('Editor'));

  await act(async () => {
    env.win.document.dispatchEvent(new env.win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await flushPromises();
  });
  assert.ok(!h.getContainer().textContent?.includes('Insert {{$guid}}'));
});
