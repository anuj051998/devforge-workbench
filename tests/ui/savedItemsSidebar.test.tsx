import assert from 'node:assert/strict';
import test, { after, afterEach, beforeEach } from 'node:test';
import React, { act } from 'react';
import { createTestHarness, flushPromises, setupDomEnvironment } from './uiTestHelper.js';

const env = setupDomEnvironment();
const h = createTestHarness(env);

const { ToastProvider } = await import('../../src/client/components/ToastProvider.js');
const { ContextMenuProvider } = await import('../../src/client/components/ContextMenuProvider.js');
const { SavedItemsSidebar } = await import('../../src/client/components/shared/SavedItemsSidebar.js');
const { realtimeClient } = await import('../../src/client/realtime.js');

const mount = h.createMount(ToastProvider, ContextMenuProvider);

beforeEach(() => h.resetDom());
afterEach(() => h.teardownDom());
after(() => {
  realtimeClient.destroy();
  env.clearAllTestIntervals();
});

test('UI: SavedItemsSidebar supports folders, multi-select, move, copy, and bulk delete', async () => {
  const originalFetch = globalThis.fetch;
  let savedOrgPayload: unknown = null;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.startsWith('/api/tool-history/session') && (!init?.method || init.method === 'GET')) {
      return new Response(JSON.stringify({ session: savedOrgPayload }), { status: 200 });
    }
    if (url === '/api/tool-history/session' && init?.method === 'PUT') {
      const body = JSON.parse(String(init.body)) as { session: unknown };
      savedOrgPayload = body.session;
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }
    return new Response(JSON.stringify({}), { status: 200 });
  }) as typeof fetch;

  try {
    const deleted: string[] = [];
    const duplicated: string[] = [];
    const items = [
      { id: 'item-1', name: 'Alpha Preset', subtitle: 'SQL' },
      { id: 'item-2', name: 'Beta Preset', subtitle: 'JSON' },
    ];

    await mount(
      <SavedItemsSidebar
        title="Presets"
        folderScope="test-presets"
        items={items}
        onSelect={() => {}}
        onDuplicate={(it) => {
          duplicated.push(it.id);
        }}
        onDelete={(id) => {
          deleted.push(id);
        }}
      />
    );
    await flushPromises();

    // 1. Add a folder
    await h.clickButton('Folder');
    const folderInput = h.getContainer().querySelector('input[placeholder="Folder name..."]') as HTMLInputElement | null;
    assert.ok(folderInput);
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        globalThis.HTMLInputElement.prototype,
        'value'
      )?.set;
      setter?.call(folderInput, 'Production');
      folderInput.dispatchEvent(new Event('input', { bubbles: true }));
      folderInput.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await flushPromises();
    await h.clickButton('Add');
    assert.ok(h.getContainer().textContent?.includes('Production'));

    // 2. Multi-select both items and move to Production
    await h.clickButton('Select');
    await h.clickButton('Select All');
    assert.ok(h.getContainer().textContent?.includes('2 selected'));

    const selectEl = h.getContainer().querySelector('select[aria-label="Target folder"]') as HTMLSelectElement | null;
    assert.ok(selectEl);
    const prodOption = Array.from(selectEl.options).find((o) => o.text === 'Production');
    assert.ok(prodOption);
    await act(async () => {
      selectEl.value = prodOption.value;
      selectEl.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await flushPromises();
    await h.clickButton('Move');
    assert.ok(savedOrgPayload !== null);

    // 3. Add a nested subfolder inside Production
    const subBtn = h.getContainer().querySelector('button[title="Add Subfolder"]') as HTMLButtonElement | null;
    assert.ok(subBtn);
    await act(async () => {
      subBtn.click();
    });
    await flushPromises();
    const subInput = h.getContainer().querySelector('input[placeholder="Subfolder name..."]') as HTMLInputElement | null;
    assert.ok(subInput);
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        globalThis.HTMLInputElement.prototype,
        'value'
      )?.set;
      setter?.call(subInput, 'Staging');
      subInput.dispatchEvent(new Event('input', { bubbles: true }));
      subInput.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await flushPromises();
    await h.clickButton('Add');
    assert.ok(h.getContainer().textContent?.includes('Staging'));

    // 4. Ctrl+C and Ctrl+V keyboard copy/paste
    const sidebarFocusable = h.getContainer().querySelector('[tabindex="0"]') as HTMLElement | null;
    assert.ok(sidebarFocusable);
    await act(async () => {
      sidebarFocusable.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'c', ctrlKey: true, bubbles: true })
      );
      sidebarFocusable.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'v', ctrlKey: true, bubbles: true })
      );
    });
    await flushPromises();
    assert.equal(duplicated.length, 2);

    // 5. Copy selected items (calls onDuplicate for each)
    await h.clickButton('Copy');
    assert.deepEqual(duplicated, ['item-1', 'item-2', 'item-1', 'item-2']);

    // 6. Bulk delete selected items
    await h.clickButton('Delete');
    assert.deepEqual(deleted, ['item-1', 'item-2']);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
