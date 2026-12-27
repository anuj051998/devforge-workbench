import type { FastifyInstance } from 'fastify';
import type { HttpRequestItem } from '../../shared/types.js';
import { BadRequestError } from '../errors/HttpError.js';
import { registerFeatureGuardedRoutes } from './routes/featureGuard.js';

let svcPromise: Promise<typeof import('../services/HarCurlService.js')> | null = null;
const loadSvc = () => (svcPromise ??= import('../services/HarCurlService.js'));

export function registerHarCurlController(app: FastifyInstance): void {
  registerFeatureGuardedRoutes(app, 'harCurlAnalyzer', (scoped) => {
    scoped.post<{ Body: { content?: string } }>(
      '/api/har-curl/analyze-har',
      async (req) => {
        if (!req.body?.content?.trim()) {
          throw new BadRequestError('HAR content is required');
        }
        const { harCurlService } = await loadSvc();
        return harCurlService.analyzeHar(req.body.content);
      }
    );

    scoped.post<{ Body: { curlText?: string } }>(
      '/api/har-curl/analyze-curl',
      async (req) => {
        if (!req.body?.curlText?.trim()) {
          throw new BadRequestError('curlText is required');
        }
        const { harCurlService } = await loadSvc();
        return harCurlService.analyzeCurlBatch(req.body.curlText);
      }
    );

    scoped.post<{
      Body: { folderPath?: string; name?: string; requests?: HttpRequestItem[] };
    }>('/api/har-curl/export-collection', async (req) => {
      if (!req.body?.folderPath?.trim() || !Array.isArray(req.body.requests)) {
        throw new BadRequestError('folderPath and requests[] are required');
      }
      const { harCurlService } = await loadSvc();
      const collection = await harCurlService.exportAsCollection(
        req.body.folderPath.trim(),
        req.body.name ?? 'HAR/cURL Import',
        req.body.requests
      );
      return { collection };
    });
  });
}
