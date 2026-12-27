import assert from 'node:assert/strict';
import net from 'node:net';
import test from 'node:test';
import Fastify from 'fastify';
import { registerControllers } from '../../src/server/controllers/index.js';
import { portInspectorService } from '../../src/server/services/PortInspectorService.js';

test('PortInspectorService.checkPort detects open and closed local TCP ports', async () => {
  const server = net.createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as net.AddressInfo;

  try {
    const openRes = await portInspectorService.checkPort('127.0.0.1', addr.port);
    assert.equal(openRes.reachable, true);
    assert.equal(openRes.port, addr.port);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  const closedRes = await portInspectorService.checkPort('127.0.0.1', addr.port);
  assert.equal(closedRes.reachable, false);
});

test('PortInspectorController exposes /api/ports, /api/ports/ping, and guards /api/ports/kill', async () => {
  const app = Fastify();
  registerControllers(app);

  try {
    const scanRes = await app.inject({ method: 'GET', url: '/api/ports' });
    assert.equal(scanRes.statusCode, 200);
    const body = scanRes.json();
    assert.ok(Array.isArray(body.entries));
    assert.ok(body.platform);

    const badPing = await app.inject({
      method: 'POST',
      url: '/api/ports/ping',
      payload: { host: '127.0.0.1', port: 99999 },
    });
    assert.equal(badPing.statusCode, 400);

    const selfKill = await app.inject({
      method: 'POST',
      url: '/api/ports/kill',
      payload: { pid: process.pid },
    });
    assert.equal(selfKill.statusCode, 400);

    const sysKill = await app.inject({
      method: 'POST',
      url: '/api/ports/kill',
      payload: { pid: 4 },
    });
    assert.equal(sysKill.statusCode, 400);
  } finally {
    await app.close();
  }
});
