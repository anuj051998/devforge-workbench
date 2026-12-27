import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test, { after, afterEach, before, beforeEach } from 'node:test';
import { act } from 'react';
import type { McpServerProfile } from '../../../src/shared/types.js';
import {
  apiJson,
  createUnreachablePort,
  env,
  flushPromises,
  getFreePort,
  h,
  installLiveFetch,
  type McpE2eContext,
  mountMcpPage,
  setSelectValue,
  startDummyOnFreePort,
  startMcpE2e,
  stopMcpE2e,
  waitForSelector,
  waitForText,
} from './mcpHelper.js';

let ctx: McpE2eContext;

before(async () => {
  ctx = await startMcpE2e('devforge-e2e-mcp-dummy-');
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

test('Scenarios 1-4: Dummy MCP status, custom port start/stop, UI Demo & Stop buttons, and error on stopped server', async () => {
  // Scenario 1: Initial status is stopped
  const initialStatus = await apiJson<{ running: boolean; port: number; url: string }>(
    `${ctx.srv.baseUrl}/api/mcp/dummy/status`
  );
  assert.equal(initialStatus.status, 200);
  assert.equal(initialStatus.data.running, false);

  // Scenario 2: Start Dummy MCP on a custom free port, verify status, then stop
  const customPort = await getFreePort();
  const startedCustom = await apiJson<{ running: boolean; port: number; url: string }>(
    `${ctx.srv.baseUrl}/api/mcp/dummy/start`,
    { method: 'POST', body: JSON.stringify({ port: customPort }) }
  );
  assert.equal(startedCustom.status, 200);
  assert.equal(startedCustom.data.running, true);
  assert.equal(startedCustom.data.port, customPort);
  assert.equal(startedCustom.data.url, `http://127.0.0.1:${customPort}/mcp`);

  const stoppedCustom = await apiJson<{ running: boolean }>(
    `${ctx.srv.baseUrl}/api/mcp/dummy/stop`,
    { method: 'POST', body: '{}' }
  );
  assert.equal(stoppedCustom.status, 200);
  assert.equal(stoppedCustom.data.running, false);

  // Scenario 3: UI Demo button starts Dummy MCP on :4312, connects, and shows Stop button
  await mountMcpPage(ctx.srv.workspaceDir);
  await h.clickButton('Demo');
  const textAfterDemo = await waitForText('Connected: DevForgeWorkbench Dummy MCP (1.0.0)');
  assert.ok(
    textAfterDemo.includes('Connected: DevForgeWorkbench Dummy MCP (1.0.0)'),
    `Expected connected banner after Demo click, got: ${textAfterDemo.slice(0, 300)}`
  );
  const stopBtn = h.findButton('Stop');
  assert.ok(stopBtn, 'Expected Stop button when Dummy MCP is running');

  // Disconnect first, then click Stop button
  await h.clickButton('Disconnect');
  await h.clickButton('Stop');
  await flushPromises(8);

  const statusAfterStop = await apiJson<{ running: boolean }>(
    `${ctx.srv.baseUrl}/api/mcp/dummy/status`
  );
  assert.equal(statusAfterStop.data.running, false);

  // Scenario 4: Error when connecting to stopped Dummy MCP server
  await h.clickButton('Connect');
  await flushPromises(10);
  const errEl = h.getContainer().querySelector('.text-rose-300');
  assert.ok(errEl?.textContent?.trim(), 'Expected error banner when connecting to stopped Dummy MCP');
});

test('Scenarios 15-18: Connect, Disconnect, Restart, and HTTP unreachable error', async () => {
  const dummy = await startDummyOnFreePort(ctx.srv.baseUrl);
  const profile: McpServerProfile = {
    id: crypto.randomUUID(),
    name: 'Dummy Free Port',
    transport: 'http',
    url: dummy.url,
    headers: [],
  };
  await apiJson(`${ctx.srv.baseUrl}/api/mcp/profiles`, {
    method: 'PUT',
    body: JSON.stringify({ folderPath: ctx.srv.workspaceDir, profiles: [profile] }),
  });

  await mountMcpPage(ctx.srv.workspaceDir);

  // Scenario 15: Connect
  await h.clickButton('Connect');
  await flushPromises(12);
  let text = h.getContainer().textContent ?? '';
  assert.ok(text.includes('Connected: DevForgeWorkbench Dummy MCP (1.0.0)'));
  assert.ok(text.includes('Tools (3)'));
  assert.ok(text.includes('Resources (2)'));
  assert.ok(text.includes('Prompts (1)'));

  // Scenario 17: Restart
  await h.clickButton('Restart');
  await flushPromises(12);
  text = h.getContainer().textContent ?? '';
  assert.ok(text.includes('Connected: DevForgeWorkbench Dummy MCP (1.0.0)'));

  // Scenario 16: Disconnect
  await h.clickButton('Disconnect');
  await flushPromises(6);
  text = h.getContainer().textContent ?? '';
  assert.ok(
    text.includes('Configure a Stdio or Streamable HTTP/SSE MCP server above and click Connect.'),
    'Expected disconnected empty state after Disconnect'
  );

  // Scenario 18: HTTP unreachable error
  const deadPort = await createUnreachablePort();
  const urlInput = h.getContainer().querySelector('input[placeholder*="https://"]') as HTMLInputElement;
  assert.ok(urlInput, 'Expected HTTP URL input');
  await h.setFieldValue(urlInput, `http://127.0.0.1:${deadPort}/mcp`);
  await h.clickButton('Connect');
  await flushPromises(12);
  const errBanner = h.getContainer().querySelector('.text-rose-300');
  assert.ok(errBanner?.textContent?.trim(), 'Expected error banner for unreachable HTTP MCP URL');
});

test('Scenario 19: Stdio transport with temp .mjs MCP script, stdio error case, and validateSsl checkbox', async () => {
  // Create a tiny real stdio MCP server script in temp workspace
  const scriptPath = path.join(ctx.srv.tmpRoot, 'tiny-stdio-mcp.mjs');
  const sdkServerPath = path
    .resolve('node_modules/@modelcontextprotocol/sdk/dist/esm/server/mcp.js')
    .replace(/\\/g, '/');
  const sdkStdioPath = path
    .resolve('node_modules/@modelcontextprotocol/sdk/dist/esm/server/stdio.js')
    .replace(/\\/g, '/');
  const zodPath = path.resolve('node_modules/zod/index.js').replace(/\\/g, '/');

  await fs.writeFile(
    scriptPath,
    `import { pathToFileURL } from 'node:url';
const { McpServer } = await import(pathToFileURL(${JSON.stringify(sdkServerPath)}).href);
const { StdioServerTransport } = await import(pathToFileURL(${JSON.stringify(sdkStdioPath)}).href);
const z = await import(pathToFileURL(${JSON.stringify(zodPath)}).href);

const server = new McpServer({ name: 'Tiny Stdio MCP', version: '0.1.0' });
server.registerTool(
  'ping_stdio',
  { description: 'Ping over stdio', inputSchema: { text: z.z.string() } },
  async ({ text }) => ({ content: [{ type: 'text', text: JSON.stringify({ pong: text }) }] })
);
const transport = new StdioServerTransport();
await server.connect(transport);
`,
    'utf8'
  );

  const stdioProfile: McpServerProfile = {
    id: crypto.randomUUID(),
    name: 'Tiny Stdio Server',
    transport: 'stdio',
    command: 'node',
    args: `"${scriptPath}"`,
    cwd: ctx.srv.tmpRoot,
    env: [],
  };
  await apiJson(`${ctx.srv.baseUrl}/api/mcp/profiles`, {
    method: 'PUT',
    body: JSON.stringify({ folderPath: ctx.srv.workspaceDir, profiles: [stdioProfile] }),
  });

  await mountMcpPage(ctx.srv.workspaceDir);
  await h.clickButton('Connect');
  const containerText = await waitForText('Connected: Tiny Stdio MCP (0.1.0)', 8000);
  assert.ok(
    containerText.includes('Connected: Tiny Stdio MCP (0.1.0)'),
    `Expected Stdio MCP to connect, got: ${containerText.slice(0, 400)}`
  );
  assert.ok(containerText.includes('ping_stdio'), 'Expected ping_stdio tool to be listed');

  // Disconnect stdio server cleanly
  await h.clickButton('Disconnect');
  await flushPromises(6);

  // Stdio error case: point to a non-existent .mjs script
  const argsInput = h.getContainer().querySelector(
    'input[placeholder*="Args"]'
  ) as HTMLInputElement;
  assert.ok(argsInput, 'Expected Stdio Args input');
  await h.setFieldValue(argsInput, path.join(ctx.srv.tmpRoot, 'does-not-exist.mjs'));
  await h.clickButton('Connect');
  const stdioErr = await waitForSelector('.text-rose-300', 8000);
  assert.ok(stdioErr?.textContent?.trim(), 'Expected error banner for failing stdio script');

  // Switch transport to HTTP and test validateSsl checkbox persistence
  const transportSelect = Array.from(h.getContainer().querySelectorAll('select')).find((s) =>
    Array.from(s.options).some((o) => o.value === 'http')
  ) as HTMLSelectElement;
  assert.ok(transportSelect, 'Expected transport select');
  await setSelectValue(transportSelect, 'http');

  const sslCheckbox = h
    .getContainer()
    .querySelector('button[role="checkbox"]') as HTMLButtonElement;
  assert.ok(sslCheckbox, 'Expected Verify SSL certificates checkbox');
  assert.equal(sslCheckbox.getAttribute('aria-checked'), 'false');

  await act(async () => {
    sslCheckbox.click();
    await flushPromises(3);
  });
  assert.equal(sslCheckbox.getAttribute('aria-checked'), 'true');

  await h.clickButton('Save');
  await flushPromises(6);

  const saved = await apiJson<{ profiles: McpServerProfile[] }>(
    `${ctx.srv.baseUrl}/api/mcp/profiles?folderPath=${encodeURIComponent(ctx.srv.workspaceDir)}`
  );
  assert.equal(saved.data.profiles[0]?.validateSsl, true);
});
