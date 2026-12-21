import assert from 'node:assert/strict';
import test, { after, afterEach, beforeEach } from 'node:test';
import React, { act } from 'react';
import { createTestHarness, flushPromises, setupDomEnvironment } from './uiTestHelper.js';

const env = setupDomEnvironment();
const h = createTestHarness(env);

const { ToastProvider } = await import('../../src/client/components/ToastProvider.js');
const { ContextMenuProvider, useContextProvider } = await import('../../src/client/components/ContextMenuProvider.js');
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
  assert.ok(h.getContainer().textContent?.includes('Paste'));
  assert.ok(h.getContainer().textContent?.includes('Insert {{$guid}}'));

  await act(async () => {
    env.win.document.dispatchEvent(new env.win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await flushPromises();
  });
  assert.ok(!h.getContainer().textContent?.includes('Insert {{$guid}}'));
});

test('UI: ContextMenuProvider shows Viewer menu with Copy and Select All on readOnly textarea', async () => {
  await mount(
    <ContextMenuProvider>
      <textarea readOnly defaultValue='{"readonly":true}' />
    </ContextMenuProvider>
  );

  const ta = h.getContainer().querySelector('textarea') as HTMLTextAreaElement;
  await act(async () => {
    ta.dispatchEvent(
      new env.win.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 25, clientY: 25 })
    );
    await flushPromises();
  });
  assert.ok(h.getContainer().textContent?.includes('Viewer'));
  assert.ok(h.getContainer().textContent?.includes('Select All'));
});

test('UI: useContextProvider hook attaches custom page/row options declaratively', async () => {
  let triggered = false;
  const DemoRow = () => {
    const { getContextMenuProps } = useContextProvider([
      {
        title: 'Custom Row',
        items: [{ id: 'row-act', label: 'Run Row Action', onClick: () => { triggered = true; } }],
      },
    ]);
    return <div {...getContextMenuProps()}>Right-click me</div>;
  };

  await mount(
    <ContextMenuProvider>
      <DemoRow />
    </ContextMenuProvider>
  );

  const row = Array.from(h.getContainer().querySelectorAll('div')).find(
    (d) => d.textContent === 'Right-click me'
  ) as HTMLElement;
  await act(async () => {
    row.dispatchEvent(
      new env.win.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 25, clientY: 25 })
    );
    await flushPromises();
  });
  assert.ok(h.getContainer().textContent?.includes('Run Row Action'));
  await h.clickButton('Run Row Action');
  assert.equal(triggered, true);
});
