import type { FastifyInstance } from 'fastify';

let svcPromise: Promise<typeof import('../services/JsonToSqlService.js')> | null = null;
const loadSvc = () => (svcPromise ??= import('../services/JsonToSqlService.js'));

export function registerJsonToSqlController(app: FastifyInstance): void {
  app.get('/api/json-to-sql/items', async () => {
    const { jsonToSqlService } = await loadSvc();
    return { items: await jsonToSqlService.listItems() };
  });

  app.post<{ Body: { name?: string; payload?: string } }>('/api/json-to-sql/items', async (req) => {
    const { jsonToSqlService } = await loadSvc();
    const item = await jsonToSqlService.createItem(req.body ?? {});
    return { item };
  });

  app.delete<{ Params: { id: string } }>('/api/json-to-sql/items/:id', async (req) => {
    const { jsonToSqlService } = await loadSvc();
    return { deleted: await jsonToSqlService.deleteItem(req.params.id) };
  });

  app.delete('/api/json-to-sql/items', async () => {
    const { jsonToSqlService } = await loadSvc();
    await jsonToSqlService.clearItems();
    return { ok: true };
  });
}
