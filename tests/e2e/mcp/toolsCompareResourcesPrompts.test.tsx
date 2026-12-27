import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test, { after, afterEach, before, beforeEach } from 'node:test';
import { act } from 'react';
import type { McpServerProfile } from '../../../src/shared/types.js';
import {
  apiJson,
  env,
  flushPromises,
  h,
  installLiveFetch,
  type McpE2eContext,
  mountMcpPage,
  setSelectValue,
  startAndConnectDemo,
  startMcpE2e,
  stopMcpE2e,
  waitForSelector,
  waitForText,
} from './mcpHelper.js';

let ctx: McpE2eContext;

before(async () => {
  ctx = await startMcpE2e('devforge-e2e-mcp-tools-');
});

beforeEach(() => {
  h.resetDom();
  installLiveFetch(ctx.srv.baseUrl);
});

afterEach(async () => {
  h.teardownDom();
  await apiJson(`${ctx.srv.baseUrl}/api/mcp/dummy/stop`, {
    method: 'POST',
    body: '{}',
  }).catch(() => { });
});

after(async () => {
  await stopMcpE2e(ctx);
});

test('Scenarios 20-24: Execute echo & add (Form & Raw JSON), unwrapMcpPayload, savedToolArgs, error states, and Pin Baseline & Compare', async () => {
  await startAndConnectDemo(ctx.srv);

  // Scenario 20 & 21: Execute `echo` via Form (Schema) mode
  const formInput = h
    .getContainer()
    .querySelector('input[placeholder*="Message to echo"], input[type="text"]') as HTMLInputElement;
  // Find the SchemaForm input inside the tool runner (not sidebar filter)
  const toolRunnerInputs = Array.from(
    h.getContainer().querySelectorAll('input')
  ).filter((el) => el.placeholder !== 'Filter MCP servers...' && el.placeholder !== 'Filter tools...' && el.placeholder !== 'Server Name' && el.placeholder !== 'Folder (e.g. Prod/Auth)' && !el.placeholder.includes('https://'));
  const messageInput = toolRunnerInputs[0] as HTMLInputElement;
  assert.ok(messageInput, 'Expected SchemaForm input for echo.message');
  await h.setFieldValue(messageInput, 'hello-form');

  await h.clickButton('Run Tool');
  const echoResultText = await waitForText('hello-form', 5000);
  assert.ok(echoResultText.includes('hello-form'));
  // unwrapMcpPayload unwraps JSON text into { echo, timestamp }, so "echo": "hello-form" is rendered directly
  assert.ok(echoResultText.includes('timestamp'), 'Expected unwrapped JSON payload with timestamp');

  // Scenario 20 & 21: Switch to `add` tool, run via Raw JSON, verify non-JSON text stays raw
  await h.clickButton('add');
  await flushPromises(3);
  await h.clickButton('Raw JSON');
  await flushPromises(2);

  const rawTextarea = h.getContainer().querySelector('textarea') as HTMLTextAreaElement;
  assert.ok(rawTextarea, 'Expected Raw JSON textarea');
  await h.setFieldValue(rawTextarea, '{"a": 2, "b": 3}');
  await h.clickButton('Run Tool');
  const addResultText = await waitForText('2 + 3 = 5', 5000);
  assert.ok(addResultText.includes('2 + 3 = 5'));

  // Scenario 22: savedToolArgs persistence across tool switches & reload
  await h.clickButton('echo');
  await flushPromises(3);
  const echoTextareaAfterSwitch = h.getContainer().querySelector('textarea') as HTMLTextAreaElement;
  assert.ok(
    echoTextareaAfterSwitch.value.includes('hello-form'),
    `Expected savedToolArgs for echo to persist across tool switch, got: ${echoTextareaAfterSwitch.value}`
  );

  // Verify savedToolArgs persisted in SQLite and survives remount
  const profRes = await fetch(
    `${ctx.srv.baseUrl}/api/mcp/profiles?folderPath=${encodeURIComponent(ctx.srv.workspaceDir)}`
  );
  const { profiles: diskProfiles } = (await profRes.json()) as { profiles: McpServerProfile[] };
  assert.ok(diskProfiles[0]?.savedToolArgs?.echo?.includes('hello-form'));
  assert.ok(diskProfiles[0]?.savedToolArgs?.add?.includes('"a": 2'));

  // Remount McpPage and reconnect to verify savedToolArgs loads from disk
  h.teardownDom();
  h.resetDom();
  installLiveFetch(ctx.srv.baseUrl);
  await mountMcpPage(ctx.srv.workspaceDir);
  await h.clickButton('Connect');
  await waitForText('Connected: DevForgeWorkbench Dummy MCP', 5000);
  await h.clickButton('Raw JSON');
  const reloadedTextarea = h.getContainer().querySelector('textarea') as HTMLTextAreaElement;
  assert.ok(reloadedTextarea.value.includes('hello-form'));

  // Scenario 23: Invalid JSON error state in UI + bad sessionId error from API
  await h.setFieldValue(reloadedTextarea, '{invalid json');
  await h.clickButton('Run Tool');
  const errEl = await waitForSelector('.text-rose-300', 5000);
  assert.ok(errEl?.textContent?.trim(), 'Expected error banner on invalid JSON tool args');

  const badSessionRes = await apiJson<{ error: string }>(`${ctx.srv.baseUrl}/api/mcp/call-tool`, {
    method: 'POST',
    body: JSON.stringify({
      folderPath: ctx.srv.workspaceDir,
      sessionId: 'non-existent-session',
      name: 'echo',
      argsJson: '{"message":"x"}',
    }),
  });
  assert.equal(badSessionRes.status, 400);
  assert.ok(badSessionRes.data.error);

  // Scenario 24: Pin Baseline & Compare (Identical vs Different + DiffViewer toggle + Hide Compare)
  await h.clickButton('add');
  await flushPromises(2);
  const addTextarea = h.getContainer().querySelector('textarea') as HTMLTextAreaElement;
  await h.setFieldValue(addTextarea, '{"a": 2, "b": 3}');
  await h.clickButton('Run Tool');
  await waitForText('2 + 3 = 5', 5000);

  await h.clickButton('Pin Baseline');
  await flushPromises(2);

  // Run identical `add` call and compare
  await h.clickButton('Run Tool');
  await waitForText('Compare vs add', 5000);
  await h.clickButton('Compare vs add');
  await flushPromises(3);
  const identicalText = h.getContainer().textContent ?? '';
  assert.ok(identicalText.includes('Identical'), 'Expected Identical badge');
  assert.ok(
    identicalText.includes('No differences — payloads are identical.'),
    'Expected identical emptyMessage in DiffViewer'
  );

  // Now switch to `echo`, run with "alpha", Pin Baseline, then run with "beta" -> Exact Field Differences
  await h.clickButton('Hide Compare');
  await h.clickButton('echo');
  await flushPromises(2);
  const echoTa = h.getContainer().querySelector('textarea') as HTMLTextAreaElement;
  await h.setFieldValue(echoTa, '{"message": "alpha"}');
  await h.clickButton('Run Tool');
  await waitForText('alpha', 5000);
  await h.clickButton('Pin Baseline');
  await flushPromises(2);

  await h.setFieldValue(echoTa, '{"message": "beta"}');
  await h.clickButton('Run Tool');
  await waitForText('Compare vs echo', 5000);
  await h.clickButton('Compare vs echo');
  await flushPromises(3);

  const diffText = h.getContainer().textContent ?? '';
  assert.ok(diffText.includes('Exact Field Differences'), 'Expected Exact Field Differences section');
  assert.ok(diffText.includes('changed'), 'Expected changed badge');

  // Toggle DiffViewer Side-by-Side / Unified
  await h.clickButton('Side-by-Side');
  await flushPromises(2);
  await h.clickButton('Unified');
  await flushPromises(2);
  await h.clickButton('Hide Compare');
  await flushPromises(2);
  assert.ok(!(h.getContainer().textContent ?? '').includes('Exact Field Differences'));
});

test('Scenarios 25-29: Resources, Prompts, Load Test, and Logs & Stderr filter/refresh/clear', async () => {
  await startAndConnectDemo(ctx.srv);

  // Scenario 27: Run Load Test on Tools tab
  const numberInputs = Array.from(
    h.getContainer().querySelectorAll('input[type="number"]')
  ) as HTMLInputElement[];
  assert.equal(numberInputs.length, 2, 'Expected Concurrency and Calls number inputs');
  await h.setFieldValue(numberInputs[0], '2');
  await h.setFieldValue(numberInputs[1], '6');

  // Ensure echo has valid JSON args before load test
  await h.clickButton('Raw JSON');
  const echoTa = h.getContainer().querySelector('textarea') as HTMLTextAreaElement;
  await h.setFieldValue(echoTa, '{"message": "load"}');

  await h.clickButton('Run Load Test');
  const ltText = await waitForText('6/6 OK', 8000);
  assert.ok(ltText.includes('6/6 OK'));
  assert.ok(ltText.includes('calls/s'));
  assert.ok(ltText.includes('p95'));
  assert.ok(ltText.includes('p99'));

  // Scenario 25: Resources filter & read
  await h.clickButton('Resources (2)');
  await flushPromises(3);
  const resFilter = h
    .getContainer()
    .querySelector('input[placeholder="Filter resources..."]') as HTMLInputElement;
  assert.ok(resFilter);
  await h.setFieldValue(resFilter, 'config');
  assert.ok(h.getContainer().textContent?.includes('demo-config'));
  assert.ok(!h.getContainer().textContent?.includes('demo-readme'));

  await h.clickButton('demo-config');
  const configText = await waitForText('local-dummy', 5000);
  assert.ok(configText.includes('local-dummy'));

  await h.setFieldValue(resFilter, '');
  await h.clickButton('demo-readme');
  const readmeText = await waitForText('DevForgeWorkbench Built-in Dummy MCP Server', 5000);
  assert.ok(readmeText.includes('DevForgeWorkbench Built-in Dummy MCP Server'));

  // Scenario 26: Prompts filter & render
  await h.clickButton('Prompts (1)');
  await flushPromises(3);
  const promptFilter = h
    .getContainer()
    .querySelector('input[placeholder="Filter prompts..."]') as HTMLInputElement;
  assert.ok(promptFilter);
  await h.setFieldValue(promptFilter, 'summarize');
  assert.ok(h.getContainer().textContent?.includes('summarize_api'));

  const promptTa = h
    .getContainer()
    .querySelector('textarea[placeholder*="Prompt arguments JSON"]') as HTMLTextAreaElement;
  assert.ok(promptTa);
  await h.setFieldValue(promptTa, '{"endpoint": "/users"}');
  await h.clickButton('summarize_api');
  const promptOut = await waitForText('/users', 5000);
  assert.ok(promptOut.includes('Summarize the request/response contract'));

  // Scenario 28 & 29: Logs & Stderr filter by level, text filter, Refresh, Clear
  const logsTabBtn = Array.from(h.getContainer().querySelectorAll('button')).find((b) =>
    b.textContent?.startsWith('Logs & Stderr')
  );
  assert.ok(logsTabBtn, 'Expected Logs & Stderr tab');
  await act(async () => {
    logsTabBtn.click();
    await flushPromises(5);
  });

  await h.clickButton('Refresh');
  await flushPromises(4);

  const logLevelSelect = Array.from(h.getContainer().querySelectorAll('select')).find((s) =>
    Array.from(s.options).some((o) => o.value === 'rpc')
  ) as HTMLSelectElement;
  assert.ok(logLevelSelect, 'Expected log level select');
  await setSelectValue(logLevelSelect, 'info');
  assert.ok(h.getContainer().textContent?.includes('[info]'));
  await setSelectValue(logLevelSelect, 'all');

  const logFilterInput = h
    .getContainer()
    .querySelector('input[placeholder="Filter logs..."]') as HTMLInputElement;
  assert.ok(logFilterInput);
  await h.setFieldValue(logFilterInput, 'Connected');
  assert.ok(h.getContainer().textContent?.includes('Connected'));
  await h.setFieldValue(logFilterInput, '');

  await h.clickButton('Clear');
  await flushPromises(3);
  assert.ok(
    h.getContainer().textContent?.includes('Logs & Stderr (0)'),
    'Expected logs count to reset to 0 after Clear'
  );
});
