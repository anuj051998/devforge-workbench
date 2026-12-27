import type { FastifyInstance } from 'fastify';
import type { McpServerProfile } from '../../shared/types.js';

let mcpSvcPromise: Promise<typeof import('../services/McpService.js')> | null = null;
const loadMcpSvc = () => (mcpSvcPromise ??= import('../services/McpService.js'));

export async function stopBuiltinMcp(): Promise<void> {
  if (!mcpSvcPromise) return;
  const { mcpService } = await mcpSvcPromise;
  await mcpService.stopBuiltin();
}

export function registerMcpController(app: FastifyInstance): void {
  app.get<{ Querystring: { folderPath: string } }>('/api/mcp/profiles', async (req) => {
    const { mcpService } = await loadMcpSvc();
    return { profiles: await mcpService.getProfiles(req.query.folderPath) };
  });

  app.put<{ Body: { folderPath: string; profiles: McpServerProfile[] } }>(
    '/api/mcp/profiles',
    async (req) => {
      const { mcpService } = await loadMcpSvc();
      return {
        profiles: await mcpService.saveProfiles(
          req.body.folderPath,
          req.body.profiles
        ),
      };
    }
  );

  app.get<{ Querystring: { folderPath: string } }>(
    '/api/mcp/folder-envs',
    async (req) => {
      const fp = req.query.folderPath;
      if (!fp) return { folderEnvs: [] };
      const { mcpService } = await loadMcpSvc();
      return { folderEnvs: await mcpService.getFolderEnvs(fp) };
    }
  );

  app.put<{ Body: { folderPath: string; folderEnvs: unknown[] } }>(
    '/api/mcp/folder-envs',
    async (req, reply) => {
      const fp = req.body?.folderPath;
      if (!fp) return reply.code(400).send({ error: 'folderPath is required' });
      const { mcpService } = await loadMcpSvc();
      const folderEnvs = await mcpService.saveFolderEnvs(
        fp,
        req.body.folderEnvs ?? []
      );
      return { folderEnvs };
    }
  );

  app.post<{ Body: { folderPath?: string; profile: McpServerProfile } }>(
    '/api/mcp/connect',
    async (req, reply) => {
      try {
        const { mcpService } = await loadMcpSvc();
        const session = await mcpService.connect(req.body.profile, req.body.folderPath);
        return { session };
      } catch (err) {
        return reply.code(400).send({
          error: err instanceof Error ? err.message : 'Failed to connect to MCP server',
        });
      }
    }
  );

  app.post<{ Body: { sessionId: string } }>('/api/mcp/disconnect', async (req) => {
    const { mcpService } = await loadMcpSvc();
    await mcpService.disconnect(req.body.sessionId);
    return { ok: true };
  });

  app.post<{
    Body: { folderPath?: string; sessionId: string; name: string; argsJson: string };
  }>('/api/mcp/call-tool', async (req, reply) => {
    try {
      const { mcpService } = await loadMcpSvc();
      return await mcpService.callTool(
        req.body.sessionId,
        req.body.name,
        req.body.argsJson,
        req.body.folderPath
      );
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : 'MCP tool call failed',
      });
    }
  });

  app.post<{ Body: { sessionId: string; uri: string } }>(
    '/api/mcp/read-resource',
    async (req, reply) => {
      try {
        const { mcpService } = await loadMcpSvc();
        return await mcpService.readResource(req.body.sessionId, req.body.uri);
      } catch (err) {
        return reply.code(400).send({
          error: err instanceof Error ? err.message : 'MCP resource read failed',
        });
      }
    }
  );

  app.post<{ Body: { sessionId: string; name: string; argsJson: string } }>(
    '/api/mcp/get-prompt',
    async (req, reply) => {
      try {
        const { mcpService } = await loadMcpSvc();
        return await mcpService.getPrompt(
          req.body.sessionId,
          req.body.name,
          req.body.argsJson
        );
      } catch (err) {
        return reply.code(400).send({
          error: err instanceof Error ? err.message : 'MCP prompt fetch failed',
        });
      }
    }
  );

  app.get<{ Params: { sessionId: string } }>('/api/mcp/logs/:sessionId', async (req) => {
    const { mcpService } = await loadMcpSvc();
    return { logs: mcpService.getLogs(req.params.sessionId) };
  });

  app.get('/api/mcp/dummy/status', async () => {
    const { mcpService } = await loadMcpSvc();
    return mcpService.getDummyStatus();
  });

  app.post<{ Body: { port?: number } }>('/api/mcp/dummy/start', async (req) => {
    const { mcpService } = await loadMcpSvc();
    return mcpService.startDummy(req.body?.port ?? 4312);
  });

  app.post('/api/mcp/dummy/stop', async () => {
    const { mcpService } = await loadMcpSvc();
    return mcpService.stopDummy();
  });

  app.post<{
    Body: {
      folderPath?: string;
      sessionId: string;
      toolName: string;
      argsJson: string;
      concurrency: number;
      totalRequests: number;
    };
  }>('/api/mcp/load-test', async (req, reply) => {
    try {
      const { mcpService } = await loadMcpSvc();
      const result = await mcpService.loadTest(req.body);
      return { result };
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : 'MCP load test failed',
      });
    }
  });

  app.get('/api/mcp/builtin/status', async () => {
    const { mcpService } = await loadMcpSvc();
    return mcpService.getBuiltinStatus();
  });
  app.post('/api/mcp/builtin/start', async () => {
    const { mcpService } = await loadMcpSvc();
    return mcpService.startBuiltin();
  });
  app.post('/api/mcp/builtin/stop', async () => {
    const { mcpService } = await loadMcpSvc();
    return mcpService.stopBuiltin();
  });

  app.all('/mcp', async (req, reply) => {
    const { mcpService } = await loadMcpSvc();
    if (!mcpService.isBuiltinRunning()) {
      return reply.code(503).send({
        error:
          'Built-in MCP server is stopped. Start it from MCP Studio to accept connections.',
      });
    }
    const sessionId = req.headers['mcp-session-id'] as string | undefined;
    reply.hijack();
    await mcpService.handleBuiltinRequest(sessionId, req.raw, reply.raw, req.body);
  });
}
