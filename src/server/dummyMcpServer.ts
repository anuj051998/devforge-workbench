import { randomUUID } from 'node:crypto';
import http from 'node:http';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import * as z from 'zod';

let dummyHttpServer: http.Server | null = null;
let dummyPort = 4312;
const transports = new Map<string, StreamableHTTPServerTransport>();

function createDemoMcpServer(): McpServer {
  const server = new McpServer({
    name: 'DevForgeWorkbench Dummy MCP',
    version: '1.0.0',
  });

  server.registerTool(
    'echo',
    {
      description: 'Echo back a message with timestamp',
      inputSchema: {
        message: z.string().describe('Message to echo'),
      },
    },
    async ({ message }) => ({
      content: [
        {
          type: 'text',
          text: JSON.stringify({ echo: message, timestamp: new Date().toISOString() }, null, 2),
        },
      ],
    })
  );

  server.registerTool(
    'add',
    {
      description: 'Add two numbers together',
      inputSchema: {
        a: z.number().describe('First number'),
        b: z.number().describe('Second number'),
      },
    },
    async ({ a, b }) => ({
      content: [{ type: 'text', text: `${a} + ${b} = ${a + b}` }],
    })
  );

  server.registerTool(
    'generate_mock_user',
    {
      description: 'Generate a realistic mock user payload',
      inputSchema: {
        role: z.string().optional().describe('Optional role (admin, developer, viewer)'),
      },
    },
    async ({ role }) => ({
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              id: randomUUID(),
              name: 'Ada Lovelace',
              email: `ada.${Math.floor(Math.random() * 1000)}@example.com`,
              role: role || 'developer',
              createdAt: new Date().toISOString(),
            },
            null,
            2
          ),
        },
      ],
    })
  );

  server.registerResource(
    'demo-readme',
    'DevForgeWorkbench://demo/readme',
    {
      title: 'Dummy MCP Readme',
      description: 'Documentation for the built-in DevForgeWorkbench Dummy MCP server',
      mimeType: 'text/plain',
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          text: 'DevForgeWorkbench Built-in Dummy MCP Server\nTools: echo, add, generate_mock_user\nPrompts: summarize_api',
        },
      ],
    })
  );

  server.registerResource(
    'demo-config',
    'DevForgeWorkbench://demo/config',
    {
      title: 'Dummy MCP Config',
      description: 'Sample JSON configuration resource',
      mimeType: 'application/json',
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          text: JSON.stringify({ environment: 'local-dummy', version: '1.0.0', healthy: true }, null, 2),
        },
      ],
    })
  );

  server.registerPrompt(
    'summarize_api',
    {
      description: 'Generate a prompt to summarize an API endpoint',
      argsSchema: {
        endpoint: z.string().describe('Endpoint path or URL'),
      },
    },
    async ({ endpoint }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: `Summarize the request/response contract and edge cases for endpoint: ${endpoint}`,
          },
        },
      ],
    })
  );

  return server;
}

export async function startDummyMcpServer(port = 4312): Promise<{
  running: boolean;
  port: number;
  url: string;
}> {
  await stopDummyMcpServer();
  dummyPort = port;

  dummyHttpServer = http.createServer(async (req, res) => {
    const parsedUrl = new URL(req.url ?? '/', `http://127.0.0.1:${port}`);
    if (parsedUrl.pathname !== '/mcp') {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Use /mcp endpoint' }));
      return;
    }

    const sessionIdHeader = req.headers['mcp-session-id'];
    const sessionId = Array.isArray(sessionIdHeader)
      ? sessionIdHeader[0]
      : sessionIdHeader;

    let body: unknown = undefined;
    if (req.method === 'POST') {
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(chunk as Buffer);
      const raw = Buffer.concat(chunks).toString('utf8');
      if (raw.trim()) {
        try {
          body = JSON.parse(raw);
        } catch {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Invalid JSON body' }));
          return;
        }
      }
    }

    let transport = sessionId ? transports.get(sessionId) : undefined;
    if (!transport) {
      transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => randomUUID(),
        onsessioninitialized: (sid) => {
          transports.set(sid, transport!);
        },
      });
      transport.onclose = () => {
        if (transport?.sessionId) transports.delete(transport.sessionId);
      };
      const server = createDemoMcpServer();
      await server.connect(transport);
    }

    await transport.handleRequest(req, res, body);
  });

  await new Promise<void>((resolve, reject) => {
    dummyHttpServer!.once('error', reject);
    dummyHttpServer!.listen(port, '127.0.0.1', () => resolve());
  });

  return getDummyMcpStatus();
}

export async function stopDummyMcpServer(): Promise<{
  running: boolean;
  port: number;
  url: string;
}> {
  for (const t of transports.values()) {
    try {
      await t.close();
    } catch {
      // ignore
    }
  }
  transports.clear();
  if (dummyHttpServer) {
    await new Promise<void>((resolve) => dummyHttpServer!.close(() => resolve()));
    dummyHttpServer = null;
  }
  return getDummyMcpStatus();
}

export function getDummyMcpStatus() {
  return {
    running: Boolean(dummyHttpServer),
    port: dummyPort,
    url: `http://127.0.0.1:${dummyPort}/mcp`,
  };
}
