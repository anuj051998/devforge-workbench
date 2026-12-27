import type { FastifyInstance } from 'fastify';
import type { KeyValuePair } from '../../shared/types.js';
import { projectService } from '../services/ProjectService.js';

export function registerWsSseController(app: FastifyInstance): void {
  // WebSocket Endpoints
  app.post<{ Body: { folderPath?: string; url: string; headers: KeyValuePair[] } }>(
    '/api/ws/connect',
    async (req, reply) => {
      try {
        const vars = await projectService.resolveProjectVars(req.body.folderPath);
        const { connectWs } = await import('../wsManager.js');
        return await connectWs(req.body.url, req.body.headers ?? [], vars);
      } catch (err) {
        return reply.code(400).send({
          error: err instanceof Error ? err.message : 'WebSocket connection failed',
        });
      }
    }
  );

  app.post<{ Body: { folderPath?: string; sessionId: string; data: string } }>(
    '/api/ws/send',
    async (req, reply) => {
      try {
        const vars = await projectService.resolveProjectVars(req.body.folderPath);
        const { sendWsMessage } = await import('../wsManager.js');
        return { messages: sendWsMessage(req.body.sessionId, req.body.data, vars) };
      } catch (err) {
        return reply.code(400).send({
          error: err instanceof Error ? err.message : 'WebSocket send failed',
        });
      }
    }
  );

  app.get<{ Params: { sessionId: string } }>('/api/ws/state/:sessionId', async (req) => {
    const { getWsState } = await import('../wsManager.js');
    return getWsState(req.params.sessionId);
  });

  app.post<{ Body: { sessionId: string } }>('/api/ws/disconnect', async (req) => {
    const { disconnectWs } = await import('../wsManager.js');
    disconnectWs(req.body.sessionId);
    return { ok: true };
  });

  // SSE (Server-Sent Events) Endpoints
  app.post<{ Body: { folderPath?: string; url: string; headers: KeyValuePair[] } }>(
    '/api/sse/connect',
    async (req, reply) => {
      try {
        const vars = await projectService.resolveProjectVars(req.body.folderPath);
        const { connectSse } = await import('../sseManager.js');
        return await connectSse(req.body.url, req.body.headers ?? [], vars);
      } catch (err) {
        return reply.code(400).send({
          error: err instanceof Error ? err.message : 'SSE connection failed',
        });
      }
    }
  );

  app.get<{ Params: { sessionId: string } }>('/api/sse/state/:sessionId', async (req) => {
    const { getSseState } = await import('../sseManager.js');
    return getSseState(req.params.sessionId);
  });

  app.post<{ Body: { sessionId: string } }>('/api/sse/disconnect', async (req) => {
    const { disconnectSse } = await import('../sseManager.js');
    disconnectSse(req.body.sessionId);
    return { ok: true };
  });
}
