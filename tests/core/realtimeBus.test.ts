import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import WebSocket from 'ws';
import {
  closeRealtimeBus,
  emitRealtime,
  initRealtimeBus,
  subscribeRealtime,
} from '../../src/server/realtimeBus.js';

test('realtimeBus broadcasts events to WebSocket clients and in-process subscribers', async () => {
  const server = http.createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert(addr && typeof addr === 'object');

  initRealtimeBus(server);

  const receivedInProcess: string[] = [];
  const unsub = subscribeRealtime((ev) => {
    receivedInProcess.push(ev.channel);
  });

  const client = new WebSocket(`ws://127.0.0.1:${addr.port}/ws/realtime`);
  const receivedWs: unknown[] = [];

  await new Promise<void>((resolve, reject) => {
    client.on('error', reject);
    client.on('message', (data) => {
      const parsed = JSON.parse(data.toString('utf8')) as {
        type?: string;
        channel?: string;
      };
      receivedWs.push(parsed);
      if (parsed.type === 'connected') {
        emitRealtime({
          channel: 'http',
          timestamp: new Date().toISOString(),
          phase: 'done',
          method: 'GET',
          url: 'https://example.com',
          status: 200,
          durationMs: 12,
        });
      }
      if (parsed.channel === 'http') {
        resolve();
      }
    });
  });

  assert.equal(receivedInProcess[0], 'http');
  assert(receivedWs.some((m: unknown) => (m as { channel?: string }).channel === 'http'));

  unsub();
  client.close();
  closeRealtimeBus();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});
