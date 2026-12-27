import type { FastifyInstance } from 'fastify';
import { fetchOpenApiSpecFromUrl } from '../importers.js';
import { projectService } from '../services/ProjectService.js';

export function registerMockController(app: FastifyInstance): void {
  app.post('/api/mock/reset-state', async () => {
    const { resetStatefulMockResources } = await import('../mockServer.js');
    return resetStatefulMockResources();
  });

  app.get('/api/mock/status', async () => {
    const { getMockServerStatus } = await import('../mockServer.js');
    return getMockServerStatus();
  });

  app.post<{ Body: { folderPath: string; collectionId: string; port?: number } }>(
    '/api/mock/start',
    async (req, reply) => {
      const project = await projectService.ensureProjectFolder(req.body.folderPath);
      const col = project.collections.find((c) => c.id === req.body.collectionId);
      if (!col) return reply.code(404).send({ error: 'Collection not found' });
      const { startMockServer } = await import('../mockServer.js');
      return await startMockServer(col, req.body.port ?? 4311);
    }
  );

  app.post('/api/mock/stop', async () => {
    const { getMockServerStatus, stopMockServer } = await import('../mockServer.js');
    await stopMockServer();
    return getMockServerStatus();
  });

  app.post<{ Body: { specText?: string; url?: string } }>(
    '/api/mock/from-openapi',
    async (req, reply) => {
      try {
        let rawText = req.body?.specText ?? '';
        const urlToFetch =
          req.body?.url?.trim() ||
          (/^https?:\/\/\S+$/i.test(rawText.trim()) ? rawText.trim() : '');
        if (urlToFetch) {
          rawText = await fetchOpenApiSpecFromUrl(urlToFetch);
        }
        if (!rawText.trim()) {
          return reply.code(400).send({ error: 'specText or url is required' });
        }
        const { generateMocksFromOpenApi } = await import('../mockServer.js');
        return generateMocksFromOpenApi(rawText);
      } catch (err) {
        return reply.code(400).send({
          error: err instanceof Error ? err.message : 'Failed to parse OpenAPI spec',
        });
      }
    }
  );
}
