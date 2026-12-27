import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createDevForgeMcpServer } from '../../src/server/devForgeMcpServer.js';

describe('DevForgeWorkbench Agent MCP Server', () => {
  let tmpDir = '';

  after(async () => {
    if (tmpDir) {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('lists all 16 tools and executes collection, request, flow, and OpenAPI export tools', async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'DevForgeWorkbench-mcp-test-'));

    const server = createDevForgeMcpServer();
    const client = new Client(
      { name: 'DevForgeWorkbench-mcp-test-client', version: '1.0.0' },
      { capabilities: {} }
    );
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

    try {
      const toolsRes = await client.listTools();
      const names = toolsRes.tools.map((t) => t.name);
      assert.ok(names.includes('get_workspace'));
      assert.ok(names.includes('create_collection'));
      assert.ok(names.includes('create_request'));
      assert.ok(names.includes('create_flow'));
      assert.ok(names.includes('export_openapi'));
      assert.ok(names.includes('run_shadow_replay'));
      assert.ok(names.includes('check_contract_drift'));
      assert.ok(names.includes('query_json'));
      assert.ok(names.includes('generate_sequence_diagram'));
      assert.ok(names.includes('traffic_to_flow'));
      assert.ok(names.includes('start_proxy_capture'));
      assert.ok(names.includes('stop_proxy_capture'));
      assert.equal(names.length, 23);

      const parseText = (res: { content: Array<{ type: string; text?: string }> }) => {
        const text = res.content.find((c) => c.type === 'text')?.text ?? '{}';
        return JSON.parse(text);
      };

      const colRes = parseText(
        (await client.callTool({
          name: 'create_collection',
          arguments: { folderPath: tmpDir, name: 'Agent Test API' },
        })) as { content: Array<{ type: string; text?: string }> }
      );
      assert.ok(colRes.collection?.id);
      const collectionId = colRes.collection.id as string;

      const reqRes = parseText(
        (await client.callTool({
          name: 'create_request',
          arguments: {
            folderPath: tmpDir,
            collectionId,
            name: 'Get Users',
            method: 'GET',
            url: 'https://api.example.com/users?limit=10',
          },
        })) as { content: Array<{ type: string; text?: string }> }
      );
      assert.ok(reqRes.request?.id);

      const flowRes = parseText(
        (await client.callTool({
          name: 'create_flow',
          arguments: {
            folderPath: tmpDir,
            name: 'Smoke Flow',
            steps: [
              {
                name: 'Fetch Users',
                method: 'GET',
                url: 'https://api.example.com/users',
                assertStatus: 200,
              },
            ],
          },
        })) as { content: Array<{ type: string; text?: string }> }
      );
      assert.ok(flowRes.flow?.id);

      const flowsList = parseText(
        (await client.callTool({
          name: 'list_flows',
          arguments: { folderPath: tmpDir },
        })) as { content: Array<{ type: string; text?: string }> }
      );
      assert.equal(flowsList.flows.length, 1);

      const openapiRes = parseText(
        (await client.callTool({
          name: 'export_openapi',
          arguments: { folderPath: tmpDir, collectionId },
        })) as { content: Array<{ type: string; text?: string }> }
      );
      assert.equal(openapiRes.openapi, '3.0.3');
      assert.ok(openapiRes.paths?.['/users']?.get);

      const delRes = parseText(
        (await client.callTool({
          name: 'delete_collection',
          arguments: { folderPath: tmpDir, collectionId },
        })) as { content: Array<{ type: string; text?: string }> }
      );
      assert.equal(delRes.deleted, true);
    } finally {
      await client.close();
      await server.close();
    }
  });
});
