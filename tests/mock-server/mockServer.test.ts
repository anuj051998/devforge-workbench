import assert from 'node:assert/strict';
import test from 'node:test';
import type { Collection } from '../../src/shared/types.js';
import { startMockServer, stopMockServer } from '../../src/server/mockServer.js';

test('mockServer validates path params, query params, and JS validation script', async () => {
  const collection: Collection = {
    id: 'col-1',
    name: 'Mock Test Collection',
    variables: [],
    folders: [],
    requests: [],
    mockRoutes: [
      {
        id: 'mr-1',
        enabled: true,
        name: 'Create Item',
        method: 'POST',
        path: '/api/items/:id',
        status: 201,
        headers: [{ id: 'h1', key: 'Content-Type', value: 'application/json', enabled: true }],
        requiredParams: [{ id: 'p1', key: 'id', value: '', enabled: true }],
        requiredQuery: [{ id: 'q1', key: 'mode', value: 'strict', enabled: true }],
        responseBody: '{"created":true,"id":"{{params.id}}","name":"{{body.name}}"}',
        validationScript:
          'assert(req.body && req.body.name, "body.name is required"); if (req.body.name === "forbidden") reject(403, "Forbidden name");',
      },
    ],
  };

  const port = 4439;
  await startMockServer(collection, port);

  try {
    // Missing required query param -> 400
    const missingQuery = await fetch(`http://127.0.0.1:${port}/api/items/42`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Widget' }),
    });
    assert.equal(missingQuery.status, 400);

    // JS validation assert failure -> 400
    const badBody = await fetch(`http://127.0.0.1:${port}/api/items/42?mode=strict`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(badBody.status, 400);

    // JS validation reject(403) -> 403
    const forbidden = await fetch(`http://127.0.0.1:${port}/api/items/42?mode=strict`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'forbidden' }),
    });
    assert.equal(forbidden.status, 403);

    // Valid request -> 201 with interpolated params & body
    const ok = await fetch(`http://127.0.0.1:${port}/api/items/42?mode=strict`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Widget' }),
    });
    assert.equal(ok.status, 201);
    const json = (await ok.json()) as { created: boolean; id: string; name: string };
    assert.deepEqual(json, { created: true, id: '42', name: 'Widget' });
  } finally {
    await stopMockServer();
  }
});
