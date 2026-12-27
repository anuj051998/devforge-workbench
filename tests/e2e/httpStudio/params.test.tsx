import assert from 'node:assert/strict';
import test, { after, afterEach, before, beforeEach } from 'node:test';
import React, { useState } from 'react';
import type { HttpRequestItem } from '../../../src/shared/types.js';
import {
  addDraftRow,
  execLive,
  h,
  type HttpStudioE2eContext,
  installLiveFetch,
  makeRequest,
  mount,
  RequestEditor,
  startHttpStudioE2e,
  stopHttpStudioE2e,
} from './httpStudioHelper.js';

let ctx: HttpStudioE2eContext;

before(async () => {
  ctx = await startHttpStudioE2e('devforge-e2e-http-params-');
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

test('E2E HTTP Studio: Query params UI <-> URL sync and Path params (:userId & {orderId}) auto-population & substitution', async () => {
  let latestReq = makeRequest(ctx.targetBaseUrl, { url: `${ctx.targetBaseUrl}/search` });

  function ParamsHarness() {
    const [reqItem, setReqItem] = useState<HttpRequestItem>(latestReq);
    return (
      <RequestEditor
        request={reqItem}
        isDirty={false}
        isSending={false}
        canSave={false}
        folderPath={ctx.srv.workspaceDir}
        onChange={(u) => {
          latestReq = u;
          setReqItem(u);
        }}
        onSend={() => {}}
        onSave={() => {}}
        onOpenLoadTest={() => {}}
        onPasteCurl={() => {}}
      />
    );
  }

  await mount(<ParamsHarness />);

  // 1) Add query param in Params tab -> URL updates
  const qpKey = h.getContainer().querySelector('input[aria-label="Query Param"]') as HTMLInputElement;
  const qpVal = h.getContainer().querySelector('input[aria-label="Value"]') as HTMLInputElement;
  assert.ok(qpKey && qpVal);
  await h.setFieldValue(qpKey, 'q');
  await h.setFieldValue(qpVal, 'devforge');
  await addDraftRow();
  assert.equal(latestReq.url, `${ctx.targetBaseUrl}/search?q=devforge`);

  // 2) Typing ?page=2&sort=asc in URL bar -> params array updates + Path params :userId & {orderId} auto-populate
  const urlInput = h.getContainer().querySelector('input[aria-label="Request URL"]') as HTMLInputElement;
  await h.setFieldValue(urlInput, `${ctx.targetBaseUrl}/users/:userId/orders/{orderId}?page=2&sort=asc`);
  assert.equal(latestReq.params.length, 2);
  assert.equal(latestReq.params[0].key, 'page');
  assert.equal(latestReq.params[0].value, '2');
  assert.equal(latestReq.params[1].key, 'sort');
  assert.equal(latestReq.params[1].value, 'asc');

  assert.equal(latestReq.pathParams?.length, 2);
  assert.deepEqual(
    latestReq.pathParams?.map((p) => p.key),
    ['userId', 'orderId']
  );

  // Switch to Path Vars tab and fill values
  await h.clickButton('Path Vars');
  const pathValInputs = Array.from(
    h.getContainer().querySelectorAll('input[aria-label="Value"]')
  ) as HTMLInputElement[];
  await h.setFieldValue(pathValInputs[0], 'u-42');
  await h.setFieldValue(pathValInputs[1], 'ord-99');

  // Execute live request and verify path substitution + query params
  const execResp = await execLive(ctx, latestReq);
  const echoed = JSON.parse(execResp.body);
  assert.equal(echoed.pathname, '/users/u-42/orders/ord-99');
  assert.deepEqual(echoed.query, { page: '2', sort: 'asc' });
});
