import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test, { after, afterEach, before, beforeEach } from 'node:test';
import type { Collection, ProjectData } from '../../../src/shared/types.js';
import {
  apiDelete,
  apiJson,
  h,
  type HttpStudioE2eContext,
  installLiveFetch,
  makeCollection,
  makeRequest,
  startHttpStudioE2e,
  stopHttpStudioE2e,
} from './httpStudioHelper.js';

let ctx: HttpStudioE2eContext;

before(async () => {
  ctx = await startHttpStudioE2e('devforge-e2e-http-crud-');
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

test('E2E HTTP Studio: Collection & Folder CRUD + POST /api/projects/open reload persistence', async () => {
  const crudCol = makeCollection({
    id: 'crud-col-1',
    name: 'CRUD Initial',
    folders: [
      {
        id: 'crud-folder-1',
        name: 'Users',
        folders: [],
        requests: [makeRequest(ctx.targetBaseUrl, { id: 'crud-req-1', name: 'List Users' })],
      },
    ],
  });

  const createRes = await apiJson<{ collection: Collection }>(`${ctx.srv.baseUrl}/api/collections`, {
    method: 'POST',
    body: JSON.stringify({ folderPath: ctx.srv.workspaceDir, collection: crudCol }),
  });
  assert.equal(createRes.status, 200);
  const verifyOpen = await apiJson<{ project: ProjectData }>(`${ctx.srv.baseUrl}/api/projects/open`, {
    method: 'POST',
    body: JSON.stringify({ folderPath: ctx.srv.workspaceDir }),
  });
  assert.ok(verifyOpen.data.project.collections.some((c) => c.id === crudCol.id));

  const updatedCol: Collection = { ...crudCol, name: 'CRUD Renamed' };
  const updateRes = await apiJson<{ collection: Collection }>(
    `${ctx.srv.baseUrl}/api/collections/${crudCol.id}`,
    {
      method: 'PUT',
      body: JSON.stringify({ folderPath: ctx.srv.workspaceDir, collection: updatedCol }),
    }
  );
  assert.equal(updateRes.status, 200);

  const reloadRes = await apiJson<{ project: ProjectData }>(`${ctx.srv.baseUrl}/api/projects/open`, {
    method: 'POST',
    body: JSON.stringify({ folderPath: ctx.srv.workspaceDir }),
  });
  assert.equal(reloadRes.status, 200);
  const found = reloadRes.data.project.collections.find((c) => c.id === crudCol.id);
  assert.ok(found);
  assert.equal(found.name, 'CRUD Renamed');
  assert.equal(found.folders[0].name, 'Users');

  const delRes = await apiDelete<{ ok: boolean }>(
    `${ctx.srv.baseUrl}/api/collections/${crudCol.id}?folderPath=${encodeURIComponent(ctx.srv.workspaceDir)}`
  );
  assert.equal(delRes.status, 200);

  const afterDel = await apiJson<{ project: ProjectData }>(`${ctx.srv.baseUrl}/api/projects/open`, {
    method: 'POST',
    body: JSON.stringify({ folderPath: ctx.srv.workspaceDir }),
  });
  assert.equal(afterDel.data.project.collections.some((c) => c.id === crudCol.id), false);
});
