import assert from 'node:assert/strict';
import test from 'node:test';
import {
  startDummyMcpServer,
  stopDummyMcpServer,
} from '../../src/server/dummyMcpServer.js';
import {
  callMcpTool,
  connectMcpServer,
  disconnectMcpServer,
  getMcpPrompt,
  readMcpResource,
} from '../../src/server/mcpManager.js';

test('dummyMcpServer connects via Streamable HTTP and executes tools, resources, and prompts', async () => {
  const port = 4441;
  const started = await startDummyMcpServer(port);
  assert.equal(started.running, true);

  let sessionId = '';
  try {
    const session = await connectMcpServer(
      {
        id: 'dummy-1',
        name: 'DevForgeWorkbench Dummy MCP',
        transport: 'http',
        url: started.url,
        headers: [],
      },
      {}
    );
    sessionId = session.sessionId;

    assert(session.tools.some((t) => t.name === 'add'));
    assert(session.tools.some((t) => t.name === 'echo'));
    assert(session.resources.some((r) => r.uri === 'DevForgeWorkbench://demo/config'));
    assert(session.prompts.some((p) => p.name === 'summarize_api'));

    const addRes = await callMcpTool(
      sessionId,
      'add',
      JSON.stringify({ a: 7, b: 5 }),
      {}
    );
    const addText = JSON.stringify(addRes.result);
    assert(addText.includes('7 + 5 = 12'));

    const resData = await readMcpResource(sessionId, 'DevForgeWorkbench://demo/config');
    assert(JSON.stringify(resData.result).includes('local-dummy'));

    const promptData = await getMcpPrompt(
      sessionId,
      'summarize_api',
      JSON.stringify({ endpoint: '/api/users' })
    );
    assert(JSON.stringify(promptData.result).includes('/api/users'));
  } finally {
    if (sessionId) await disconnectMcpServer(sessionId);
    await stopDummyMcpServer();
  }
});

test('connectMcpServer supports bare IP URLs and reports detailed transport errors', async () => {
  const port = 4442;
  await startDummyMcpServer(port);
  let sessionId = '';
  try {
    const session = await connectMcpServer(
      {
        id: 'dummy-bare-ip',
        name: 'Bare IP MCP',
        transport: 'http',
        url: `127.0.0.1:${port}/mcp`,
        headers: [],
      },
      {}
    );
    sessionId = session.sessionId;
    assert(session.tools.length > 0);
  } finally {
    if (sessionId) await disconnectMcpServer(sessionId);
    await stopDummyMcpServer();
  }

  await assert.rejects(
    () =>
      connectMcpServer(
        {
          id: 'dummy-fail',
          name: 'Unreachable MCP',
          transport: 'http',
          url: 'https://127.0.0.1:49999/mcp',
          headers: [],
        },
        {}
      ),
    (err: unknown) => {
      const msg = err instanceof Error ? err.message : String(err);
      return msg.includes('Streamable HTTP:') && msg.includes('SSE:');
    }
  );
});
