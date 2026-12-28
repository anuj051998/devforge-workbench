import type { FastifyInstance } from 'fastify';
import type {
  CollectionRunPayload,
  ExecuteRequestPayload,
  LoadTestPayload,
} from '../../shared/types.js';
import { runnerService } from '../services/RunnerService.js';

export function registerRunnerController(app: FastifyInstance): void {
  app.post<{ Body: CollectionRunPayload }>('/api/runner/run', async (req, reply) => {
    try {
      const result = await runnerService.runCollection(req.body);
      return { result };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Collection run failed';
      return reply.code(msg === 'Collection not found' ? 404 : 400).send({ error: msg });
    }
  });

  app.post<{ Body: CollectionRunPayload & { concurrency?: number } }>(
    '/api/runner/stream',
    async (req, reply) => {
      reply.raw.writeHead(200, {
        'Content-Type': 'application/x-ndjson; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      });

      const controller = new AbortController();
      reply.raw.on('close', () => {
        if (!reply.raw.writableFinished) {
          controller.abort();
        }
      });

      try {
        await runnerService.streamCollectionRun(
          req.body,
          (ev) => {
            if (!reply.raw.writableEnded) {
              reply.raw.write(`${JSON.stringify(ev)}\n`);
            }
          },
          controller.signal
        );
      } catch (err) {
        if (!controller.signal.aborted && !reply.raw.writableEnded) {
          const error = err instanceof Error ? err.message : 'Collection run failed';
          reply.raw.write(`${JSON.stringify({ type: 'error', error })}\n`);
        }
      } finally {
        if (!reply.raw.writableEnded) {
          reply.raw.end();
        }
      }
      return reply;
    }
  );

  app.post<{ Body: LoadTestPayload & { runId?: string } }>(
    '/api/load-test',
    async (req, reply) => {
      const result = await runnerService.runLoadTest(req.body, (abort) => {
        reply.raw.on('close', () => {
          if (!reply.raw.writableFinished) {
            abort();
          }
        });
      });
      return { result };
    }
  );

  app.post<{ Body: { runId: string } }>('/api/load-test/stop', async (req) => {
    return { stopped: runnerService.stopLoadTest(req.body.runId) };
  });

  app.post<{
    Body: {
      folderPath: string;
      collectionId: string;
      iterations?: number;
      concurrency?: number;
    };
  }>('/api/dashboard/benchmark', async (req, reply) => {
    try {
      const result = await runnerService.runBenchmark(
        req.body.folderPath,
        req.body.collectionId,
        req.body.iterations ?? 1,
        req.body.concurrency ?? 1
      );
      return { result };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Benchmark failed';
      return reply.code(msg === 'Collection not found' ? 404 : 400).send({ error: msg });
    }
  });

  app.post<{
    Body: {
      projectFolderPath?: string;
      collectionId?: string;
      request: ExecuteRequestPayload['request'];
      concurrency?: number;
    };
  }>('/api/fuzz/race', async (req) => {
    return runnerService.runRaceFuzz(req.body);
  });

  app.post<{
    Body: {
      projectFolderPath?: string;
      collectionId?: string;
      request: ExecuteRequestPayload['request'];
    };
  }>('/api/fuzz/security', async (req) => {
    return runnerService.runSecurityFuzz(req.body);
  });
}
