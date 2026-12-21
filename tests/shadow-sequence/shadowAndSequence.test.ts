import assert from 'node:assert/strict';
import http from 'node:http';
import { describe, it } from 'node:test';
import {
  buildAutoWiredFlowFromTraffic,
  generateSequenceDiagram,
} from '../../src/server/controllers/sequenceGeneratorService.js';
import { runShadowReplay } from '../../src/server/controllers/shadowReplayService.js';

function startJsonServer(
  handler: (url: string) => { status: number; body: unknown }
): Promise<{ url: string; close: () => Promise<void> }> {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const { status, body } = handler(req.url ?? '/');
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    });
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address() as { port: number };
      resolve({
        url: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise<void>((r) => srv.close(() => r())),
      });
    });
  });
}

describe('shadowReplayService & sequenceGeneratorService', () => {
  it('detects match (with ignoreFields), drift, and breaking changes across two targets', async () => {
    const base = await startJsonServer((url) => {
      if (url === '/ok') return { status: 200, body: { id: 1, name: 'alice', timestamp: 't1' } };
      if (url === '/drift') return { status: 200, body: { id: 1, version: 'v1' } };
      return { status: 200, body: { id: 1, email: 'a@b.com', role: 'admin' } };
    });

    const shadow = await startJsonServer((url) => {
      if (url === '/ok') return { status: 200, body: { id: 1, name: 'alice', timestamp: 't2' } };
      if (url === '/drift') return { status: 200, body: { id: 1, version: 'v2' } };
      return { status: 200, body: { id: 1, email: 'a@b.com' } };
    });

    try {
      const res = await runShadowReplay({
        baseUrlA: base.url,
        baseUrlB: shadow.url,
        ignoreFields: ['timestamp'],
        requests: [
          { id: 'r1', name: 'OK', method: 'GET', urlOrPath: '/ok' },
          { id: 'r2', name: 'Drift', method: 'GET', urlOrPath: '/drift' },
          { id: 'r3', name: 'Breaking', method: 'GET', urlOrPath: '/break' },
        ],
      });

      assert.equal(res.summary.total, 3);
      assert.equal(res.summary.matches, 1);
      assert.equal(res.summary.drifts, 1);
      assert.equal(res.summary.breaking, 1);
      assert.equal(res.results[0].verdict, 'match');
      assert.equal(res.results[1].verdict, 'drift');
      assert.equal(res.results[2].verdict, 'breaking');
      assert.equal(res.results[2].diffs[0].kind, 'missing_in_shadow');
    } finally {
      await base.close();
      await shadow.close();
    }
  });

  it('generates Mermaid sequence diagrams and auto-wires captured traffic into a Flow', () => {
    const traffic = [
      {
        id: 'c1',
        method: 'POST' as const,
        url: 'http://localhost:5000/api/auth/login',
        status: 200,
        durationMs: 24,
        responseBody: JSON.stringify({ token: 'tok_abc123', userId: 'usr_99' }),
      },
      {
        id: 'c2',
        method: 'GET' as const,
        url: 'http://localhost:5000/api/orders/usr_99',
        status: 500,
        durationMs: 85,
        requestHeaders: { Authorization: 'Bearer tok_abc123' },
        responseBody: JSON.stringify({ error: 'db timeout' }),
      },
    ];

    const seq = generateSequenceDiagram({
      items: traffic,
      groupBy: 'prefix',
      clientLabel: 'Web App',
    });

    assert.match(seq.mermaidCode, /^sequenceDiagram/);
    assert.match(seq.mermaidCode, /auth-svc/);
    assert.match(seq.mermaidCode, /orders-svc/);
    assert.match(seq.mermaidCode, /Note over/);
    assert.equal(seq.callCount, 2);
    assert.equal(seq.errorCount, 1);

    const flow = buildAutoWiredFlowFromTraffic(traffic, 'Auth to Orders');
    assert.equal(flow.name, 'Auth to Orders');
    assert.equal(flow.steps.length, 2);
    assert.ok((flow.steps[0].extractions?.length ?? 0) >= 1);
  });
});
