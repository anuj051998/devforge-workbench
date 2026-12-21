import fs from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import type { SavedDiagram } from '../../../shared/workbenchTypes.js';
import { registerGuardedRoutes } from './featureGuard.js';

let svcPromise: Promise<typeof import('../workbenchService.js')> | null = null;
const loadSvc = () => (svcPromise ??= import('../workbenchService.js'));

export function registerCoreWorkbenchRoutes(app: FastifyInstance): void {
  registerGuardedRoutes(app, 'workbench', (scoped) => {
    scoped.get('/diagrams', async (req) => {
      const { folderPath } = req.query as { folderPath?: string };
      if (!folderPath) return { diagrams: [] };
      const { listDiagrams } = await loadSvc();
      const diagrams = await listDiagrams(folderPath);
      return { diagrams };
    });

    scoped.post('/diagrams', async (req, reply) => {
      const body = req.body as {
        folderPath?: string;
        diagram?: Omit<SavedDiagram, 'id' | 'updatedAt'> & { id?: string };
      };
      if (!body?.folderPath || !body?.diagram) {
        return reply.code(400).send({ error: 'folderPath and diagram are required' });
      }
      const { saveDiagram } = await loadSvc();
      const saved = await saveDiagram(body.folderPath, body.diagram);
      return { diagram: saved };
    });

    scoped.delete('/diagrams/:id', async (req, reply) => {
      const { id } = req.params as { id: string };
      const { folderPath } = req.query as { folderPath?: string };
      if (!folderPath) {
        return reply.code(400).send({ error: 'folderPath is required' });
      }
      const { deleteDiagram } = await loadSvc();
      await deleteDiagram(folderPath, id);
      return { ok: true };
    });

    scoped.get('/arch-designs', async (req) => {
      const { folderPath } = req.query as { folderPath?: string };
      if (!folderPath) return { designs: [] };
      try {
        const raw = await fs.readFile(path.join(folderPath, 'arch-designs.json'), 'utf8');
        const parsed = JSON.parse(raw);
        return { designs: Array.isArray(parsed) ? parsed : [] };
      } catch {
        return { designs: [] };
      }
    });

    scoped.post('/arch-designs', async (req, reply) => {
      const body = req.body as { folderPath?: string; design?: { id: string } & Record<string, unknown> };
      if (!body?.folderPath || !body?.design?.id) {
        return reply.code(400).send({ error: 'folderPath and design are required' });
      }
      const file = path.join(body.folderPath, 'arch-designs.json');
      let list: Array<{ id: string }> = [];
      try {
        const raw = await fs.readFile(file, 'utf8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) list = parsed;
      } catch {
        // new file
      }
      const next = [body.design, ...list.filter((d) => d.id !== body.design!.id)];
      await fs.mkdir(body.folderPath, { recursive: true });
      await fs.writeFile(file, JSON.stringify(next, null, 2), 'utf8');
      return { designs: next };
    });

    scoped.delete('/arch-designs/:id', async (req, reply) => {
      const { id } = req.params as { id: string };
      const { folderPath } = req.query as { folderPath?: string };
      if (!folderPath) return reply.code(400).send({ error: 'folderPath is required' });
      const file = path.join(bodyFolder(folderPath), 'arch-designs.json');
      let list: Array<{ id: string }> = [];
      try {
        const raw = await fs.readFile(file, 'utf8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) list = parsed;
      } catch {
        return { designs: [] };
      }
      const next = list.filter((d) => d.id !== id);
      await fs.writeFile(file, JSON.stringify(next, null, 2), 'utf8');
      return { designs: next };
    });

    scoped.post('/cert/inspect', async (req) => {
      const body = req.body as { pem?: string };
      const { inspectPemCertificates } = await loadSvc();
      return inspectPemCertificates(body?.pem ?? '');
    });

    scoped.post('/json-query', async (req) => {
      const body = req.body as {
        jsonText?: string;
        mode?: 'sql' | 'jsonpath';
        queryExpr?: string;
      };
      const { queryJsonData } = await loadSvc();
      return queryJsonData(
        body?.jsonText ?? '',
        body?.mode ?? 'sql',
        body?.queryExpr ?? 'SELECT * FROM data'
      );
    });
  });
}

function bodyFolder(p: string) {
  return p;
}
