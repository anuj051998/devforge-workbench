import type { FastifyInstance } from 'fastify';
import type {
  SavedDiagram,
  SequenceGeneratePayload,
  SequenceTrafficItem,
  ShadowReplayPayload,
} from '../../shared/workbenchTypes.js';
import { getFlows, saveFlows } from '../storage.js';
import { checkContractDrift } from './contractGuardService.js';
import {
  buildAutoWiredFlowFromTraffic,
  generateSequenceDiagram,
} from './sequenceGeneratorService.js';
import { runShadowReplay } from './shadowReplayService.js';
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

  app.post('/shadow-replay', async (req, reply) => {
    const body = req.body as ShadowReplayPayload | undefined;
    if (!body?.baseUrlA?.trim() || !body?.baseUrlB?.trim() || !Array.isArray(body.requests)) {
      return reply
        .code(400)
        .send({ error: 'baseUrlA, baseUrlB, and requests[] are required' });
    }
    return runShadowReplay(body);
  });

  app.post('/sequence/generate', async (req) => {
    const body = (req.body as SequenceGeneratePayload) ?? { items: [] };
    return generateSequenceDiagram(body);
  });

  app.post('/sequence/to-flow', async (req, reply) => {
    const body = req.body as {
      items?: SequenceTrafficItem[];
      flowName?: string;
      folderPath?: string;
      saveToProject?: boolean;
    };
    if (!Array.isArray(body?.items) || body.items.length === 0) {
      return reply.code(400).send({ error: 'items[] is required' });
    }
    const flow = buildAutoWiredFlowFromTraffic(body.items, body.flowName);
    if (body.saveToProject && body.folderPath) {
      const existing = await getFlows(body.folderPath);
      await saveFlows(body.folderPath, [...existing, flow]);
    }
    return { flow };
  });

  app.post('/contract/check', async (req, reply) => {
    const body = req.body as {
      baselineJson?: string;
      baselineStatus?: number;
      targetJson?: string;
      targetUrl?: string;
      method?: string;
    };
    if (!body?.baselineJson?.trim()) {
      return reply.code(400).send({ error: 'baselineJson is required' });
    }
    try {
      return await checkContractDrift({
        baselineJson: body.baselineJson,
        baselineStatus: body.baselineStatus,
        targetJson: body.targetJson,
        targetUrl: body.targetUrl,
        method: body.method,
      });
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : 'Contract check failed',
      });
    }
  });
}
