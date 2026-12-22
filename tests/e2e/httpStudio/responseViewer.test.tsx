import assert from 'node:assert/strict';
import test, { after, afterEach, before, beforeEach } from 'node:test';
import React, { useState } from 'react';
import type { ExecuteResponsePayload } from '../../../src/shared/types.js';
import {
  execLive,
  h,
  type HttpStudioE2eContext,
  installLiveFetch,
  makeRequest,
  mount,
  ResponseViewer,
  startHttpStudioE2e,
  stopHttpStudioE2e,
} from './httpStudioHelper.js';

let ctx: HttpStudioE2eContext;

before(async () => {
  ctx = await startHttpStudioE2e('devforge-e2e-http-viewer-');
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

test('E2E HTTP Studio: ResponseViewer tabs (Pretty, Raw, Headers, Sent, Cookies, Tests with pm.test, Pin Baseline & Compare)', async () => {
  const res1 = await execLive(
    ctx,
    makeRequest(ctx.targetBaseUrl, {
      url: `${ctx.targetBaseUrl}/set-cookie`,
      headers: [{ id: 'sh1', key: 'X-Sent-Trace', value: 'trace-1', enabled: true }],
      postResponseScript: `
        pm.test("Status is 200", () => {
          pm.expect(pm.response.code).to.equal(200);
        });
      `,
    })
  );

  const res2 = await execLive(
    ctx,
    makeRequest(ctx.targetBaseUrl, {
      url: `${ctx.targetBaseUrl}/echo?run=2`,
      headers: [{ id: 'sh2', key: 'X-Sent-Trace', value: 'trace-2', enabled: true }],
      postResponseScript: `
        pm.test("Echo returns run=2", () => {
          pm.expect(pm.response.json().query.run).to.equal("2");
        });
      `,
    })
  );

  function ViewerHarness() {
    const [activeResp, setActiveResp] = useState<ExecuteResponsePayload>(res1);
    return (
      <div>
        <button type="button" onClick={() => setActiveResp(res2)}>
          Switch To Res2
        </button>
        <ResponseViewer response={activeResp} isSending={false} />
      </div>
    );
  }

  await mount(<ViewerHarness />);

  let bodyText = h.getContainer().textContent ?? '';
  assert.ok(bodyText.includes('200 OK'));
  assert.ok(bodyText.includes('ms'));

  await h.clickButton('Pin Baseline');
  assert.ok((h.getContainer().textContent ?? '').includes('Baseline Pinned'));

  await h.clickButton('Cookies (1)');
  assert.ok((h.getContainer().textContent ?? '').includes('sid'));
  assert.ok((h.getContainer().textContent ?? '').includes('e2e-cookie-123'));

  await h.clickButton('Tests (1/1)');
  assert.ok((h.getContainer().textContent ?? '').includes('Status is 200'));

  await h.clickButton('Switch To Res2');
  await h.clickButton('Raw');
  assert.ok((h.getContainer().textContent ?? '').includes('"run": "2"'));

  await h.clickButton('Headers');
  assert.ok((h.getContainer().textContent ?? '').includes('application/json'));

  await h.clickButton('Sent');
  assert.ok((h.getContainer().textContent ?? '').includes('X-Sent-Trace'));

  await h.clickButton('Compare');
  bodyText = h.getContainer().textContent ?? '';
  assert.ok(bodyText.includes('Compare current response against:'));
  assert.ok(bodyText.includes('Pinned Baseline'));
});
