import type { FastifyInstance } from 'fastify';
import { BadRequestError } from '../errors/HttpError.js';
import { registerFeatureGuardedRoutes } from './routes/featureGuard.js';

let svcPromise: Promise<typeof import('../services/ProductivityService.js')> | null = null;
const loadSvc = () => (svcPromise ??= import('../services/ProductivityService.js'));

export function registerSmartNotesController(app: FastifyInstance): void {
  registerFeatureGuardedRoutes(app, 'smartNotes', (scoped) => {
    scoped.get<{ Querystring: { folderPath?: string } }>('/api/notes', async (req) => {
      if (!req.query.folderPath) return { notes: [] };
      const { productivityService } = await loadSvc();
      return { notes: await productivityService.listNotes(req.query.folderPath) };
    });

    scoped.post<{
      Body: {
        folderPath?: string;
        note?: { id?: string; title: string; content: string; tags: string[]; pinned: boolean };
      };
    }>('/api/notes', async (req) => {
      if (!req.body?.folderPath || !req.body?.note) {
        throw new BadRequestError('folderPath and note are required');
      }
      const { productivityService } = await loadSvc();
      const note = await productivityService.saveNote(req.body.folderPath, req.body.note);
      return { note };
    });

    scoped.delete<{ Params: { id: string } }>('/api/notes/:id', async (req) => {
      const { productivityService } = await loadSvc();
      return { deleted: await productivityService.deleteNote(req.params.id) };
    });
  });
}
