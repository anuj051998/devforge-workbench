import type { FastifyInstance } from 'fastify';
import { BadRequestError } from '../errors/HttpError.js';
import type { FakeGeneratePayload } from '../services/FakeDataService.js';
import { registerFeatureGuardedRoutes } from './routes/featureGuard.js';

let svcPromise: Promise<typeof import('../services/FakeDataService.js')> | null = null;
const loadSvc = () => (svcPromise ??= import('../services/FakeDataService.js'));

export function registerFakeDataController(app: FastifyInstance): void {
  registerFeatureGuardedRoutes(app, 'fakeDataGen', (scoped) => {
    scoped.post<{ Body: FakeGeneratePayload }>(
      '/api/fake-data/generate',
      async (req) => {
        if (!Array.isArray(req.body?.fields) || req.body.fields.length === 0) {
          throw new BadRequestError('At least one field is required');
        }
        const { fakeDataService } = await loadSvc();
        return fakeDataService.generate(req.body);
      }
    );
  });
}
