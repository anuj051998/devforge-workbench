import assert from 'node:assert/strict';
import http from 'node:http';
import { describe, it } from 'node:test';
import { parseHarArchive } from '../../src/server/importers.js';
import { runScriptAsync } from '../../src/server/scriptRunner.js';
import type { HttpRequestItem } from '../../src/shared/types.js';

const dummyReq: HttpRequestItem = {
  id: 'r1',
  kind: 'http',
  name: 'Test',
  method: 'GET',
  url: 'https://example.com',
  params: [],
  pathParams: [],
  headers: [],
  auth: { type: 'none' },
  body: { mode: 'none' },
};

describe('scriptRunner CryptoJS & pm.sendRequest', () => {
  it('supports CryptoJS SHA256/HmacSHA256/Base64 and pm.sendRequest', async () => {
    const srv = http.createServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ token: 'abc-123' }));
    });
    await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', resolve));
    const addr = srv.address() as { port: number };
    const url = `http://127.0.0.1:${addr.port}/token`;

    try {
      const code = `
        const digest = CryptoJS.SHA256('hello').toString();
        const sig = CryptoJS.HmacSHA256('payload', 'secret').toString(CryptoJS.enc.Base64);
        pm.environment.set('sha', digest);
        pm.environment.set('sig', sig);
        pm.sendRequest('${url}', (err, res) => {
          if (!err && res) {
            pm.environment.set('fetchedToken', res.json().token);
          }
        });
      `;
      const result = await runScriptAsync({
        code,
        phase: 'pre',
        vars: {},
        request: dummyReq,
      });
      assert.equal(
        result.envUpdates.sha,
        '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824'
      );
      assert.ok(result.envUpdates.sig.length > 10);
      assert.equal(result.envUpdates.fetchedToken, 'abc-123');
    } finally {
      await new Promise<void>((resolve) => srv.close(() => resolve()));
    }
  });
});

describe('parseHarArchive', () => {
  it('converts HAR log.entries into a DevForgeWorkbench collection', () => {
    const har = JSON.stringify({
      log: {
        entries: [
          {
            request: {
              method: 'POST',
              url: 'https://api.example.com/orders?dryRun=true',
              headers: [
                { name: ':method', value: 'POST' },
                { name: 'Content-Type', value: 'application/json' },
              ],
              postData: {
                mimeType: 'application/json',
                text: '{"item":"book"}',
              },
            },
          },
        ],
      },
    });
    const col = parseHarArchive(har, 'Captured Session');
    assert.equal(col.name, 'Captured Session');
    assert.equal(col.requests.length, 1);
    assert.equal(col.requests[0].method, 'POST');
    assert.equal(col.requests[0].url, 'https://api.example.com/orders');
    assert.equal(col.requests[0].params[0].key, 'dryRun');
    assert.equal(col.requests[0].body.mode, 'json');
    assert.equal(col.requests[0].headers.length, 1);
  });
});

describe('QuickJS WASM sandbox isolation', () => {
  it('blocks URL.constructor / pm.test.constructor escapes and infinite loops', async () => {
    const req = dummyReq;

    const escapeRes = await runScriptAsync({
      phase: 'pre',
      vars: {},
      request: req,
      code: `console.log(URL.constructor('return process.version')());`,
    });
    assert.ok(!escapeRes.logs.some((l) => l.includes(process.version)));
    assert.ok(escapeRes.logs.some((l) => l.includes('[pre:error]')));

    const pmEscape = await runScriptAsync({
      phase: 'pre',
      vars: {},
      request: req,
      code: `console.log(pm.test.constructor('return process.version')());`,
    });
    assert.ok(!pmEscape.logs.some((l) => l.includes(process.version)));
    assert.ok(pmEscape.logs.some((l) => l.includes('[pre:error]')));

    const loopRes = await runScriptAsync({
      phase: 'pre',
      vars: {},
      request: req,
      code: `while (true) {}`,
    });
    assert.ok(loopRes.logs.some((l) => l.includes('[pre:error]')));
  });
});
