import type { FastifyInstance } from 'fastify';
import { BadRequestError } from '../errors/HttpError.js';
import { registerFeatureGuardedRoutes } from './routes/featureGuard.js';

let svcPromise: Promise<typeof import('../services/WebhookCatcherService.js')> | null = null;
const loadSvc = () => (svcPromise ??= import('../services/WebhookCatcherService.js'));

function normalizeRecord(input: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!input || typeof input !== 'object') return out;
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (Array.isArray(v)) out[k] = v.map(String).join(', ');
    else if (v !== undefined && v !== null) out[k] = String(v);
  }
  return out;
}

export function registerWebhookCatcherController(app: FastifyInstance): void {
  registerFeatureGuardedRoutes(app, 'webhookCatcher', (scoped) => {
    scoped.get('/api/webhooks/bins', async () => {
      const { webhookCatcherService } = await loadSvc();
      return { bins: await webhookCatcherService.listBins() };
    });

    scoped.post<{
      Body: {
        name?: string;
        slug?: string;
        description?: string;
        statusCode?: number;
        responseHeaders?: Record<string, string>;
        responseBody?: string;
        secret?: string;
      };
    }>('/api/webhooks/bins', async (req) => {
      const { webhookCatcherService } = await loadSvc();
      const bin = await webhookCatcherService.createBin(req.body ?? {});
      return { bin };
    });

    scoped.put<{
      Params: { id: string };
      Body: {
        name?: string;
        description?: string;
        statusCode?: number;
        responseHeaders?: Record<string, string>;
        responseBody?: string;
        secret?: string;
      };
    }>('/api/webhooks/bins/:id', async (req) => {
      const { webhookCatcherService } = await loadSvc();
      const bin = await webhookCatcherService.updateBin(req.params.id, req.body ?? {});
      return { bin };
    });

    scoped.delete<{ Params: { id: string } }>('/api/webhooks/bins/:id', async (req) => {
      const { webhookCatcherService } = await loadSvc();
      const deleted = await webhookCatcherService.deleteBin(req.params.id);
      return { deleted };
    });

    scoped.get<{ Params: { id: string }; Querystring: { limit?: string } }>(
      '/api/webhooks/bins/:id/captures',
      async (req) => {
        const { webhookCatcherService } = await loadSvc();
        const limit = req.query.limit ? Number(req.query.limit) : 200;
        const captures = await webhookCatcherService.listCaptures(
          req.params.id,
          Number.isFinite(limit) && limit > 0 ? limit : 200
        );
        return { captures };
      }
    );

    scoped.delete<{ Params: { id: string } }>(
      '/api/webhooks/bins/:id/captures',
      async (req) => {
        const { webhookCatcherService } = await loadSvc();
        await webhookCatcherService.clearCaptures(req.params.id);
        return { ok: true };
      }
    );

    scoped.delete<{ Params: { id: string } }>(
      '/api/webhooks/captures/:id',
      async (req) => {
        const { webhookCatcherService } = await loadSvc();
        const deleted = await webhookCatcherService.deleteCapture(req.params.id);
        return { deleted };
      }
    );

    scoped.post<{ Params: { id: string }; Body: { targetUrl?: string } }>(
      '/api/webhooks/captures/:id/replay',
      async (req) => {
        if (!req.body?.targetUrl?.trim()) {
          throw new BadRequestError('targetUrl is required');
        }
        const { webhookCatcherService } = await loadSvc();
        return webhookCatcherService.replayCapture(req.params.id, req.body.targetUrl);
      }
    );

    const handleHook = async (
      req: {
        params: { slug: string; '*'?: string };
        method: string;
        url: string;
        query: unknown;
        headers: unknown;
        body: unknown;
        ip: string;
      },
      reply: {
        code: (status: number) => unknown;
        header: (k: string, v: string) => unknown;
        send: (body: string) => unknown;
      }
    ) => {
      const { webhookCatcherService } = await loadSvc();
      let rawBody = '';
      if (typeof req.body === 'string') rawBody = req.body;
      else if (Buffer.isBuffer(req.body)) rawBody = req.body.toString('utf8');
      else if (req.body !== undefined && req.body !== null) {
        rawBody = JSON.stringify(req.body);
      }

      const result = await webhookCatcherService.receiveWebhook(req.params.slug, {
        method: req.method,
        path: req.url,
        query: normalizeRecord(req.query),
        headers: normalizeRecord(req.headers),
        body: rawBody,
        ip: req.ip || '127.0.0.1',
      });

      for (const [k, v] of Object.entries(result.headers)) {
        reply.header(k, v);
      }
      reply.code(result.statusCode);
      return reply.send(result.body);
    };

    scoped.register(async (hookScope) => {
      hookScope.addContentTypeParser(
        'application/json',
        { parseAs: 'string' },
        (_req, body, done) => {
          done(null, body);
        }
      );
      hookScope.all<{ Params: { slug: string } }>('/hooks/:slug', handleHook as never);
      hookScope.all<{ Params: { slug: string; '*': string } }>('/hooks/:slug/*', handleHook as never);
    });
  });
}
