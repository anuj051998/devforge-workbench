import type { FastifyInstance } from 'fastify';
import type { ApiFlow } from '../../shared/types.js';
import { flowService } from '../services/FlowService.js';

export function registerFlowController(app: FastifyInstance): void {
  app.get<{ Querystring: { folderPath: string } }>('/api/flows', async (req) => {
    return { flows: await flowService.getFlows(req.query.folderPath) };
  });

  app.put<{ Body: { folderPath: string; flows: ApiFlow[] } }>(
    '/api/flows',
    async (req) => {
      return {
        flows: await flowService.saveFlows(req.body.folderPath, req.body.flows),
      };
    }
  );

  app.post<{ Body: { folderPath: string; flow: ApiFlow } }>(
    '/api/flows/run',
    async (req) => {
      const result = await flowService.runFlow(req.body.folderPath, req.body.flow);
      return { result };
    }
  );

  app.post<{ Body: { folderPath: string; flow: ApiFlow } }>(
    '/api/flows/run-stream',
    async (req, reply) => {
      reply.raw.writeHead(200, {
        'Content-Type': 'application/x-ndjson; charset=utf-8',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      });

      try {
        await flowService.streamFlowRun(req.body.folderPath, req.body.flow, (ev) => {
          if (!reply.raw.writableEnded) {
            reply.raw.write(`${JSON.stringify(ev)}\n`);
          }
        });
      } catch (err) {
        if (!reply.raw.writableEnded) {
          reply.raw.write(
            JSON.stringify({
              type: 'error',
              error: err instanceof Error ? err.message : 'Flow execution failed',
            }) + '\n'
          );
        }
      } finally {
        if (!reply.raw.writableEnded) {
          reply.raw.end();
        }
      }
      return reply;
    }
  );

  app.post<{ Body: { folderPath: string; collectionId: string; name?: string } }>(
    '/api/flows/auto-wire',
    async (req, reply) => {
      try {
        const flow = await flowService.autoWireFromCollection(
          req.body.folderPath,
          req.body.collectionId,
          req.body.name
        );
        return { flow };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Auto-wire failed';
        return reply.code(msg === 'Collection not found' ? 404 : 400).send({ error: msg });
      }
    }
  );
}
