import type { FastifyInstance } from 'fastify';
import type { FeatureToggles } from '../../../shared/types.js';
import { getGlobalConfig } from '../../storage.js';

export type WorkbenchFeatureKey = keyof Pick<
  FeatureToggles,
  | 'workbench'
  | 'gitHelper'
  | 'browserRecorder'
  | 'folderCompare'
  | 'smtpCatcher'
  | 'fakeDataGen'
  | 'harCurlAnalyzer'
>;

/**
 * Registers a route group behind a lightweight preHandler that checks GlobalConfig
 * feature toggles before any lazy service module is imported.
 */
export function registerGuardedRoutes(
  app: FastifyInstance,
  featureKey: WorkbenchFeatureKey,
  registerRoutes: (scoped: FastifyInstance) => void
): void {
  void app.register(async (scoped) => {
    scoped.addHook('preHandler', async (_req, reply) => {
      const config = await getGlobalConfig();
      const features = config.settings?.features;
      if (!features) return;
      if (features.workbench === false || features[featureKey] === false) {
        return reply.code(403).send({
          error: `Feature "${featureKey}" is disabled in Settings.`,
        });
      }
    });
    registerRoutes(scoped);
  });
}

/**
 * Registers top-level feature routes behind a GlobalConfig feature toggle preHandler.
 */
export function registerFeatureGuardedRoutes(
  app: FastifyInstance,
  featureKey: keyof FeatureToggles,
  registerRoutes: (scoped: FastifyInstance) => void
): void {
  void app.register(async (scoped) => {
    scoped.addHook('preHandler', async (_req, reply) => {
      const config = await getGlobalConfig();
      const features = config.settings?.features;
      if (!features) return;
      if (features[featureKey] === false) {
        return reply.code(403).send({
          error: `Feature "${featureKey}" is disabled in Settings.`,
        });
      }
    });
    registerRoutes(scoped);
  });
}
