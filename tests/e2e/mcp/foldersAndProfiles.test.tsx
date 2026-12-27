import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test, { after, afterEach, before, beforeEach } from 'node:test';
import { act } from 'react';
import type { McpFolderEnvs, McpServerProfile } from '../../../src/shared/types.js';
import {
  apiJson,
  env,
  flushPromises,
  h,
  installLiveFetch,
  type McpE2eContext,
  mountMcpPage,
  setSelectValue,
  startMcpE2e,
  stopMcpE2e,
} from './mcpHelper.js';

let ctx: McpE2eContext;

before(async () => {
  ctx = await startMcpE2e('devforge-e2e-mcp-folders-');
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

test('Scenarios 5-10: Profiles on disk, CRUD, nested Prod/Auth folders, move/filter, and delete folder via context menu', async () => {
  const serversFile = path.join(ctx.srv.workspaceDir, 'mcp-servers.json');
  const folderEnvsFile = path.join(ctx.srv.workspaceDir, 'mcp-folder-envs.json');

  // Scenario 5: Empty profiles initially on disk
  const initialRes = await apiJson<{ profiles: McpServerProfile[] }>(
    `${ctx.srv.baseUrl}/api/mcp/profiles?folderPath=${encodeURIComponent(ctx.srv.workspaceDir)}`
  );
  assert.deepEqual(initialRes.data.profiles, []);

  await mountMcpPage(ctx.srv.workspaceDir);
  assert.ok(
    h.getContainer().textContent?.includes('MCP Server 1'),
    'Expected starter blank profile when mcp-servers.json is empty'
  );

  // Scenario 6: Create, update, and save new profile
  await h.clickButton('New');
  await flushPromises(4);

  const nameInput = h.getContainer().querySelector('input[placeholder="Server Name"]') as HTMLInputElement;
  assert.ok(nameInput);
  await h.setFieldValue(nameInput, 'Payments MCP');

  const transportSelect = Array.from(h.getContainer().querySelectorAll('select')).find((s) =>
    Array.from(s.options).some((o) => o.value === 'http')
  ) as HTMLSelectElement;
  await setSelectValue(transportSelect, 'http');

  const urlInput = h.getContainer().querySelector('input[placeholder*="https://"]') as HTMLInputElement;
  await h.setFieldValue(urlInput, 'http://127.0.0.1:9999/mcp');

  await h.clickButton('Save');
  await flushPromises(6);

  const fetchProfiles = async () => {
    const r = await fetch(
      `${ctx.srv.baseUrl}/api/mcp/profiles?folderPath=${encodeURIComponent(ctx.srv.workspaceDir)}`
    );
    const d = (await r.json()) as { profiles: McpServerProfile[] };
    return d.profiles;
  };
  const fetchFolderEnvs = async () => {
    const r = await fetch(
      `${ctx.srv.baseUrl}/api/mcp/folder-envs?folderPath=${encodeURIComponent(ctx.srv.workspaceDir)}`
    );
    const d = (await r.json()) as { folderEnvs: McpFolderEnvs[] };
    return d.folderEnvs;
  };

  const diskProfiles = await fetchProfiles();
  assert.equal(diskProfiles.length, 2);
  const savedPayments = diskProfiles.find((p) => p.name === 'Payments MCP');
  assert.ok(savedPayments, 'Expected Payments MCP persisted in mcp-servers.json');
  assert.equal(savedPayments.transport, 'http');
  assert.equal(savedPayments.url, 'http://127.0.0.1:9999/mcp');

  // Scenario 7: Create folder Staging, Prod, and nested Prod/Auth without overwriting other folders
  const newFolderBtn = h
    .getContainer()
    .querySelector('button[title="New Folder / Subfolder (use / for subfolders)"]') as HTMLButtonElement;
  assert.ok(newFolderBtn, 'Expected New Folder button');

  for (const folderName of ['Staging', 'Prod', 'Prod/Auth']) {
    await act(async () => {
      newFolderBtn.click();
      await flushPromises(2);
    });
    const folderInput = h
      .getContainer()
      .querySelector('input[placeholder="Folder or Parent/Subfolder"]') as HTMLInputElement;
    assert.ok(folderInput, 'Expected new folder input');
    await h.setFieldValue(folderInput, folderName);
    await h.clickButton('Add');
    await flushPromises(4);
  }

  const diskEnvs = await fetchFolderEnvs();
  const folderPaths = diskEnvs.map((fe) => fe.folderPath).sort();
  assert.deepEqual(folderPaths, ['Prod', 'Prod/Auth', 'Staging']);

  // Scenario 8: Assign Payments MCP to Prod/Auth folder and Save
  const assignFolderInput = h
    .getContainer()
    .querySelector('input[placeholder="Folder (e.g. Prod/Auth)"]') as HTMLInputElement;
  assert.ok(assignFolderInput);
  await h.setFieldValue(assignFolderInput, 'Prod/Auth');
  await h.clickButton('Save');
  await flushPromises(6);

  const afterAssign = await fetchProfiles();
  assert.equal(afterAssign.find((p) => p.name === 'Payments MCP')?.folderPath, 'Prod/Auth');

  // Verify persistence across remount (Scenario 5 persisted load)
  h.teardownDom();
  h.resetDom();
  installLiveFetch(ctx.srv.baseUrl);
  await mountMcpPage(ctx.srv.workspaceDir);
  assert.ok(h.getContainer().textContent?.includes('Payments MCP'));
  assert.ok(h.getContainer().textContent?.includes('Auth'));
  assert.ok(h.getContainer().textContent?.includes('Staging'));

  // Scenario 9: Filter servers & folders
  const filterInput = h
    .getContainer()
    .querySelector('input[placeholder="Filter MCP servers..."]') as HTMLInputElement;
  assert.ok(filterInput);
  await h.setFieldValue(filterInput, 'Payments');
  const filteredText = h.getContainer().textContent ?? '';
  assert.ok(filteredText.includes('Payments MCP'));
  assert.ok(!filteredText.includes('MCP Server 1'), 'Expected MCP Server 1 to be filtered out');
  await h.setFieldValue(filterInput, '');

  // Scenario 10: Delete Prod folder via Context Menu -> moves Prod/Auth children to root & cleans mcp-folder-envs.json
  const prodFolderBtn = Array.from(h.getContainer().querySelectorAll('button')).find((b) =>
    b.textContent?.includes('Prod') && !b.textContent?.includes('Auth')
  );
  assert.ok(prodFolderBtn, 'Expected Prod folder button');
  const prodRow = prodFolderBtn.parentElement!;
  await act(async () => {
    prodRow.dispatchEvent(
      new env.win.MouseEvent('contextmenu', { bubbles: true, clientX: 40, clientY: 40 })
    );
    await flushPromises(4);
  });

  await h.clickButton('Delete Folder');
  await flushPromises(8);

  const profilesAfterDelete = await fetchProfiles();
  const paymentsAfterDelete = profilesAfterDelete.find((p) => p.name === 'Payments MCP');
  assert.ok(paymentsAfterDelete, 'Expected Payments MCP to still exist at root');
  assert.equal(paymentsAfterDelete.folderPath, undefined);

  const envsAfterDelete = await fetchFolderEnvs();
  assert.deepEqual(
    envsAfterDelete.map((e) => e.folderPath),
    ['Staging'],
    'Expected Prod and Prod/Auth removed from mcp-folder-envs.json while Staging remains'
  );
});
