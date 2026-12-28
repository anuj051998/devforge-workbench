import type { FastifyInstance } from 'fastify';

let svcPromise: Promise<typeof import('../services/StackTraceAnalyzerService.js')> | null = null;
const loadSvc = () => (svcPromise ??= import('../services/StackTraceAnalyzerService.js'));

export function registerStackTraceAnalyzerController(app: FastifyInstance): void {
  app.get('/api/stack-trace-analyzer/items', async () => {
    const { stackTraceAnalyzerService } = await loadSvc();
    return { items: await stackTraceAnalyzerService.listItems() };
  });

  app.post<{ Body: { name?: string; payload?: string } }>('/api/stack-trace-analyzer/items', async (req) => {
    const { stackTraceAnalyzerService } = await loadSvc();
    const item = await stackTraceAnalyzerService.createItem(req.body ?? {});
    return { item };
  });

  app.delete<{ Params: { id: string } }>('/api/stack-trace-analyzer/items/:id', async (req) => {
    const { stackTraceAnalyzerService } = await loadSvc();
    return { deleted: await stackTraceAnalyzerService.deleteItem(req.params.id) };
  });

  app.delete('/api/stack-trace-analyzer/items', async () => {
    const { stackTraceAnalyzerService } = await loadSvc();
    await stackTraceAnalyzerService.clearItems();
    return { ok: true };
  });
}
