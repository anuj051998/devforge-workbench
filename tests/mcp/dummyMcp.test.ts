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
        name: 'LocalPost Dummy MCP',
        transport: 'http',
        url: started.url,
        headers: [],
      },
      {}
    );
    sessionId = session.sessionId;

    assert(session.tools.some((t) => t.name === 'add'));
    assert(session.tools.some((t) => t.name === 'echo'));
    assert(session.resources.some((r) => r.uri === 'localpost://demo/config'));
    assert(session.prompts.some((p) => p.name === 'summarize_api'));

    const addRes = await callMcpTool(
      sessionId,
      'add',
      JSON.stringify({ a: 7, b: 5 }),
      {}
    );
    const addText = JSON.stringify(addRes.result);
    assert(addText.includes('7 + 5 = 12'));

    const resData = await readMcpResource(sessionId, 'localpost://demo/config');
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
