import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import {
  clearProxyEntries,
  getProxyStatus,
  startProxyCapture,
  stopProxyCapture,
} from '../../src/server/proxyCapture.js';
import { validateJsonSchema } from '../../src/server/schemaValidator.js';

test('validateJsonSchema validates types, required fields, nested objects, and arrays', () => {
  const schema = {
    type: 'object',
    required: ['id', 'tags'],
    properties: {
      id: { type: 'integer', minimum: 1 },
      email: { type: 'string', pattern: '@' },
      tags: { type: 'array', items: { type: 'string', minLength: 2 } },
    },
  };

  assert.deepEqual(
    validateJsonSchema({ id: 10, email: 'a@b.com', tags: ['api', 'rest'] }, schema),
    []
  );

  const errs = validateJsonSchema({ id: 0, email: 'bad', tags: ['x'] }, schema);
  assert.equal(errs.length, 3);
});

test('proxyCapture captures live HTTP requests and stops cleanly', async () => {
  const target = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ proxied: true }));
  });
  await new Promise<void>((r) => target.listen(0, '127.0.0.1', r));
  const tAddr = target.address();
  assert(tAddr && typeof tAddr === 'object');

  clearProxyEntries();
  const proxyPort = 4449;
  await startProxyCapture(proxyPort);
  try {
    const res = await new Promise<{ status: number; body: string }>((resolve, reject) => {
      const req = http.request(
        {
          host: '127.0.0.1',
          port: proxyPort,
          method: 'GET',
          path: `http://127.0.0.1:${tAddr.port}/hello`,
        },
        (r) => {
          const chunks: Buffer[] = [];
          r.on('data', (c: Buffer) => chunks.push(c));
          r.on('end', () =>
            resolve({
              status: r.statusCode ?? 0,
              body: Buffer.concat(chunks).toString('utf8'),
            })
          );
        }
      );
      req.on('error', reject);
      req.end();
    });
    assert.equal(res.status, 200);
    const body = JSON.parse(res.body) as { proxied: boolean };
    assert.equal(body.proxied, true);

    const status = getProxyStatus();
    assert.equal(status.running, true);
    assert(status.entries.some((e) => e.url.includes('/hello') && e.status === 200));
  } finally {
    await stopProxyCapture();
    await new Promise<void>((r) => target.close(() => r()));
  }
});
