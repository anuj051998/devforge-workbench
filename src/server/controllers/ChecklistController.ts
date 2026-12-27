import type { FastifyInstance } from 'fastify';
import type { ChecklistTaskItem } from '../Entities/index.js';
import { BadRequestError } from '../errors/HttpError.js';
import { registerFeatureGuardedRoutes } from './routes/featureGuard.js';

let svcPromise: Promise<typeof import('../services/ProductivityService.js')> | null = null;
const loadSvc = () => (svcPromise ??= import('../services/ProductivityService.js'));

export function registerChecklistController(app: FastifyInstance): void {
  registerFeatureGuardedRoutes(app, 'releaseChecklist', (scoped) => {
    scoped.get<{ Querystring: { folderPath?: string } }>('/api/checklists', async (req) => {
      if (!req.query.folderPath) return { checklists: [] };
      const { productivityService } = await loadSvc();
      return { checklists: await productivityService.listChecklists(req.query.folderPath) };
    });

    scoped.post<{
      Body: {
        folderPath?: string;
        checklist?: { id?: string; title: string; items: ChecklistTaskItem[] };
      };
    }>('/api/checklists', async (req) => {
      if (!req.body?.folderPath || !req.body?.checklist) {
        throw new BadRequestError('folderPath and checklist are required');
      }
      const { productivityService } = await loadSvc();
      const checklist = await productivityService.saveChecklist(
        req.body.folderPath,
        req.body.checklist
      );
      return { checklist };
    });

    scoped.delete<{ Params: { id: string } }>('/api/checklists/:id', async (req) => {
      const { productivityService } = await loadSvc();
      return { deleted: await productivityService.deleteChecklist(req.params.id) };
    });
  });
}
