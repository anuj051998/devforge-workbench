import assert from 'node:assert/strict';
import test, { after, afterEach, beforeEach } from 'node:test';
import React, { act } from 'react';
import { createTestHarness, flushPromises, setupDomEnvironment } from './uiTestHelper.js';

const env = setupDomEnvironment();
const h = createTestHarness(env);

const { ToastProvider } = await import('../../src/client/components/ToastProvider.js');
const { ContextMenuProvider } = await import('../../src/client/components/ContextMenuProvider.js');
const { realtimeClient } = await import('../../src/client/realtime.js');
const {
  useAsyncAction,
  useClipboard,
  useDebouncedValue,
  useElapsedTimer,
  useEscapeKey,
} = await import('../../src/client/hooks/index.js');

const mount = h.createMount(ToastProvider, ContextMenuProvider);

beforeEach(() => h.resetDom());
afterEach(() => h.teardownDom());
after(() => {
  realtimeClient.destroy();
  env.clearAllTestIntervals();
});

test('UI: useClipboard, useAsyncAction, useElapsedTimer, useDebouncedValue, and useEscapeKey work', async () => {
  let escaped = false;
  const Demo = () => {
    const { copy, isCopied } = useClipboard(500);
    const { loading, error, run } = useAsyncAction();
    const { formattedSeconds } = useElapsedTimer(true, 20);
    const [raw, setRaw] = React.useState('a');
    const debounced = useDebouncedValue(raw, 20);
    useEscapeKey(true, () => {
      escaped = true;
    });

    return (
      <div>
        <button type="button" onClick={() => void copy('hello-clip', { key: 'k1', toastMessage: 'Copied!' })}>
          {isCopied('k1') ? 'Copied State' : 'Copy Now'}
        </button>
        <button
          type="button"
          onClick={() =>
            void run(async () => {
              throw new Error('Boom error');
            })
          }
        >
          Trigger Fail
        </button>
        <button type="button" onClick={() => setRaw('updated')}>
          Update Value
        </button>
        <span data-testid="err">{error}</span>
        <span data-testid="loading">{String(loading)}</span>
        <span data-testid="timer">{formattedSeconds}</span>
        <span data-testid="debounced">{debounced}</span>
      </div>
    );
  };

  await mount(<Demo />);
  await h.clickButton('Copy Now');
  assert.ok(env.copiedTexts.includes('hello-clip'));
  assert.ok(h.getContainer().textContent?.includes('Copied State'));

  await h.clickButton('Trigger Fail');
  assert.ok(h.getContainer().textContent?.includes('Boom error'));

  await h.clickButton('Update Value');
  await act(async () => {
    await flushPromises(4);
  });
  assert.ok(h.getContainer().textContent?.includes('updated'));

  await act(async () => {
    env.win.document.dispatchEvent(new env.win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await flushPromises();
  });
  assert.equal(escaped, true);
});
