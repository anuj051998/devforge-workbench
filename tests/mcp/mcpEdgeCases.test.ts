import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { SSEServerTransport } from '@modelcontextprotocol/sdk/server/sse.js';
import { connectMcpServer, disconnectMcpServer } from '../../src/server/mcpManager.js';

test('connectMcpServer falls back from Streamable HTTP to legacy SSE when POST /mcp returns 405', async () => {
  const mcp = new McpServer({ name: 'Legacy SSE MCP', version: '1.0.0' });
  mcp.registerTool('ping_sse', { description: 'Ping via SSE' }, async () => ({
    content: [{ type: 'text', text: 'pong' }],
  }));

  const sseTransports = new Map<string, SSEServerTransport>();
  const srv = http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
    if (reqUrl.pathname === '/sse' && req.method === 'POST') {
      // Simulate server that does not support Streamable HTTP POST on /sse
      res.writeHead(405).end('Method Not Allowed');
      return;
    }
    if (reqUrl.pathname === '/sse' && req.method === 'GET') {
      const transport = new SSEServerTransport('/messages', res);
      sseTransports.set(transport.sessionId, transport);
      await mcp.connect(transport);
      return;
    }
    if (reqUrl.pathname === '/messages' && req.method === 'POST') {
      const sid = reqUrl.searchParams.get('sessionId') ?? '';
      const transport = sseTransports.get(sid);
      if (!transport) {
        res.writeHead(404).end();
        return;
      }
      const chunks: Buffer[] = [];
      for await (const ch of req) chunks.push(ch as Buffer);
      const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      await transport.handlePostMessage(req, res, parsed);
      return;
    }
    res.writeHead(404).end();
  });

  await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', () => resolve()));
  let sessionId = '';
  try {
    const { port } = srv.address() as { port: number };
    const session = await connectMcpServer(
      {
        id: 'sse-fallback-1',
        name: 'Legacy SSE Server',
        transport: 'http',
        url: `http://127.0.0.1:${port}/sse`,
        headers: [],
      },
      {}
    );
    sessionId = session.sessionId;
    assert.equal(session.serverName, 'Legacy SSE MCP');
    assert.ok(session.tools.some((t) => t.name === 'ping_sse'));
  } finally {
    if (sessionId) await disconnectMcpServer(sessionId);
    for (const t of sseTransports.values()) {
      await t.close().catch(() => {});
    }
    await mcp.close().catch(() => {});
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }
});
