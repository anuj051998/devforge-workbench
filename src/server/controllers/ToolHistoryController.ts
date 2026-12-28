import type { FastifyInstance } from 'fastify';
import { toolHistoryService } from '../services/ToolHistoryService.js';

export function registerToolHistoryController(app: FastifyInstance): void {
  app.get<{ Querystring: { tool: string; limit?: string } }>(
    '/api/tool-history',
    async (req, reply) => {
      if (!req.query.tool?.trim()) {
        return reply.code(400).send({ error: 'tool query parameter is required' });
      }
      const limit = req.query.limit ? Number(req.query.limit) || 200 : 200;
      const items = await toolHistoryService.list(req.query.tool.trim(), limit);
      return { items };
    }
  );

  app.post<{
    Body: { tool: string; summary: string; request: unknown; response: unknown; id?: string };
  }>('/api/tool-history', async (req, reply) => {
    if (!req.body?.tool?.trim()) {
      return reply.code(400).send({ error: 'tool is required' });
    }
    const item = await toolHistoryService.record(
      req.body.tool.trim(),
      req.body.summary ?? '',
      req.body.request ?? null,
      req.body.response ?? null,
      req.body.id
    );
    return { item };
  });

  app.delete<{ Querystring: { tool: string } }>(
    '/api/tool-history',
    async (req, reply) => {
      if (!req.query.tool?.trim()) {
        return reply.code(400).send({ error: 'tool query parameter is required' });
      }
      const deleted = await toolHistoryService.clear(req.query.tool.trim());
      return { ok: true, deleted };
    }
  );

  app.get<{ Querystring: { key: string } }>(
    '/api/tool-history/session',
    async (req, reply) => {
      const key = req.query.key?.trim();
      if (!key) {
        return reply.code(400).send({ error: 'key query parameter is required' });
      }
      const items = await toolHistoryService.list('__ui_session__', 200);
      const found = items.find((i) => i.id === key || i.summary === key);
      return { session: found?.response ?? null };
    }
  );

  app.put<{ Body: { key: string; session: unknown } }>(
    '/api/tool-history/session',
    async (req, reply) => {
      const key = req.body?.key?.trim();
      if (!key) {
        return reply.code(400).send({ error: 'key is required' });
      }
      await toolHistoryService.record(
        '__ui_session__',
        key,
        null,
        req.body.session ?? null,
        key
      );
      return { ok: true };
    }
  );

  app.delete<{ Params: { id: string } }>(
    '/api/tool-history/:id',
    async (req) => {
      const deleted = await toolHistoryService.deleteOne(req.params.id);
      return { ok: true, deleted };
    }
  );
}
