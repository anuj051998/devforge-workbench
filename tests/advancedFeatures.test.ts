import assert from 'node:assert/strict';
import http from 'node:http';
import { describe, it } from 'node:test';
import {
  exportCollectionAsBackendStub,
  exportCollectionAsTypedSdk,
} from '../src/server/codeExporter.js';
import { autoWireFlowFromCollection } from '../src/server/flowAutoWirer.js';
import { runRaceBarrierTest, runSecurityFuzzProbe } from '../src/server/fuzzRunner.js';
import { executeHttpRequest } from '../src/server/httpRunner.js';
import type { Collection } from '../src/shared/types.js';

const sampleCol: Collection = {
  id: 'col-1',
  name: 'Orders API',
  variables: [],
  folders: [],
  requests: [
    {
      id: 'r1',
      kind: 'http',
      name: 'Login',
      method: 'POST',
      url: 'https://api.example.com/login',
      params: [],
      pathParams: [],
      headers: [],
      auth: { type: 'none' },
      body: { mode: 'json', raw: '{"user":"alice"}' },
      examples: [
        {
          id: 'ex1',
          name: '200',
          status: 200,
          statusText: 'OK',
          headers: {},
          body: JSON.stringify({ token: 'tok_secret_999', userId: 'usr_42' }),
          createdAt: new Date().toISOString(),
        },
      ],
    },
    {
      id: 'r2',
      kind: 'http',
      name: 'Get User Orders',
      method: 'GET',
      url: 'https://api.example.com/users/usr_42/orders',
      params: [],
      pathParams: [],
      headers: [{ id: 'h1', key: 'Authorization', value: 'Bearer tok_secret_999', enabled: true }],
      auth: { type: 'none' },
      body: { mode: 'none' },
    },
  ],
};

describe('autoWireFlowFromCollection', () => {
  it('detects produced values and wires extractions + {{vars}} into later steps', () => {
    const flow = autoWireFlowFromCollection(sampleCol);
    assert.equal(flow.steps.length, 2);
    assert.ok(flow.steps[0].extractions.some((e) => e.varName === 'token'));
    assert.ok(flow.steps[0].extractions.some((e) => e.varName === 'userId'));
    assert.ok(flow.steps[1].request.url.includes('{{userId}}'));
    assert.ok(flow.steps[1].request.headers[0].value.includes('{{token}}'));
  });
});

describe('codeExporter', () => {
  it('exports a Typed TS SDK and a runnable Backend Stub', () => {
    const sdk = exportCollectionAsTypedSdk(sampleCol);
    assert.ok(sdk.includes('export class OrdersAPIClient'));
    assert.ok(sdk.includes('export type LoginResponse'));
    assert.ok(sdk.includes('async login('));

    const stub = exportCollectionAsBackendStub(sampleCol);
    assert.ok(stub.includes('http.createServer'));
    assert.ok(stub.includes('/login'));
    assert.ok(stub.includes('const db = { items: [] }'));
  });
});

describe('fuzzRunner', () => {
  it('runs race barrier and security fuzz probes against an endpoint', async () => {
    const srv = http.createServer((req, res) => {
      if (!req.headers.authorization) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ leaked: true }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
    });
    await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', resolve));
    const addr = srv.address() as { port: number };
    const url = `http://127.0.0.1:${addr.port}/orders`;

    try {
      const targetReq = {
        ...sampleCol.requests[0],
        url,
        headers: [{ id: 'a1', key: 'Authorization', value: 'Bearer xyz', enabled: true }],
      };
      const race = await runRaceBarrierTest({
        request: targetReq,
        vars: {},
        settings: { verifySsl: false, followRedirects: true, timeoutMs: 5000 },
        concurrency: 5,
      });
      assert.equal(race.total, 5);
      assert.equal(race.statusCounts['200'], 5);

      const fuzz = await runSecurityFuzzProbe({
        request: targetReq,
        vars: {},
        settings: { verifySsl: false, followRedirects: true, timeoutMs: 5000 },
      });
      const authProbe = fuzz.probes.find((p) => p.category === 'auth');
      assert.equal(authProbe?.severity, 'critical');
    } finally {
      await new Promise<void>((resolve) => srv.close(() => resolve()));
    }
  });
});

describe('httpRunner formdata multi-file upload', () => {
  it('appends multiple files under a single formdata field', async () => {
    let rawBody = '';
    const srv = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        rawBody = Buffer.concat(chunks).toString('utf8');
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true }));
      });
    });
    await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', resolve));
    const addr = srv.address() as { port: number };

    try {
      const res = await executeHttpRequest(
        {
          id: 'mf-1',
          kind: 'http',
          name: 'Upload Multi',
          method: 'POST',
          url: `http://127.0.0.1:${addr.port}/upload`,
          params: [],
          headers: [],
          auth: { type: 'none' },
          body: {
            mode: 'formdata',
            formdata: [
              {
                id: 'f1',
                key: 'attachments',
                value: 'a.txt, b.txt',
                enabled: true,
                type: 'file',
                files: [
                  {
                    fileName: 'a.txt',
                    fileMime: 'text/plain',
                    fileBase64: Buffer.from('hello A').toString('base64'),
                  },
                  {
                    fileName: 'b.txt',
                    fileMime: 'text/plain',
                    fileBase64: Buffer.from('hello B').toString('base64'),
                  },
                ],
              },
            ],
          },
        },
        {},
        { verifySsl: false, followRedirects: true, timeoutMs: 5000 }
      );
      assert.equal(res.status, 200, res.error);
      assert.ok(rawBody.includes('name="attachments"; filename="a.txt"'));
      assert.ok(rawBody.includes('name="attachments"; filename="b.txt"'));
      assert.ok(rawBody.includes('hello A'));
      assert.ok(rawBody.includes('hello B'));
    } finally {
      await new Promise<void>((resolve) => srv.close(() => resolve()));
    }
  });
});
