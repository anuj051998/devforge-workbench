import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { evaluateCondition, extractByPath, runApiFlow } from '../../src/server/flowRunner.js';
import {
  fetchOpenApiSpecFromUrl,
  parseCurlCommand,
  parseOpenApiSpec,
  parsePostmanCollection,
  parsePostmanEnvironment,
} from '../../src/server/importers.js';
import { runScriptAsync } from '../../src/server/scriptRunner.js';
import { applyPathParams, buildVariableMap, interpolateString } from '../../src/server/variables.js';

test('variable interpolation & dynamic mocks', () => {
  const vars = buildVariableMap(
    [{ id: '1', key: 'host', value: 'https://api.local', enabled: true }],
    [{ id: '2', key: 'token', value: 'secret-123', enabled: true }],
    []
  );
  const url = interpolateString('{{host}}/users?id={{$guid}}', vars);
  assert.ok(url.startsWith('https://api.local/users?id='));
  assert.ok(url.length > 35);

  const withPath = applyPathParams('{{host}}/users/:id/{role}', [
    { id: 'p1', key: 'id', value: '42', enabled: true },
    { id: 'p2', key: 'role', value: 'admin', enabled: true },
  ], vars);
  assert.equal(withPath, '{{host}}/users/42/admin');
});

test('importers: cURL, Postman, and OpenAPI', () => {
  const curlReq = parseCurlCommand('curl -X POST https://example.com/items -H "X-Key: abc" -d \'{"a":1}\'');
  assert.equal(curlReq.method, 'POST');
  assert.equal(curlReq.url, 'https://example.com/items');
  assert.equal(curlReq.headers[0]?.key, 'X-Key');

  const pmCol = parsePostmanCollection({
    info: { name: 'PM Demo' },
    item: [{ name: 'Get Users', request: { method: 'GET', url: 'https://example.com/users' } }],
  });
  assert.equal(pmCol.name, 'PM Demo');
  assert.equal(pmCol.requests.length, 1);

  const pmEnv = parsePostmanEnvironment({
    name: 'Prod',
    values: [{ key: 'API_KEY', value: 'xyz', enabled: true, type: 'secret' }],
  });
  assert.equal(pmEnv.name, 'Prod');
  assert.equal(pmEnv.variables[0]?.secret, true);

  const oaCol = parseOpenApiSpec(
    JSON.stringify({
      openapi: '3.0.0',
      info: { title: 'Pet API' },
      servers: [{ url: 'https://pets.example.com' }],
      paths: {
        '/pets': {
          get: { tags: ['Pets'], summary: 'List pets' },
        },
      },
    })
  );
  assert.equal(oaCol.name, 'Pet API');
  assert.equal(oaCol.folders[0]?.name, 'Pets');
  assert.equal(oaCol.folders[0]?.requests[0]?.url, '{{baseUrl}}/pets');
});

test('scriptRunner executes pm.test and pm.environment.set', async () => {
  const req = parseCurlCommand('curl https://example.com');
  const res = await runScriptAsync({
    code: `
      pm.environment.set("userId", "99");
      pm.test("status 200", () => pm.expect(pm.response.code).to.equal(200));
      pm.test("json ok", () => pm.expect(pm.response.json().ok).to.be.true());
      console.log("done");
    `,
    phase: 'post',
    vars: {},
    request: req,
    response: {
      ok: true,
      status: 200,
      statusText: 'OK',
      durationMs: 12,
      sizeBytes: 11,
      resolvedUrl: 'https://example.com',
      requestHeaders: {},
      headers: {},
      cookies: [],
      body: '{"ok":true}',
      contentType: 'application/json',
    },
  });
  assert.equal(res.envUpdates.userId, '99');
  assert.equal(res.tests.length, 2);
  assert.ok(res.tests.every((t) => t.passed));
  assert.deepEqual(res.logs, ['[post] done']);
});

test('flowRunner extractByPath supports dot and bracket paths', () => {
  const payload = { data: { user: { id: 42 }, items: [{ token: 'tok_abc' }] } };
  assert.equal(extractByPath(payload, '$.data.user.id'), '42');
  assert.equal(extractByPath(payload, 'data.items[0].token'), 'tok_abc');
});

test('flowRunner executes delay and loop steps', async () => {
  const res = await runApiFlow({
    flow: {
      id: 'f-test',
      name: 'DelayLoop',
      steps: [
        {
          id: 'd1',
          kind: 'delay',
          name: 'Short Wait',
          delayMs: 10,
          extractions: [],
          request: parseCurlCommand('curl https://example.com'),
        },
        {
          id: 'l1',
          kind: 'loop',
          name: 'Loop 2x',
          loopCount: 2,
          extractions: [],
          request: parseCurlCommand('curl https://example.com'),
          children: [
            {
              id: 'd2',
              kind: 'delay',
              name: 'Inner Wait',
              delayMs: 5,
              extractions: [],
              request: parseCurlCommand('curl https://example.com'),
            },
          ],
        },
      ],
    },
    vars: {},
    settings: { timeoutMs: 5000, verifySsl: true, followRedirects: true },
  });
  assert.equal(res.ok, true);
  assert.equal(res.stepResults.length, 3);
});

test('flowRunner evaluateCondition handles comparisons and truthy checks', async () => {
  assert.equal(evaluateCondition('{{status}} == 200', { status: '200' }), true);
  assert.equal(evaluateCondition('{{name}} != ""', { name: 'alice' }), true);
  assert.equal(evaluateCondition('{{count}} > 5', { count: '3' }), false);

  const res = await runApiFlow({
    flow: {
      id: 'f-cond',
      name: 'CondFlow',
      steps: [
        {
          id: 'c1',
          kind: 'condition',
          name: 'Check Role',
          conditionExpr: '{{role}} == "admin"',
          extractions: [],
          request: parseCurlCommand('curl https://example.com'),
          thenSteps: [
            {
              id: 't1',
              kind: 'delay',
              name: 'Admin Delay',
              delayMs: 5,
              extractions: [],
              request: parseCurlCommand('curl https://example.com'),
            },
          ],
          elseSteps: [],
        },
      ],
    },
    vars: { role: 'admin' },
    settings: { timeoutMs: 5000, verifySsl: true, followRedirects: true },
  });
  assert.equal(res.ok, true);
  assert.equal(res.stepResults.length, 1);
  assert.equal(res.stepResults[0]?.name, 'Admin Delay');
});

test('fetchOpenApiSpecFromUrl auto-discovers spec from Swagger UI HTML', async () => {
  const specJson = JSON.stringify({
    openapi: '3.0.1',
    info: { title: 'SwaggerUI Discovered API', version: '1.0' },
    paths: {
      '/health': { get: { summary: 'Health Check', responses: { '200': { description: 'OK' } } } },
    },
  });

  const srv = http.createServer((req, res) => {
    if (req.url === '/swagger/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<script>SwaggerUIBundle({ url: "/swagger/v1/swagger.json" });</script>');
      return;
    }
    if (req.url === '/swagger/v1/swagger.json') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(specJson);
      return;
    }
    res.writeHead(404).end();
  });

  await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', () => resolve()));
  try {
    const addr = srv.address() as { port: number };
    const fetched = await fetchOpenApiSpecFromUrl(`http://127.0.0.1:${addr.port}/swagger/index.html`);
    const col = parseOpenApiSpec(fetched);
    assert.equal(col.name, 'SwaggerUI Discovered API');
    const totalReqs =
      col.requests.length + col.folders.reduce((s, f) => s + f.requests.length, 0);
    assert.equal(totalReqs, 1);
  } finally {
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }
});

test('executeHttpRequest includes underlying network cause in error detail', async () => {
  const { executeHttpRequest } = await import('../../src/server/httpRunner.js');
  const res = await executeHttpRequest(
    {
      id: 'req-err-1',
      name: 'Unreachable',
      method: 'GET',
      url: 'http://127.0.0.1:49998/unreachable',
      headers: [],
      params: [],
      auth: { type: 'none' },
      body: { mode: 'none' },
    },
    {},
    { timeoutMs: 3000, verifySsl: true, followRedirects: true }
  );
  assert.equal(res.ok, false);
  assert.equal(res.status, 0);
  assert.ok(res.error && res.error.includes('ECONNREFUSED'), `Expected ECONNREFUSED in: ${res.error}`);
});
