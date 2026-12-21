import assert from 'node:assert/strict';
import test, { after, afterEach, beforeEach } from 'node:test';
import React from 'react';
import { createTestHarness, setupDomEnvironment } from './uiTestHelper.js';

const env = setupDomEnvironment();
const h = createTestHarness(env);

const { ToastProvider } = await import('../../src/client/components/ToastProvider.js');
const { ContextMenuProvider } = await import('../../src/client/components/ContextMenuProvider.js');
const { SvgColorStudio } = await import('../../src/client/tools/svg-color-studio/index.js');
const { TextTransformerLab } = await import('../../src/client/tools/text-transformer/index.js');
const { LogViewerPanel } = await import('../../src/client/tools/log-viewer/index.js');
const { realtimeClient } = await import('../../src/client/realtime.js');

const mount = h.createMount(ToastProvider, ContextMenuProvider);

beforeEach(() => h.resetDom());
afterEach(() => h.teardownDom());
after(() => {
  realtimeClient.destroy();
  env.clearAllTestIntervals();
});

test('UI: SvgColorStudio Format SVG, Minify SVG, JSX/DataURI, Base64, and Color Contrast tabs work', async () => {
  await mount(<SvgColorStudio />);
  assert.ok(h.getContainer().textContent?.includes('SVG, Base64 & Color Studio'));

  await h.clickButton('Minify SVG');
  const svgTextarea = h.getContainer().querySelector('textarea') as HTMLTextAreaElement;
  assert.ok(!svgTextarea.value.includes('\n'), 'Minified SVG should be single-line');

  await h.clickButton('Format SVG');
  assert.ok(svgTextarea.value.includes('\n  <rect'), 'Formatted SVG should be indented');

  await h.clickButton('Copy Data URI');
  assert.ok(env.copiedTexts.some((t) => t.startsWith('data:image/svg+xml')));

  await h.clickButton('Copy React JSX');
  assert.ok(env.copiedTexts.some((t) => t.includes('strokeWidth=')));

  await h.clickButton('Image → Base64');
  assert.ok(h.getContainer().textContent?.includes('Choose Image'));

  await h.clickButton('Color & Contrast');
  assert.ok(h.getContainer().textContent?.includes('WCAG 2.1 Contrast Ratio'));
  assert.ok(h.getContainer().textContent?.includes('PASS'));
  await h.clickButton('Swap');
});

test('UI: TextTransformerLab transforms case, dedupes, generates SQL IN, and copies output', async () => {
  await mount(<TextTransformerLab />);
  assert.ok(h.getContainer().textContent?.includes('String, List & Case Transformer'));

  const textareas = h.getContainer().querySelectorAll('textarea');
  assert.equal(textareas.length, 2);
  assert.ok(textareas[1].value.includes('userId'));

  await h.clickButton('Deduplicate');
  assert.equal(textareas[1].value.split('\n').length, 5);

  await h.clickButton('SQL IN');
  assert.ok(textareas[1].value.startsWith("('user_id'"));

  await h.clickButton('Copy Output');
  assert.ok(env.copiedTexts.some((t) => t.startsWith("('user_id'")));
});

test('UI: LogViewerPanel parses NDJSON + stack traces and filters by log level', async () => {
  await mount(<LogViewerPanel />);
  assert.ok(h.getContainer().textContent?.includes('Log, NDJSON & Stack-Trace Viewer'));
  assert.ok(h.getContainer().textContent?.includes('Parsed Entries (5)'));

  await h.clickButton('ERROR (');
  assert.ok(h.getContainer().textContent?.includes('Parsed Entries (2)'));

  await h.clickButton('ALL (');
  assert.ok(h.getContainer().textContent?.includes('Parsed Entries (5)'));
});
