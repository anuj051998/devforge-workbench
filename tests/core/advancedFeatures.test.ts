import assert from 'node:assert/strict';
import http from 'node:http';
import { describe, it } from 'node:test';
import { compareContractShapes } from '../../src/server/controllers/contractGuardService.js';
import { mergeImportedCollection } from '../../src/server/importers.js';
import { collectionToHttpFile } from '../../src/shared/httpFileExporter.js';
import {
  resetStatefulMockResources,
  startMockServer,
  stopMockServer,
} from '../../src/server/mockServer.js';
import {
  clearProxyEntries,
  setChaosRules,
  startProxyCapture,
  stopProxyCapture,
} from '../../src/server/proxyCapture.js';

describe('Advanced DevForgeWorkbench Features', () => {
  it('detects breaking vs additive contract drift', () => {
    const baseline = { id: 1, email: 'a@b.com', role: 'admin' };
    const target = { id: '1', email: 'a@b.com', region: 'us-east' };
    const report = compareContractShapes(baseline, target, 200, 200);

    assert.equal(report.passed, false);
    assert.equal(report.breakingCount, 2); // id type_changed + role missing_field
    assert.equal(report.additiveCount, 1); // region added_field
  });

  it('serves Stateful CRUD Mock resources (GET, POST, PUT, DELETE, reset)', async () => {
    const status = await startMockServer(
      {
        id: 'col-crud',
        name: 'CRUD Col',
        folders: [],
        requests: [],
        variables: [],
        statefulResources: [
          {
            id: 'sr-1',
            enabled: true,
            name: 'Users',
            basePath: '/api/users',
            idField: 'id',
            seedJson: JSON.stringify([{ id: '1', name: 'Alice', role: 'admin' }]),
          },
        ],
      },
      4397
    );

    try {
      const base = status.url;
      const list1 = await (await fetch(`${base}/api/users`)).json();
      assert.equal(list1.length, 1);

      const createdRes = await fetch(`${base}/api/users`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: '2', name: 'Bob', role: 'user' }),
      });
      assert.equal(createdRes.status, 201);

      const putRes = await fetch(`${base}/api/users/2`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: 'editor' }),
      });
      assert.equal(putRes.status, 200);
      const updated = await putRes.json();
      assert.equal(updated.role, 'editor');

      const delRes = await fetch(`${base}/api/users/2`, { method: 'DELETE' });
      assert.equal(delRes.status, 200);

      await fetch(`${base}/api/users`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: '3', name: 'Temp' }),
      });
      resetStatefulMockResources();
      const listAfterReset = await (await fetch(`${base}/api/users`)).json();
      assert.equal(listAfterReset.length, 1);
    } finally {
      await stopMockServer();
    }
  });

  it('injects Chaos faults through the local capture proxy', async () => {
    const upstream = http.createServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
    });
    await new Promise<void>((r) => upstream.listen(0, '127.0.0.1', () => r()));
    const upPort = (upstream.address() as { port: number }).port;

    clearProxyEntries();
    setChaosRules([
      {
        id: 'ch-1',
        enabled: true,
        urlPattern: '/chaos-test',
        faultType: 'status',
        statusCode: 503,
        probability: 1,
      },
    ]);

    const proxy = await startProxyCapture(8897);
    try {
      const resp = await fetch(
        `http://127.0.0.1:${proxy.port}/chaos-test`,
        { headers: { Host: `127.0.0.1:${upPort}` } }
      );
      assert.equal(resp.status, 503);
      assert.equal(resp.headers.get('x-DevForgeWorkbench-chaos'), 'status');
    } finally {
      setChaosRules([]);
      await stopProxyCapture();
      await new Promise<void>((r) => upstream.close(() => r()));
    }
  });

  it('merges newly imported endpoints non-destructively without overwriting existing requests', () => {
    const existing = {
      id: 'c1',
      name: 'API',
      folders: [],
      variables: [],
      requests: [
        {
          id: 'r1',
          kind: 'http' as const,
          name: 'Custom Users Name',
          method: 'GET' as const,
          url: 'https://api.example.com/users',
          params: [],
          pathParams: [],
          headers: [{ id: 'h1', key: 'X-Custom', value: 'keep-me', enabled: true }],
          auth: { type: 'none' as const },
          body: { mode: 'none' as const },
        },
      ],
    };

    const incoming = {
      id: 'c2',
      name: 'API',
      folders: [],
      variables: [],
      requests: [
        {
          id: 'r-dup',
          kind: 'http' as const,
          name: 'Overwritten Name',
          method: 'GET' as const,
          url: 'https://api.example.com/users',
          params: [],
          pathParams: [],
          headers: [],
          auth: { type: 'none' as const },
          body: { mode: 'none' as const },
        },
        {
          id: 'r2',
          kind: 'http' as const,
          name: 'Create User',
          method: 'POST' as const,
          url: 'https://api.example.com/users',
          params: [],
          pathParams: [],
          headers: [],
          auth: { type: 'none' as const },
          body: { mode: 'none' as const },
        },
      ],
    };

    const res = mergeImportedCollection(existing, incoming);
    assert.equal(res.addedCount, 1);
    assert.equal(res.collection.requests.length, 2);
    assert.equal(res.collection.requests[0].name, 'Custom Users Name');
    assert.equal(res.collection.requests[0].headers[0].value, 'keep-me');
    assert.equal(res.collection.requests[1].method, 'POST');
  });

  it('exports a Collection and Request as a standard .http file', () => {
    const col = {
      id: 'c-http',
      name: 'Orders API',
      folders: [],
      variables: [{ id: 'v1', key: 'baseUrl', value: 'http://127.0.0.1:4315', enabled: true }],
      requests: [
        {
          id: 'r1',
          kind: 'http' as const,
          name: 'Create Order',
          method: 'POST' as const,
          url: '{{baseUrl}}/api/orders',
          params: [],
          pathParams: [],
          headers: [],
          auth: { type: 'bearer' as const, bearerToken: 'tok_123' },
          body: { mode: 'json' as const, raw: '{"item":"laptop"}' },
        },
      ],
    };
    const out = collectionToHttpFile(col);
    assert.match(out, /@baseUrl = http:\/\/127\.0\.0\.1:4315/);
    assert.match(out, /### Create Order/);
    assert.match(out, /POST \{\{baseUrl\}\}\/api\/orders/);
    assert.match(out, /Authorization: Bearer tok_123/);
    assert.match(out, /Content-Type: application\/json/);
    assert.match(out, /\{"item":"laptop"\}/);
  });
});
