import assert from 'node:assert/strict';
import test, { after, afterEach, before, beforeEach } from 'node:test';
import React, { useState } from 'react';
import type { HttpRequestItem } from '../../../src/shared/types.js';
import {
  execLive,
  h,
  type HttpStudioE2eContext,
  installLiveFetch,
  makeRequest,
  mount,
  RequestEditor,
  selectAppOption,
  startHttpStudioE2e,
  stopHttpStudioE2e,
} from './httpStudioHelper.js';

let ctx: HttpStudioE2eContext;

before(async () => {
  ctx = await startHttpStudioE2e('devforge-e2e-http-body-');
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

test('E2E HTTP Studio: Body modes (none, json + validation/beautify, raw, urlencoded, formdata, graphql)', async () => {
  let latestReq = makeRequest(ctx.targetBaseUrl, {
    method: 'POST',
    url: `${ctx.targetBaseUrl}/body-test`,
    body: { mode: 'json', raw: '{"a":1,"b":2}' },
  });

  function BodyUiHarness() {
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

  await mount(<BodyUiHarness />);
  await h.clickButton('Body');
  assert.ok((h.getContainer().textContent ?? '').includes('Valid JSON'));

  await h.clickButton('Beautify JSON');
  assert.equal(latestReq.body.raw, '{\n  "a": 1,\n  "b": 2\n}');

  latestReq = makeRequest(ctx.targetBaseUrl, {
    method: 'POST',
    url: `${ctx.targetBaseUrl}/body-test`,
    body: { mode: 'json', raw: '{"bad": ' },
  });
  await mount(<BodyUiHarness key="invalid" />);
  await h.clickButton('Body');
  assert.ok((h.getContainer().textContent ?? '').includes('Invalid JSON'));

  await selectAppOption('Body type', 'Raw Text');
  for (const [label, lang] of [
    ['XML (application/xml)', 'xml'],
    ['HTML (text/html)', 'html'],
    ['Text (text/plain)', 'text'],
    ['JSON (application/json)', 'json'],
  ] as const) {
    await selectAppOption('Raw body language', label);
    assert.equal(latestReq.body.rawLanguage, lang);
  }

  // Live /api/execute tests for all body modes
  const noneResp = await execLive(
    ctx,
    makeRequest(ctx.targetBaseUrl, {
      method: 'POST',
      url: `${ctx.targetBaseUrl}/b-none`,
      body: { mode: 'none' },
    })
  );
  assert.equal(JSON.parse(noneResp.body).rawBody, '');

  const jsonResp = await execLive(
    ctx,
    makeRequest(ctx.targetBaseUrl, {
      method: 'POST',
      url: `${ctx.targetBaseUrl}/b-json`,
      body: { mode: 'json', raw: '{"hello":"world"}' },
    })
  );
  assert.deepEqual(JSON.parse(jsonResp.body).parsedBody, { hello: 'world' });

  const rawXmlResp = await execLive(
    ctx,
    makeRequest(ctx.targetBaseUrl, {
      method: 'POST',
      url: `${ctx.targetBaseUrl}/b-raw`,
      body: { mode: 'raw', rawLanguage: 'xml', raw: '<ping>ok</ping>' },
    })
  );
  const rawXmlEcho = JSON.parse(rawXmlResp.body);
  assert.equal(rawXmlEcho.rawBody, '<ping>ok</ping>');
  assert.ok(String(rawXmlEcho.headers['content-type']).includes('application/xml'));

  const urlEncResp = await execLive(
    ctx,
    makeRequest(ctx.targetBaseUrl, {
      method: 'POST',
      url: `${ctx.targetBaseUrl}/b-urlenc`,
      body: {
        mode: 'urlencoded',
        urlencoded: [
          { id: 'u1', key: 'username', value: 'alice', enabled: true },
          { id: 'u2', key: 'role', value: 'admin', enabled: true },
        ],
      },
    })
  );
  assert.deepEqual(JSON.parse(urlEncResp.body).parsedBody, {
    username: 'alice',
    role: 'admin',
  });

  const formResp = await execLive(
    ctx,
    makeRequest(ctx.targetBaseUrl, {
      method: 'POST',
      url: `${ctx.targetBaseUrl}/b-form`,
      body: {
        mode: 'formdata',
        formdata: [{ id: 'f1', key: 'fieldA', value: 'valA', enabled: true, type: 'text' }],
      },
    })
  );
  const formEcho = JSON.parse(formResp.body);
  assert.ok(String(formEcho.headers['content-type']).includes('multipart/form-data'));
  assert.ok(String(formEcho.rawBody).includes('fieldA'));
  assert.ok(String(formEcho.rawBody).includes('valA'));

  const gqlResp = await execLive(
    ctx,
    makeRequest(ctx.targetBaseUrl, {
      method: 'POST',
      url: `${ctx.targetBaseUrl}/graphql`,
      body: {
        mode: 'graphql',
        graphqlQuery: 'query User($id: ID!) { user(id: $id) { id } }',
        graphqlVariables: '{"id":"7"}',
      },
    })
  );
  const gqlEcho = JSON.parse(gqlResp.body);
  assert.equal(gqlEcho.parsedBody.query, 'query User($id: ID!) { user(id: $id) { id } }');
  assert.deepEqual(gqlEcho.parsedBody.variables, { id: '7' });
});
