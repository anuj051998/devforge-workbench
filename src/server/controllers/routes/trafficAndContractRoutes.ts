import type { FastifyInstance } from 'fastify';
import type {
  SequenceGeneratePayload,
  SequenceTrafficItem,
  ShadowReplayPayload,
} from '../../../shared/workbenchTypes.js';
import { registerGuardedRoutes } from './featureGuard.js';

export function registerTrafficAndContractRoutes(app: FastifyInstance): void {
  registerGuardedRoutes(app, 'workbench', (scoped) => {
    scoped.post('/shadow-replay', async (req, reply) => {
      const body = req.body as ShadowReplayPayload | undefined;
      if (!body?.baseUrlA?.trim() || !body?.baseUrlB?.trim() || !Array.isArray(body.requests)) {
        return reply
          .code(400)
          .send({ error: 'baseUrlA, baseUrlB, and requests[] are required' });
      }
      const { runShadowReplay } = await import('../shadowReplayService.js');
      return runShadowReplay(body);
    });

    scoped.post('/sequence/generate', async (req) => {
      const body = (req.body as SequenceGeneratePayload) ?? { items: [] };
      const { generateSequenceDiagram } = await import('../sequenceGeneratorService.js');
      return generateSequenceDiagram(body);
    });

    scoped.post('/sequence/to-flow', async (req, reply) => {
      const body = req.body as {
        items?: SequenceTrafficItem[];
        flowName?: string;
        folderPath?: string;
        saveToProject?: boolean;
      };
      if (!Array.isArray(body?.items) || body.items.length === 0) {
        return reply.code(400).send({ error: 'items[] is required' });
      }
      const { buildAutoWiredFlowFromTraffic } = await import('../sequenceGeneratorService.js');
      const flow = buildAutoWiredFlowFromTraffic(body.items, body.flowName);
      if (body.saveToProject && body.folderPath) {
        const { getFlows, saveFlows } = await import('../../storage.js');
        const existing = await getFlows(body.folderPath);
        await saveFlows(body.folderPath, [...existing, flow]);
      }
      return { flow };
    });

    scoped.post('/contract/check', async (req, reply) => {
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
        const { checkContractDrift } = await import('../contractGuardService.js');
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
  });
}
