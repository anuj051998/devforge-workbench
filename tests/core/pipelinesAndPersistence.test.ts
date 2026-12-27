import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import Fastify from 'fastify';
import { convertCodeToJson } from '../../src/client/tools/json-explorer/codeToJson.js';
import { registerControllers } from '../../src/server/controllers/index.js';
import { HttpError } from '../../src/server/errors/HttpError.js';
import { ExecutionPipeline } from '../../src/server/pipelines/index.js';
import {
  closeAllRepositories,
  serviceBusRepository,
  toolHistoryRepository,
} from '../../src/server/repository/index.js';
import { invalidateGlobalConfigCache } from '../../src/server/services/ProjectService.js';

test('ExecutionPipeline runs stages in order and respects AbortSignal', async () => {
  const order: string[] = [];
  const pipeline = new ExecutionPipeline<{ count: number }>()
    .use('step-1', (ctx) => {
      order.push('step-1');
      ctx.count += 1;
    })
    .use('step-2', (ctx) => {
      order.push('step-2');
      ctx.count *= 10;
    });

  const out = await pipeline.execute({ count: 1 });
  assert.deepEqual(order, ['step-1', 'step-2']);
  assert.equal(out.count, 20);

  const ac = new AbortController();
  ac.abort();
  await assert.rejects(
    () => pipeline.execute({ count: 1 }, { signal: ac.signal }),
    /aborted/i
  );
});

test('convertCodeToJson converts TS, C#, Python, Go, Java, and SQL to JSON', () => {
  const tsRes = convertCodeToJson(
    `export interface Order { id: string; total: number; items: OrderItem[]; }\nexport interface OrderItem { sku: string; qty: number; }`
  );
  assert.equal(tsRes.error, null);
  assert.equal(tsRes.detectedLang, 'ts');
  const tsObj = JSON.parse(tsRes.json);
  assert.equal(typeof tsObj.id, 'string');
  assert.ok(Array.isArray(tsObj.items));
  assert.equal(typeof tsObj.items[0].sku, 'string');

  const csRes = convertCodeToJson(
    `public class UserDto {\n  public string Email { get; set; }\n  public bool Active { get; set; }\n}`,
    'csharp'
  );
  assert.equal(csRes.error, null);
  assert.equal(JSON.parse(csRes.json).Email, 'user@example.com');
  assert.equal(JSON.parse(csRes.json).Active, true);

  const pyRes = convertCodeToJson(
    `from pydantic import BaseModel\nclass Item(BaseModel):\n    name: str\n    count: int`
  );
  assert.equal(pyRes.error, null);
  assert.equal(pyRes.detectedLang, 'python');
  assert.equal(JSON.parse(pyRes.json).count, 0);

  const goRes = convertCodeToJson(
    `type Product struct {\n  SKU string \`json:"sku"\`\n  Price float64 \`json:"price"\`\n}`
  );
  assert.equal(goRes.error, null);
  assert.equal(goRes.detectedLang, 'go');
  assert.ok('sku' in JSON.parse(goRes.json));

  const sqlRes = convertCodeToJson(
    `CREATE TABLE invoices (id VARCHAR(64), amount DECIMAL(10,2), paid BIT);`
  );
  assert.equal(sqlRes.error, null);
  assert.equal(sqlRes.detectedLang, 'sql');
  assert.equal(JSON.parse(sqlRes.json).paid, true);
});

test('ToolHistoryController & ServiceBusRepository persist in SQLite until cleared', async () => {
  const prevDataDir = process.env.DEVFORGE_DATA_DIR;
  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'dfw-persist-test-'));
  process.env.DEVFORGE_DATA_DIR = tmpRoot;
  invalidateGlobalConfigCache();

  const app = Fastify();
  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof HttpError) {
      return reply.code(err.statusCode).send({ error: err.message });
    }
    return reply.code(400).send({ error: err instanceof Error ? err.message : 'Error' });
  });
  registerControllers(app);

  try {
    // 1. ToolHistoryController POST -> GET -> DELETE
    const postRes = await app.inject({
      method: 'POST',
      url: '/api/tool-history',
      payload: {
        tool: 'grpc',
        summary: 'Greeter/SayHello',
        request: { name: 'World' },
        response: { message: 'Hello World' },
      },
    });
    assert.equal(postRes.statusCode, 200);

    const getRes = await app.inject({
      method: 'GET',
      url: '/api/tool-history?tool=grpc',
    });
    assert.equal(getRes.statusCode, 200);
    assert.equal(getRes.json().items.length, 1);
    assert.equal(getRes.json().items[0].response.message, 'Hello World');

    const delRes = await app.inject({
      method: 'DELETE',
      url: '/api/tool-history?tool=grpc',
    });
    assert.equal(delRes.statusCode, 200);
    assert.equal((await toolHistoryRepository.listByTool('grpc')).length, 0);

    // 2. ServiceBusRepository persistence
    await serviceBusRepository.saveEntity('payments-q', 'queue', new Date().toISOString());
    await serviceBusRepository.saveMessage({
      id: 'sb-msg-1',
      entity: 'payments-q',
      body: '{"amount":42}',
      contentType: 'application/json',
      messageId: 'm-1',
      applicationProperties: {},
      state: 'active',
      enqueuedAt: new Date().toISOString(),
      deliveryCount: 0,
      source: 'ui',
    });
    assert.equal((await serviceBusRepository.listEntities()).length, 1);
    assert.equal((await serviceBusRepository.listMessages()).length, 1);

    await serviceBusRepository.purgeEntityMessages('payments-q');
    assert.equal((await serviceBusRepository.listMessages()).length, 0);

    // 3. Global error handler catches BadRequestError on /api/projects/open
    const badOpen = await app.inject({
      method: 'POST',
      url: '/api/projects/open',
      payload: { folderPath: '' },
    });
    assert.equal(badOpen.statusCode, 400);
    assert.ok(badOpen.json().error);
  } finally {
    await app.close();
    closeAllRepositories();
    invalidateGlobalConfigCache();
    if (prevDataDir === undefined) delete process.env.DEVFORGE_DATA_DIR;
    else process.env.DEVFORGE_DATA_DIR = prevDataDir;
    await fs.rm(tmpRoot, { recursive: true, force: true });
  }
});
