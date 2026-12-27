import assert from 'node:assert/strict';
import test, { after, afterEach, before, beforeEach } from 'node:test';
import React from 'react';
import type { Collection, HistoryEntry, HttpRequestItem } from '../../../src/shared/types.js';
import {
  apiDelete,
  apiJson,
  execLive,
  getFreePort,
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
  ctx = await startHttpStudioE2e('devforge-e2e-http-misc-');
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

test('E2E HTTP Studio: History, Cookies round-trip, Import/Export & Error States (unreachable port, 404, 500, 400)', async () => {
  // 1) Execute a request first so history is non-empty, then list & clear
  await execLive(ctx, makeRequest(ctx.targetBaseUrl, { url: `${ctx.targetBaseUrl}/history-seed` }));
  const histBefore = await apiJson<HistoryEntry[]>(
    `${ctx.srv.baseUrl}/api/history?folderPath=${encodeURIComponent(ctx.srv.workspaceDir)}`
  );
  assert.equal(histBefore.status, 200);
  assert.ok(Array.isArray(histBefore.data));
  assert.ok(histBefore.data.length >= 1);

  const histClear = await apiDelete<{ ok: boolean }>(
    `${ctx.srv.baseUrl}/api/history?folderPath=${encodeURIComponent(ctx.srv.workspaceDir)}`
  );
  assert.equal(histClear.status, 200);
  const histAfter = await apiJson<HistoryEntry[]>(
    `${ctx.srv.baseUrl}/api/history?folderPath=${encodeURIComponent(ctx.srv.workspaceDir)}`
  );
  assert.equal(histAfter.data.length, 0);

  // 2) Cookies round-trip
  await apiDelete(
    `${ctx.srv.baseUrl}/api/cookies?folderPath=${encodeURIComponent(ctx.srv.workspaceDir)}`
  );
  await execLive(ctx, makeRequest(ctx.targetBaseUrl, { url: `${ctx.targetBaseUrl}/set-cookie` }));
  const afterCookieResp = await execLive(
    ctx,
    makeRequest(ctx.targetBaseUrl, { url: `${ctx.targetBaseUrl}/echo-cookie` })
  );
  assert.equal(JSON.parse(afterCookieResp.body).cookies.sid, 'e2e-cookie-123');

  const cookiesList = await apiJson<{ cookies: Array<{ name: string; value: string }> }>(
    `${ctx.srv.baseUrl}/api/cookies?folderPath=${encodeURIComponent(ctx.srv.workspaceDir)}`
  );
  assert.ok(cookiesList.data.cookies.some((c) => c.name === 'sid' && c.value === 'e2e-cookie-123'));

  await apiDelete(
    `${ctx.srv.baseUrl}/api/cookies?folderPath=${encodeURIComponent(ctx.srv.workspaceDir)}`
  );
  const cookiesCleared = await apiJson<{ cookies: unknown[] }>(
    `${ctx.srv.baseUrl}/api/cookies?folderPath=${encodeURIComponent(ctx.srv.workspaceDir)}`
  );
  assert.equal(cookiesCleared.data.cookies.length, 0);

  // 3) Import cURL & OpenAPI + Exports
  const curlImport = await apiJson<{ request: HttpRequestItem }>(`${ctx.srv.baseUrl}/api/import/curl`, {
    method: 'POST',
    body: JSON.stringify({
      curl: `curl -X POST "${ctx.targetBaseUrl}/from-curl" -H "X-Curl: 1" -d '{"ok":true}'`,
    }),
  });
  assert.equal(curlImport.status, 200);
  assert.equal(curlImport.data.request.method, 'POST');

  const openApiImport = await apiJson<{ collection: Collection }>(
    `${ctx.srv.baseUrl}/api/import/openapi`,
    {
      method: 'POST',
      body: JSON.stringify({
        folderPath: ctx.srv.workspaceDir,
        content: JSON.stringify({
          openapi: '3.0.0',
          info: { title: 'Exportable API', version: '1.0.0' },
          paths: {
            '/items': {
              get: { summary: 'List items', responses: { '200': { description: 'ok' } } },
            },
          },
        }),
      }),
    }
  );
  assert.equal(openApiImport.status, 200);
  const exportedId = openApiImport.data.collection.id;

  const expCol = await apiJson<Collection>(
    `${ctx.srv.baseUrl}/api/export/collection/${exportedId}?folderPath=${encodeURIComponent(ctx.srv.workspaceDir)}`
  );
  assert.equal(expCol.status, 200);
  assert.equal(expCol.data.name, 'Exportable API');

  const expOpenApi = await apiJson<{ openapi: { openapi: string } }>(
    `${ctx.srv.baseUrl}/api/collections/${exportedId}/export-openapi?folderPath=${encodeURIComponent(ctx.srv.workspaceDir)}`
  );
  assert.equal(expOpenApi.status, 200);
  assert.ok(expOpenApi.data.openapi.openapi.startsWith('3.'));

  const expSdk = await apiJson<{ code: string }>(
    `${ctx.srv.baseUrl}/api/collections/${exportedId}/export-sdk?folderPath=${encodeURIComponent(ctx.srv.workspaceDir)}`
  );
  assert.equal(expSdk.status, 200);
  assert.ok(expSdk.data.code.length > 0);

  const expStub = await apiJson<{ code: string }>(
    `${ctx.srv.baseUrl}/api/collections/${exportedId}/export-stub?folderPath=${encodeURIComponent(ctx.srv.workspaceDir)}`
  );
  assert.equal(expStub.status, 200);
  assert.ok(expStub.data.code.length > 0);

  const expWs = await apiJson<{ format: string; collections: Collection[] }>(
    `${ctx.srv.baseUrl}/api/export/workspace?folderPath=${encodeURIComponent(ctx.srv.workspaceDir)}`
  );
  assert.equal(expWs.status, 200);
  assert.equal(expWs.data.format, 'DevForgeWorkbench-workspace-v1');

  // 4) Error states: 404, 500, unreachable port (ERR Network Error), and 400 on invalid import
  const res404 = await execLive(ctx, makeRequest(ctx.targetBaseUrl, { url: `${ctx.targetBaseUrl}/status/404` }));
  assert.equal(res404.status, 404);

  const res500 = await execLive(ctx, makeRequest(ctx.targetBaseUrl, { url: `${ctx.targetBaseUrl}/status/500` }));
  assert.equal(res500.status, 500);

  const deadPort = await getFreePort();
  const resNetErr = await execLive(
    ctx,
    makeRequest(ctx.targetBaseUrl, { url: `http://127.0.0.1:${deadPort}/unreachable` })
  );
  assert.equal(resNetErr.status, 0);
  assert.ok(resNetErr.error);

  await mount(<ResponseViewer response={resNetErr} isSending={false} />);
  const errViewerText = h.getContainer().textContent ?? '';
  assert.ok(errViewerText.includes('ERR') || errViewerText.includes('Network Error'));

  const badCurl = await apiJson<{ error: string }>(`${ctx.srv.baseUrl}/api/import/curl`, {
    method: 'POST',
    body: JSON.stringify({ curl: '   ' }),
  });
  assert.equal(badCurl.status, 400);

  const badOpenApi = await apiJson<{ error: string }>(`${ctx.srv.baseUrl}/api/import/openapi`, {
    method: 'POST',
    body: JSON.stringify({ folderPath: ctx.srv.workspaceDir, content: '{invalid-json' }),
  });
  assert.equal(badOpenApi.status, 400);
});
