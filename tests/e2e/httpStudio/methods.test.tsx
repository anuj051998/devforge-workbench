import assert from 'node:assert/strict';
import test, { after, afterEach, before, beforeEach } from 'node:test';
import React, { useState } from 'react';
import type { ExecuteResponsePayload, HttpMethod, HttpRequestItem } from '../../../src/shared/types.js';
import {
  api,
  env,
  flushPromises,
  h,
  type HttpStudioE2eContext,
  installLiveFetch,
  makeRequest,
  mount,
  RequestEditor,
  ResponseViewer,
  selectAppOption,
  startHttpStudioE2e,
  stopHttpStudioE2e,
} from './httpStudioHelper.js';

let ctx: HttpStudioE2eContext;

before(async () => {
  ctx = await startHttpStudioE2e('devforge-e2e-http-methods-');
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

test('E2E HTTP Studio: executes all 7 HTTP methods (GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS) via RequestEditor & ResponseViewer', async () => {
  function StudioHarness() {
    const [reqItem, setReqItem] = useState<HttpRequestItem>(() =>
      makeRequest(ctx.targetBaseUrl, {
        method: 'GET',
        url: `${ctx.targetBaseUrl}/echo`,
        body: { mode: 'json', raw: '{"hello":"method"}' },
      })
    );
    const [resp, setResp] = useState<ExecuteResponsePayload | null>(null);
    const [sending, setSending] = useState(false);

    const handleSend = async () => {
      setSending(true);
      try {
        const result = await api.execute({
          projectFolderPath: ctx.srv.workspaceDir,
          request: reqItem,
        });
        setResp(result.response);
      } finally {
        setSending(false);
      }
    };

    return (
      <div>
        <RequestEditor
          request={reqItem}
          isDirty={false}
          isSending={sending}
          canSave={false}
          folderPath={ctx.srv.workspaceDir}
          onChange={setReqItem}
          onSend={handleSend}
          onSave={() => {}}
          onOpenLoadTest={() => {}}
          onPasteCurl={() => {}}
        />
        <ResponseViewer response={resp} isSending={sending} />
      </div>
    );
  }

  await mount(<StudioHarness />);

  const methods: HttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];
  for (const m of methods) {
    if (m !== 'GET') {
      await selectAppOption('HTTP method', m);
    }
    await h.clickButton('Send');
    await flushPromises(8);

    const bodyText = env.win.document.body.textContent ?? '';
    if (m === 'OPTIONS') {
      assert.ok(bodyText.includes('204'), 'Expected 204 status for OPTIONS');
      await h.clickButton('Headers (');
      assert.ok((env.win.document.body.textContent ?? '').includes('GET, POST, OPTIONS'));
      await h.clickButton('Pretty');
    } else if (m === 'HEAD') {
      assert.ok(bodyText.includes('200 OK'), 'Expected 200 OK for HEAD');
      await h.clickButton('Headers (');
      assert.ok((env.win.document.body.textContent ?? '').includes('x-head-check'));
      await h.clickButton('Pretty');
    } else {
      assert.ok(bodyText.includes('200 OK'), `Expected 200 OK for ${m}`);
      assert.ok(
        bodyText.includes(`"method": "${m}"`),
        `Expected echoed method ${m} in ResponseViewer, got: ${bodyText.slice(0, 400)}`
      );
    }
  }
});
