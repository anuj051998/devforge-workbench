import type { FastifyInstance } from 'fastify';

let sbPromise: Promise<typeof import('../serviceBusEmulator.js')> | null = null;
const loadSb = () => (sbPromise ??= import('../serviceBusEmulator.js'));

export function registerServiceBusController(app: FastifyInstance): void {
  app.get('/api/service-bus/status', async () => {
    const { serviceBusEmulator } = await loadSb();
    return serviceBusEmulator.getStatus();
  });

  app.post<{ Body: { port?: number } }>('/api/service-bus/start', async (req) => {
    const port = Number(req.body?.port) || 5672;
    const { serviceBusEmulator } = await loadSb();
    return serviceBusEmulator.start(port);
  });

  app.post('/api/service-bus/stop', async () => {
    const { serviceBusEmulator } = await loadSb();
    return serviceBusEmulator.stop();
  });

  app.post<{ Body: { name: string; kind?: 'queue' | 'topic' } }>(
    '/api/service-bus/entities',
    async (req, reply) => {
      const name = req.body?.name?.trim();
      if (!name) return reply.code(400).send({ error: 'Entity name is required' });
      const { serviceBusEmulator } = await loadSb();
      const entity = serviceBusEmulator.createEntity(name, req.body.kind || 'queue');
      return { entity, status: serviceBusEmulator.getStatus() };
    }
  );

  app.delete<{ Params: { name: string } }>(
    '/api/service-bus/entities/:name',
    async (req) => {
      const { serviceBusEmulator } = await loadSb();
      const deleted = serviceBusEmulator.deleteEntity(req.params.name);
      return { deleted, status: serviceBusEmulator.getStatus() };
    }
  );

  app.get<{ Params: { name: string } }>(
    '/api/service-bus/entities/:name/messages',
    async (req) => {
      const { serviceBusEmulator } = await loadSb();
      return { messages: serviceBusEmulator.getMessages(req.params.name) };
    }
  );

  app.post<{
    Params: { name: string };
    Body: {
      body: unknown;
      contentType?: string;
      messageId?: string;
      correlationId?: string;
      sessionId?: string;
      subject?: string;
      applicationProperties?: Record<string, unknown>;
      source?: 'amqp' | 'http' | 'ui';
    };
  }>('/api/service-bus/entities/:name/messages', async (req) => {
    const { serviceBusEmulator } = await loadSb();
    const message = serviceBusEmulator.pushMessage(req.params.name, {
      ...req.body,
      source: req.body?.source || 'http',
    });
    return { message, status: serviceBusEmulator.getStatus() };
  });

  app.post<{ Params: { name: string } }>(
    '/api/service-bus/entities/:name/purge',
    async (req) => {
      const { serviceBusEmulator } = await loadSb();
      const purged = serviceBusEmulator.purgeEntity(req.params.name);
      return { purged, status: serviceBusEmulator.getStatus() };
    }
  );

  app.post<{ Params: { name: string; id: string }; Body: { reason?: string } }>(
    '/api/service-bus/entities/:name/messages/:id/deadletter',
    async (req) => {
      const { serviceBusEmulator } = await loadSb();
      const ok = serviceBusEmulator.deadLetterMessage(
        req.params.name,
        req.params.id,
        req.body?.reason
      );
      return { ok, status: serviceBusEmulator.getStatus() };
    }
  );

  app.post<{ Params: { name: string; id: string } }>(
    '/api/service-bus/entities/:name/messages/:id/requeue',
    async (req) => {
      const { serviceBusEmulator } = await loadSb();
      const ok = serviceBusEmulator.requeueMessage(req.params.name, req.params.id);
      return { ok, status: serviceBusEmulator.getStatus() };
    }
  );

  app.delete<{ Params: { name: string; id: string } }>(
    '/api/service-bus/entities/:name/messages/:id',
    async (req) => {
      const { serviceBusEmulator } = await loadSb();
      const ok = serviceBusEmulator.deleteMessage(req.params.name, req.params.id);
      return { ok, status: serviceBusEmulator.getStatus() };
    }
  );
}
