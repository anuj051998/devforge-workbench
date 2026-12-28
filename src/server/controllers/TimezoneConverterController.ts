import type { FastifyInstance } from 'fastify';

let svcPromise: Promise<typeof import('../services/TimezoneConverterService.js')> | null = null;
const loadSvc = () => (svcPromise ??= import('../services/TimezoneConverterService.js'));

export function registerTimezoneConverterController(app: FastifyInstance): void {
  app.get('/api/timezone-converter/items', async () => {
    const { timezoneConverterService } = await loadSvc();
    return { items: await timezoneConverterService.listItems() };
  });

  app.post<{ Body: { name?: string; payload?: string } }>('/api/timezone-converter/items', async (req) => {
    const { timezoneConverterService } = await loadSvc();
    const item = await timezoneConverterService.createItem(req.body ?? {});
    return { item };
  });

  app.delete<{ Params: { id: string } }>('/api/timezone-converter/items/:id', async (req) => {
    const { timezoneConverterService } = await loadSvc();
    return { deleted: await timezoneConverterService.deleteItem(req.params.id) };
  });

  app.delete('/api/timezone-converter/items', async () => {
    const { timezoneConverterService } = await loadSvc();
    await timezoneConverterService.clearItems();
    return { ok: true };
  });
}
