import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test, { after, afterEach, before, beforeEach } from 'node:test';
import React, { useState } from 'react';
import type { Collection } from '../../../src/shared/types.js';
import {
  addDraftRow,
  api,
  apiJson,
  CollectionEditor,
  execLive,
  flushPromises,
  h,
  type HttpStudioE2eContext,
  installLiveFetch,
  makeCollection,
  makeRequest,
  mount,
  startHttpStudioE2e,
  stopHttpStudioE2e,
} from './httpStudioHelper.js';

let ctx: HttpStudioE2eContext;

before(async () => {
  ctx = await startHttpStudioE2e('devforge-e2e-http-env-');
});

beforeEach(() => {
  h.resetDom();
  installLiveFetch(ctx.srv.baseUrl);
});

afterEach(() => {
  h.teardownDom();
});

after(async () => {
  await stopHttpStudioE2e(ctx);
});

test('E2E HTTP Studio: Collection-scoped environments (+ New Env, clone keys, Save, {{VAR}} execute, Delete Env)', async () => {
  const envCol = makeCollection({
    id: 'col-scoped-env-1',
    name: 'Scoped Env Collection',
    requests: [
      makeRequest(ctx.targetBaseUrl, {
        id: 'env-req-1',
        url: '{{BASE_URL}}/env-check',
        headers: [{ id: 'eh1', key: 'Authorization', value: 'Bearer {{TOKEN}}', enabled: true }],
      }),
    ],
  });

  await apiJson(`${ctx.srv.baseUrl}/api/collections`, {
    method: 'POST',
    body: JSON.stringify({ folderPath: ctx.srv.workspaceDir, collection: envCol }),
  });

  let latestCol = envCol;
  function EnvColHarness() {
    const [c, setC] = useState<Collection>(envCol);
    const [dirty, setDirty] = useState(false);
    return (
      <CollectionEditor
        collection={c}
        folderPath={ctx.srv.workspaceDir}
        isDirty={dirty}
        onChange={(u) => {
          latestCol = u;
          setC(u);
          setDirty(true);
        }}
        onSave={async () => {
          await api.saveCollection(ctx.srv.workspaceDir, c);
          setDirty(false);
        }}
      />
    );
  }

  await mount(<EnvColHarness />);
  await h.clickButton('Environments & Vars');

  // Click "+ New Env" -> creates Env 1
  await h.clickButton('New Env');
  assert.equal(latestCol.environments?.length, 1);
  assert.equal(latestCol.environments?.[0].name, 'Env 1');

  // Add BASE_URL & TOKEN to Env 1 via draft row
  const key1 = h.getContainer().querySelector('input[aria-label="Env Variable"]') as HTMLInputElement;
  const val1 = h.getContainer().querySelector('input[aria-label="Value"]') as HTMLInputElement;
  await h.setFieldValue(key1, 'BASE_URL');
  await h.setFieldValue(val1, ctx.targetBaseUrl);
  await addDraftRow();

  const key2 = h.getContainer().querySelectorAll('input[aria-label="Env Variable"]')[1] as HTMLInputElement;
  const val2 = h.getContainer().querySelectorAll('input[aria-label="Value"]')[1] as HTMLInputElement;
  await h.setFieldValue(key2, 'TOKEN');
  await h.setFieldValue(val2, 'env1-secret');
  await addDraftRow();

  // Click "+ New Env" -> Env 2 auto-selected with cloned keys & empty values
  await h.clickButton('New Env');
  assert.equal(latestCol.environments?.length, 2);
  const env2 = latestCol.environments![1];
  assert.equal(env2.name, 'Env 2');
  assert.equal(latestCol.activeEnvironmentId, env2.id);
  assert.deepEqual(
    env2.variables.map((v) => ({ key: v.key, value: v.value })),
    [
      { key: 'BASE_URL', value: '' },
      { key: 'TOKEN', value: '' },
    ]
  );

  // Update Env 2 values & Save (PUT /api/collections/:id)
  const valInputs2 = Array.from(
    h.getContainer().querySelectorAll('input[aria-label="Value"]')
  ) as HTMLInputElement[];
  await h.setFieldValue(valInputs2[0], ctx.targetBaseUrl);
  await h.setFieldValue(valInputs2[1], 'env2-live-token');
  await h.clickButton('Save');
  await flushPromises(5);

  // Verify {{VAR}} interpolation in live /api/execute
  const execResp = await execLive(ctx, envCol.requests[0], envCol.id);
  const echoed = JSON.parse(execResp.body);
  assert.equal(echoed.pathname, '/env-check');
  assert.equal(echoed.headers.authorization, 'Bearer env2-live-token');

  // Delete Env 2 & Save -> verify removal on disk
  await h.clickButton('Delete Env');
  assert.equal(latestCol.environments?.length, 1);
  await h.clickButton('Save');
  await flushPromises(5);

  const reloadRes = await apiJson<{ project: ProjectData }>(`${ctx.srv.baseUrl}/api/projects/open`, {
    method: 'POST',
    body: JSON.stringify({ folderPath: ctx.srv.workspaceDir }),
  });
  const diskCol = reloadRes.data.project.collections.find((c) => c.id === envCol.id)!;
  assert.equal(diskCol.environments?.length, 1);
  assert.equal(diskCol.environments?.[0].name, 'Env 1');
});
