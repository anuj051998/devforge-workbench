import type { FastifyInstance } from 'fastify';
import type { SavedDiagram } from '../../shared/workbenchTypes.js';
import {
  deleteDiagram,
  inspectPemCertificates,
  listDiagrams,
  queryJsonData,
  saveDiagram,
} from './workbenchService.js';

export async function workbenchController(app: FastifyInstance): Promise<void> {
  app.get('/diagrams', async (req) => {
    const { folderPath } = req.query as { folderPath?: string };
    if (!folderPath) return { diagrams: [] };
    const diagrams = await listDiagrams(folderPath);
    return { diagrams };
  });

  app.post('/diagrams', async (req, reply) => {
    const body = req.body as {
      folderPath?: string;
      diagram?: Omit<SavedDiagram, 'id' | 'updatedAt'> & { id?: string };
    };
    if (!body?.folderPath || !body?.diagram) {
      return reply.code(400).send({ error: 'folderPath and diagram are required' });
    }
    const saved = await saveDiagram(body.folderPath, body.diagram);
    return { diagram: saved };
  });

  app.delete('/diagrams/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const { folderPath } = req.query as { folderPath?: string };
    if (!folderPath) {
      return reply.code(400).send({ error: 'folderPath is required' });
    }
    await deleteDiagram(folderPath, id);
    return { ok: true };
  });

  app.post('/cert/inspect', async (req) => {
    const body = req.body as { pem?: string };
    return inspectPemCertificates(body?.pem ?? '');
  });

  app.post('/json-query', async (req) => {
    const body = req.body as {
      jsonText?: string;
      mode?: 'sql' | 'jsonpath';
      queryExpr?: string;
    };
    return queryJsonData(
      body?.jsonText ?? '',
      body?.mode ?? 'sql',
      body?.queryExpr ?? 'SELECT * FROM data'
    );
  });
}
