import type { FastifyInstance } from 'fastify';

let svcPromise: Promise<typeof import('../services/ImageColorPickerService.js')> | null = null;
const loadSvc = () => (svcPromise ??= import('../services/ImageColorPickerService.js'));

export function registerImageColorPickerController(app: FastifyInstance): void {
  app.get('/api/image-color-picker/items', async () => {
    const { imageColorPickerService } = await loadSvc();
    return { items: await imageColorPickerService.listItems() };
  });

  app.post<{ Body: { name?: string; payload?: string } }>('/api/image-color-picker/items', async (req) => {
    const { imageColorPickerService } = await loadSvc();
    const item = await imageColorPickerService.createItem(req.body ?? {});
    return { item };
  });

  app.delete<{ Params: { id: string } }>('/api/image-color-picker/items/:id', async (req) => {
    const { imageColorPickerService } = await loadSvc();
    return { deleted: await imageColorPickerService.deleteItem(req.params.id) };
  });

  app.delete('/api/image-color-picker/items', async () => {
    const { imageColorPickerService } = await loadSvc();
    await imageColorPickerService.clearItems();
    return { ok: true };
  });
}
