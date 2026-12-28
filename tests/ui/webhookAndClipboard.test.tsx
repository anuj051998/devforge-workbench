import assert from 'node:assert/strict';
import test, { after, afterEach, beforeEach } from 'node:test';
import React, { act } from 'react';
import { createTestHarness, setupDomEnvironment } from './uiTestHelper.js';

const env = setupDomEnvironment();
const h = createTestHarness(env);

const { ToastProvider } = await import('../../src/client/components/ToastProvider.js');
const { ContextMenuProvider } = await import('../../src/client/components/ContextMenuProvider.js');
const { detectClipboardPayload } = await import('../../src/client/components/clipboardDetectorUtils.js');
const { CommandPalette } = await import('../../src/client/components/CommandPalette.js');
const { ImageCompressorPanel } = await import('../../src/client/tools/image-compressor/index.js');
const { CollapsibleSidePanel } = await import('../../src/client/components/shared/CollapsibleSidePanel.js');
const { JsonPreviewPanel } = await import('../../src/client/tools/json-preview/index.js');
const { QrStudioPanel } = await import('../../src/client/tools/qr-studio/index.js');
const { realtimeClient } = await import('../../src/client/realtime.js');

const mount = h.createMount(ToastProvider, ContextMenuProvider);

beforeEach(() => h.resetDom());
afterEach(() => h.teardownDom());
after(() => {
  realtimeClient.destroy();
  env.clearAllTestIntervals();
});

test('detectClipboardPayload identifies JWT, SVG, cURL, and JSON', () => {
  const jwt =
    'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U';
  const jwtMatch = detectClipboardPayload(jwt);
  assert.equal(jwtMatch?.kind, 'jwt');
  assert.equal(jwtMatch?.tab, 'toolbox-jwt');

  const svgMatch = detectClipboardPayload('<svg viewBox="0 0 24 24"><path d="M0 0h24v24H0z"/></svg>');
  assert.equal(svgMatch?.kind, 'svg');
  assert.equal(svgMatch?.tab, 'svg-color-studio');
  assert.ok(svgMatch?.svgDataUri?.startsWith('data:image/svg+xml;charset=utf-8,'));

  const curlMatch = detectClipboardPayload('curl -X POST https://api.example.com/v1/items');
  assert.equal(curlMatch?.kind, 'curl');
  assert.equal(curlMatch?.tab, 'har-curl-analyzer');

  const jsonMatch = detectClipboardPayload('{"hello":"world","count":42}');
  assert.equal(jsonMatch?.kind, 'json');
  assert.equal(jsonMatch?.tab, 'json');

  assert.equal(detectClipboardPayload('just some plain text'), null);

  const colorMatch = detectClipboardPayload('#4F46E5');
  assert.equal(colorMatch?.kind, 'color');
  assert.equal(colorMatch?.tab, 'svg-color-studio');

  const tsMatch = detectClipboardPayload('1735360000');
  assert.equal(tsMatch?.kind, 'timestamp');
  assert.equal(tsMatch?.tab, 'toolbox-conv');
  assert.ok(tsMatch?.previewText?.includes('UTC'));
});

test('UI: CommandPalette finds tools like SVG and Webhook by keyword', async () => {
  const project = {
    folderPath: '/tmp/test',
    name: 'Test Project',
    collections: [],
    environments: [],
    activeEnvironmentId: null,
    variables: [],
    settings: { timeoutMs: 5000, verifySsl: false, followRedirects: true },
  };

  await mount(
    <CommandPalette
      project={project}
      onClose={() => {}}
      onNavigate={() => {}}
      onSelectRequest={() => {}}
    />
  );

  const input = document.querySelector<HTMLInputElement>(
    'input[placeholder="Search requests, pages, or tools..."]'
  );
  assert.ok(input);

  await h.setFieldValue(input, 'svg');
  assert.ok(document.body.textContent?.includes('SVG, Base64 & Color'));

  await h.setFieldValue(input, 'webhook');
  assert.ok(document.body.textContent?.includes('Webhook & Callback Catcher'));

  await h.setFieldValue(input, 'token');
  assert.ok(document.body.textContent?.includes('JWT Decoder'));

  await h.setFieldValue(input, 'decode token');
  assert.ok(document.body.textContent?.includes('JWT Decoder'));

  await h.setFieldValue(input, 'compress image');
  assert.ok(document.body.textContent?.includes('Image Size Reducer'));

  await h.setFieldValue(input, 'qr');
  assert.ok(document.body.textContent?.includes('QR Code Studio'));
});

test('UI: QrStudioPanel renders generator and decoder controls', async () => {
  await mount(<QrStudioPanel />);
  const text = h.getContainer().textContent ?? '';
  assert.ok(text.includes('QR Code Studio'));
  assert.ok(text.includes('Download PNG'));
  assert.ok(text.includes('Download SVG'));
});

test('UI: ImageCompressorPanel renders dropzone and compression controls', async () => {
  await mount(<ImageCompressorPanel />);
  const text = h.getContainer().textContent ?? '';
  assert.ok(text.includes('Image Size Reducer'));
  assert.ok(text.includes('Drop images here or click to browse'));
  assert.ok(text.includes('Target 100 KB'));
});

test('UI: JsonPreviewPanel switches between Tree View and Node Graph', async () => {
  await mount(<JsonPreviewPanel />);
  assert.ok(h.getContainer().textContent?.includes('Tree View'));
  await h.clickButton('Node Graph');
  assert.ok(h.getContainer().textContent?.includes('nodes'));
});

test('UI: CollapsibleSidePanel auto-collapses on outside click unless pinned', async () => {
  await mount(
    <div>
      <CollapsibleSidePanel title="Saved Items">
        <div>Sidebar Body</div>
      </CollapsibleSidePanel>
      <button type="button">Outside Area</button>
    </div>
  );
  assert.ok(h.getContainer().textContent?.includes('Sidebar Body'));

  // Clicking outside when unpinned collapses the sidebar
  const outsideBtn = Array.from(document.querySelectorAll('button')).find((b) =>
    b.textContent?.includes('Outside Area')
  );
  assert.ok(outsideBtn);
  await act(async () => {
    outsideBtn.dispatchEvent(new env.win.MouseEvent('mousedown', { bubbles: true }));
  });
  assert.ok(!h.getContainer().textContent?.includes('Sidebar Body'));

  // Expand and pin, then click outside -> stays open
  const expandBtn = document.querySelector<HTMLButtonElement>('button[aria-label="Expand Saved Items"]');
  assert.ok(expandBtn);
  await act(async () => {
    expandBtn.click();
  });
  assert.ok(h.getContainer().textContent?.includes('Sidebar Body'));

  const pinBtn = document.querySelector<HTMLButtonElement>('button[aria-label="Pin Saved Items"]');
  assert.ok(pinBtn);
  await act(async () => {
    pinBtn.click();
  });
  await act(async () => {
    outsideBtn.dispatchEvent(new env.win.MouseEvent('mousedown', { bubbles: true }));
  });
  assert.ok(h.getContainer().textContent?.includes('Sidebar Body'));
});
