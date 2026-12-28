import assert from 'node:assert/strict';
import test, { after, afterEach, beforeEach } from 'node:test';
import React from 'react';
import { createTestHarness, setupDomEnvironment } from './uiTestHelper.js';

const env = setupDomEnvironment();
const h = createTestHarness(env);

const { ToastProvider } = await import('../../src/client/components/ToastProvider.js');
const { ContextMenuProvider } = await import('../../src/client/components/ContextMenuProvider.js');
const { ImageColorPickerPanel } = await import('../../src/client/tools/image-color-picker/index.js');
const { rgbToHex, rgbToHsl } = await import('../../src/client/tools/image-color-picker/colorUtils.js');
const { realtimeClient } = await import('../../src/client/realtime.js');

const mount = h.createMount(ToastProvider, ContextMenuProvider);

beforeEach(() => h.resetDom());
afterEach(() => h.teardownDom());
after(() => {
  realtimeClient.destroy();
  env.clearAllTestIntervals();
});

test('colorUtils converts RGB to HEX and HSL', () => {
  assert.equal(rgbToHex(79, 70, 229), '#4F46E5');
  assert.equal(rgbToHsl(255, 0, 0), 'hsl(0, 100%, 50%)');
});

test('UI: ImageColorPickerPanel renders canvas and color inspector', async () => {
  await mount(<ImageColorPickerPanel />);
  const text = h.getContainer().textContent ?? '';
  assert.ok(text.includes('Image Color Picker'));
  assert.ok(text.includes('Selected Color'));
  assert.ok(text.includes('#4F46E5'));
});
