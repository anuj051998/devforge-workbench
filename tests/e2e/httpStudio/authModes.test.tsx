import assert from 'node:assert/strict';
import test, { after, afterEach, before, beforeEach } from 'node:test';
import React, { act, useState } from 'react';
import type { CollectionFolder } from '../../../src/shared/types.js';
import {
  api,
  apiJson,
  env,
  execLive,
  flushPromises,
  FolderEditor,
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
  ctx = await startHttpStudioE2e('devforge-e2e-http-auth-');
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

test('E2E HTTP Studio: Auth modes (none, bearer, basic, apikey header/query) & Folder->Collection->Request inherited auth', async () => {
  const noneResp = await execLive(ctx, makeRequest(ctx.targetBaseUrl, { auth: { type: 'none' } }));
  assert.equal(JSON.parse(noneResp.body).headers.authorization, undefined);

  const bearerResp = await execLive(
    ctx,
    makeRequest(ctx.targetBaseUrl, { auth: { type: 'bearer', bearerToken: 'tok-abc-123' } })
  );
  assert.equal(JSON.parse(bearerResp.body).headers.authorization, 'Bearer tok-abc-123');

  const basicResp = await execLive(
    ctx,
    makeRequest(ctx.targetBaseUrl, {
      auth: { type: 'basic', basicUsername: 'dev', basicPassword: 'secret' },
    })
  );
  const expectedBasic = `Basic ${Buffer.from('dev:secret').toString('base64')}`;
  assert.equal(JSON.parse(basicResp.body).headers.authorization, expectedBasic);

  const apiKeyHeaderResp = await execLive(
    ctx,
    makeRequest(ctx.targetBaseUrl, {
      auth: {
        type: 'apikey',
        apiKeyName: 'X-Api-Key',
        apiKeyValue: 'key-header-99',
        apiKeyIn: 'header',
      },
    })
  );
  assert.equal(JSON.parse(apiKeyHeaderResp.body).headers['x-api-key'], 'key-header-99');

  const apiKeyQueryResp = await execLive(
    ctx,
    makeRequest(ctx.targetBaseUrl, {
      auth: {
        type: 'apikey',
        apiKeyName: 'api_key',
        apiKeyValue: 'key-query-77',
        apiKeyIn: 'query',
      },
    })
  );
  assert.equal(JSON.parse(apiKeyQueryResp.body).query.api_key, 'key-query-77');

  // Inherited auth: Collection (bearer) -> Folder (overrides to bearer) -> Request (inherit)
  const inheritedReq = makeRequest(ctx.targetBaseUrl, {
    id: 'auth-inherit-req',
    auth: { type: 'inherit' },
  });
  const colAuthFolder: CollectionFolder = {
    id: 'auth-folder-1',
    name: 'Auth Folder',
    auth: { type: 'inherit' },
    folders: [],
    requests: [inheritedReq],
  };
  const authCol = makeCollection({
    id: 'auth-col-1',
    name: 'Auth Collection',
    auth: { type: 'bearer', bearerToken: 'collection-bearer-token' },
    folders: [colAuthFolder],
  });
  await apiJson(`${ctx.srv.baseUrl}/api/collections`, {
    method: 'POST',
    body: JSON.stringify({ folderPath: ctx.srv.workspaceDir, collection: authCol }),
  });

  const colInheritedResp = await execLive(ctx, inheritedReq, authCol.id);
  assert.equal(
    JSON.parse(colInheritedResp.body).headers.authorization,
    'Bearer collection-bearer-token'
  );

  function FolderAuthHarness() {
    const [f, setF] = useState<CollectionFolder>(colAuthFolder);
    const [dirty, setDirty] = useState(false);
    return (
      <FolderEditor
        folder={f}
        collectionName={authCol.name}
        isDirty={dirty}
        onChange={(u) => {
          setF(u);
          setDirty(true);
        }}
        onSave={async () => {
          await api.saveCollection(ctx.srv.workspaceDir, { ...authCol, folders: [f] });
          setDirty(false);
        }}
      />
    );
  }
  await mount(<FolderAuthHarness />);
  const select = h.getContainer().querySelector('select') as HTMLSelectElement;
  assert.ok(select);
  await act(async () => {
    select.value = 'bearer';
    select.dispatchEvent(new env.win.Event('change', { bubbles: true }));
    await flushPromises(3);
  });
  const tokenInput = h
    .getContainer()
    .querySelector('input[placeholder="{{API_TOKEN}}"]') as HTMLInputElement;
  await h.setFieldValue(tokenInput, 'folder-override-token');
  await h.clickButton('Save');
  await flushPromises(5);

  const folderInheritedResp = await execLive(ctx, inheritedReq, authCol.id);
  assert.equal(
    JSON.parse(folderInheritedResp.body).headers.authorization,
    'Bearer folder-override-token'
  );
});
