import assert from 'node:assert/strict';
import test, { after, afterEach, beforeEach } from 'node:test';
import React from 'react';
import { createTestHarness, setupDomEnvironment } from './uiTestHelper.js';

const env = setupDomEnvironment();
const h = createTestHarness(env);

const { ToastProvider } = await import('../../src/client/components/ToastProvider.js');
const { ContextMenuProvider } = await import('../../src/client/components/ContextMenuProvider.js');
const { TimezoneConverterPanel } = await import('../../src/client/tools/timezone-converter/index.js');
const { parseTimestampInput, formatInTimeZone } = await import('../../src/client/tools/timezone-converter/timezoneUtils.js');
const { realtimeClient } = await import('../../src/client/realtime.js');

const mount = h.createMount(ToastProvider, ContextMenuProvider);

beforeEach(() => h.resetDom());
afterEach(() => h.teardownDom());
after(() => {
  realtimeClient.destroy();
  env.clearAllTestIntervals();
});

test('timezoneUtils parses Unix seconds/ms and formats in target timezones', () => {
  const d = parseTimestampInput('1735360000');
  assert.ok(d);
  assert.equal(d.toISOString(), '2024-12-28T04:26:40.000Z');
  const ist = formatInTimeZone(d, 'Asia/Kolkata');
  assert.ok(ist.includes('Dec 28, 2024'));
});

test('UI: TimezoneConverterPanel renders multi-timezone grid', async () => {
  await mount(<TimezoneConverterPanel />);
  const text = h.getContainer().textContent ?? '';
  assert.ok(text.includes('Timezone & Timestamp Converter'));
  assert.ok(text.includes('India (IST)'));
  assert.ok(text.includes('New York (ET)'));
});
