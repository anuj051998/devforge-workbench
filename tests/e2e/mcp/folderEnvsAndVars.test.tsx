import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import test, { after, afterEach, before, beforeEach } from 'node:test';
import { act } from 'react';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import * as z from 'zod';
import type { McpFolderEnvs, McpServerProfile } from '../../../src/shared/types.js';
import {
  apiJson,
  env,
  flushPromises,
  getFreePort,
  h,
  installLiveFetch,
  type McpE2eContext,
  mountMcpPage,
  setSelectValue,
  startMcpE2e,
  stopMcpE2e,
  waitForText,
} from './mcpHelper.js';

let ctx: McpE2eContext;

before(async () => {
  ctx = await startMcpE2e('devforge-e2e-mcp-envs-');
});

beforeEach(() => {
  h.resetDom();
  installLiveFetch(ctx.srv.baseUrl);
});

afterEach(() => {
  h.teardownDom();
});

after(async () => {
  await stopMcpE2e(ctx);
});

test('Scenarios 11-13: GET/PUT /api/mcp/folder-envs, ScopedEnvManager key-cloning, rename, switch, delete', async () => {
  const folderEnvsFile = path.join(ctx.srv.workspaceDir, 'mcp-folder-envs.json');

  // Scenario 11: Empty initially, PUT persists to disk, GET returns persisted
  const emptyRes = await apiJson<{ folderEnvs: McpFolderEnvs[] }>(
    `${ctx.srv.baseUrl}/api/mcp/folder-envs?folderPath=${encodeURIComponent(ctx.srv.workspaceDir)}`
  );
  assert.deepEqual(emptyRes.data.folderEnvs, []);

  const seededProfile: McpServerProfile = {
    id: crypto.randomUUID(),
    name: 'Auth Service MCP',
    transport: 'http',
    url: 'http://127.0.0.1:4000/mcp',
    folderPath: 'Prod/Auth',
    headers: [],
  };
  await apiJson(`${ctx.srv.baseUrl}/api/mcp/profiles`, {
    method: 'PUT',
    body: JSON.stringify({ folderPath: ctx.srv.workspaceDir, profiles: [seededProfile] }),
  });

  await mountMcpPage(ctx.srv.workspaceDir);

  // Open Folder Environments modal via "Envs" button
  await h.clickButton('Envs');
  await flushPromises(4);
  assert.ok(
    env.win.document.body.textContent?.includes('Folder Environments — Prod/Auth'),
    'Expected Folder Environments modal for Prod/Auth'
  );

  // Scenario 12: Click "+ New Env" -> creates "Env 1"
  await h.clickButton('New Env');
  await flushPromises(4);
  const envNameInput = env.win.document.body.querySelector(
    'input[aria-label="Environment name"]'
  ) as HTMLInputElement;
  assert.ok(envNameInput);
  assert.equal(envNameInput.value, 'Env 1');

  // Add key API_TOKEN with value secret-1 in Env 1
  const keyInput = env.win.document.body.querySelector(
    'input[placeholder="ENV_KEY"]'
  ) as HTMLInputElement;
  const valInput = env.win.document.body.querySelector(
    'input[placeholder="Value"]'
  ) as HTMLInputElement;
  assert.ok(keyInput && valInput);
  await h.setFieldValue(keyInput, 'API_TOKEN');
  await h.setFieldValue(valInput, 'secret-1');
  await act(async () => {
    valInput.dispatchEvent(new env.win.FocusEvent('focusout', { bubbles: true, relatedTarget: null }));
    await flushPromises(4);
  });

  // Click "+ New Env" again -> creates "Env 2" cloning API_TOKEN with empty value
  await h.clickButton('New Env');
  await flushPromises(4);
  const envNameInput2 = env.win.document.body.querySelector(
    'input[aria-label="Environment name"]'
  ) as HTMLInputElement;
  assert.equal(envNameInput2.value, 'Env 2');

  const clonedKeyInputs = Array.from(
    env.win.document.body.querySelectorAll('input[placeholder="ENV_KEY"]')
  ) as HTMLInputElement[];
  const clonedValInputs = Array.from(
    env.win.document.body.querySelectorAll('input[placeholder="Value"]')
  ) as HTMLInputElement[];
  assert.equal(clonedKeyInputs[0]?.value, 'API_TOKEN');
  assert.equal(clonedValInputs[0]?.value, '', 'Expected cloned key value to be empty in Env 2');

  // Scenario 13: Rename Env 2 -> Staging
  await h.setFieldValue(envNameInput2, 'Staging');
  await flushPromises(4);

  const fetchFolderEnvs = async () => {
    const r = await fetch(
      `${ctx.srv.baseUrl}/api/mcp/folder-envs?folderPath=${encodeURIComponent(ctx.srv.workspaceDir)}`
    );
    const d = (await r.json()) as { folderEnvs: McpFolderEnvs[] };
    return d.folderEnvs;
  };

  let diskEnvs = await fetchFolderEnvs();
  const authCfg = diskEnvs.find((fe) => fe.folderPath === 'Prod/Auth');
  assert.ok(authCfg);
  assert.equal(authCfg.environments.length, 2);
  assert.equal(authCfg.environments[1]?.name, 'Staging');
  assert.equal(authCfg.environments[1]?.variables[0]?.key, 'API_TOKEN');
  assert.equal(authCfg.environments[1]?.variables[0]?.value, '');

  // Switch active env back to Env 1 using the folder env selector in the main toolbar
  await h.clickButton('Done');
  await flushPromises(3);

  const folderEnvSelect = h
    .getContainer()
    .querySelector('select[aria-label="Environment for Prod/Auth"]') as HTMLSelectElement;
  assert.ok(folderEnvSelect);
  await setSelectValue(folderEnvSelect, authCfg.environments[0].id);
  await flushPromises(4);

  diskEnvs = await fetchFolderEnvs();
  assert.equal(
    diskEnvs.find((fe) => fe.folderPath === 'Prod/Auth')?.activeEnvironmentId,
    authCfg.environments[0].id
  );

  // Reopen modal and delete Env 1
  await h.clickButton('Envs');
  await flushPromises(4);
  await h.clickButton('Delete Env');
  await flushPromises(4);

  diskEnvs = await fetchFolderEnvs();
  const afterDelete = diskEnvs.find((fe) => fe.folderPath === 'Prod/Auth');
  assert.equal(afterDelete?.environments.length, 1);
  assert.equal(afterDelete?.environments[0]?.name, 'Staging');
});

test('Scenario 14: Parent-to-child folder env inheritance and {{VAR}} interpolation in URL, headers, and tool args', async () => {
  const capturedHeaders: Array<Record<string, string | string[] | undefined>> = [];
  const capturedToolArgs: Array<{ message: string }> = [];
  const transports = new Map<string, StreamableHTTPServerTransport>();

  const targetPort = await getFreePort();
  const targetServer = http.createServer(async (req, res) => {
    const parsedUrl = new URL(req.url ?? '/', `http://127.0.0.1:${targetPort}`);
    if (parsedUrl.pathname !== '/custom-mcp') {
      res.writeHead(404).end();
      return;
    }
    capturedHeaders.push({ ...req.headers });
    const sidHeader = req.headers['mcp-session-id'];
    const sid = Array.isArray(sidHeader) ? sidHeader[0] : sidHeader;

    let body: unknown;
    if (req.method === 'POST') {
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(chunk as Buffer);
      const raw = Buffer.concat(chunks).toString('utf8');
      if (raw.trim()) body = JSON.parse(raw);
    }

    let transport = sid ? transports.get(sid) : undefined;
    if (!transport) {
      transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => randomUUID(),
        onsessioninitialized: (id) => transports.set(id, transport!),
      });
      const mcp = new McpServer({ name: 'Vars Capture MCP', version: '1.0.0' });
      mcp.registerTool(
        'capture_echo',
        {
          description: 'Capture interpolated args',
          inputSchema: { message: z.string() },
        },
        async ({ message }) => {
          capturedToolArgs.push({ message });
          return { content: [{ type: 'text', text: JSON.stringify({ echoed: message }) }] };
        }
      );
      await mcp.connect(transport);
    }
    await transport.handleRequest(req, res, body);
  });

  await new Promise<void>((resolve) => targetServer.listen(targetPort, '127.0.0.1', resolve));

  try {
    // Seed parent folder "Prod" and child folder "Prod/Auth" envs
    const folderEnvs: McpFolderEnvs[] = [
      {
        folderPath: 'Prod',
        activeEnvironmentId: 'env-prod',
        environments: [
          {
            id: 'env-prod',
            name: 'Prod Base',
            variables: [
              { id: 'v1', key: 'MCP_PORT', value: String(targetPort), enabled: true },
              { id: 'v2', key: 'AUTH_ROLE', value: 'parent-role', enabled: true },
              { id: 'v3', key: 'USER_NAME', value: 'Alice', enabled: true },
            ],
          },
        ],
      },
      {
        folderPath: 'Prod/Auth',
        activeEnvironmentId: 'env-auth',
        environments: [
          {
            id: 'env-auth',
            name: 'Auth Override',
            variables: [
              { id: 'v4', key: 'MCP_PATH', value: 'custom-mcp', enabled: true },
              { id: 'v5', key: 'AUTH_ROLE', value: 'child-admin', enabled: true },
              { id: 'v6', key: 'API_TOKEN', value: 'tok-xyz-999', enabled: true },
            ],
          },
        ],
      },
    ];
    await apiJson(`${ctx.srv.baseUrl}/api/mcp/folder-envs`, {
      method: 'PUT',
      body: JSON.stringify({ folderPath: ctx.srv.workspaceDir, folderEnvs }),
    });

    const profile: McpServerProfile = {
      id: crypto.randomUUID(),
      name: 'Inherited Vars MCP',
      transport: 'http',
      folderPath: 'Prod/Auth',
      url: 'http://127.0.0.1:{{MCP_PORT}}/{{MCP_PATH}}',
      headers: [
        { id: 'h1', key: 'X-Api-Token', value: '{{API_TOKEN}}', enabled: true },
        { id: 'h2', key: 'X-Role', value: '{{AUTH_ROLE}}', enabled: true },
      ],
    };
    await apiJson(`${ctx.srv.baseUrl}/api/mcp/profiles`, {
      method: 'PUT',
      body: JSON.stringify({ folderPath: ctx.srv.workspaceDir, profiles: [profile] }),
    });

    await mountMcpPage(ctx.srv.workspaceDir);
    await h.clickButton('Connect');
    const connectedText = await waitForText('Connected: Vars Capture MCP', 8000);
    assert.ok(connectedText.includes('Connected: Vars Capture MCP'));

    // Verify headers received by target MCP server were interpolated from parent + child
    assert.ok(capturedHeaders.length > 0, 'Expected HTTP requests to target MCP server');
    assert.equal(capturedHeaders[0]['x-api-token'], 'tok-xyz-999');
    assert.equal(
      capturedHeaders[0]['x-role'],
      'child-admin',
      'Expected child folder env to override parent AUTH_ROLE'
    );

    // Switch to Raw JSON and pass {{USER_NAME}} from parent Prod folder
    await h.clickButton('Raw JSON');
    const argsTextarea = h.getContainer().querySelector('textarea') as HTMLTextAreaElement;
    assert.ok(argsTextarea);
    await h.setFieldValue(argsTextarea, '{"message": "hello {{USER_NAME}}"}');

    await h.clickButton('Run Tool');
    const resultText = await waitForText('hello Alice', 5000);
    assert.ok(resultText.includes('hello Alice'));
    assert.deepEqual(capturedToolArgs, [{ message: 'hello Alice' }]);

    await h.clickButton('Disconnect');
    await flushPromises(4);
  } finally {
    for (const t of transports.values()) {
      await t.close().catch(() => {});
    }
    targetServer.closeAllConnections?.();
    await new Promise<void>((resolve) => targetServer.close(() => resolve()));
  }
});
