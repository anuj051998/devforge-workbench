import type { FastifyInstance } from 'fastify';
import { registerGuardedRoutes } from './featureGuard.js';

let svcPromise: Promise<typeof import('../browserRecorderService.js')> | null = null;
const loadSvc = () => (svcPromise ??= import('../browserRecorderService.js'));

export function registerBrowserRecorderRoutes(app: FastifyInstance): void {
  registerGuardedRoutes(app, 'browserRecorder', (scoped) => {
    scoped.get('/browser-recorder/tabs', async (req) => {
      const { port } = req.query as { port?: string };
      const { listBrowserTabs } = await loadSvc();
      return listBrowserTabs(port ? Number(port) || 9222 : 9222);
    });

    scoped.post('/browser-recorder/launch', async (req) => {
      const body = req.body as { port?: number; startUrl?: string; folderPath?: string };
      const { launchInspectorBrowser } = await loadSvc();
      return launchInspectorBrowser({
        port: body?.port,
        startUrl: body?.startUrl,
        folderPath: body?.folderPath,
      });
    });

    scoped.post('/browser-recorder/start', async (req, reply) => {
      const body = req.body as { port?: number; tabId?: string; includeAllTypes?: boolean };
      if (!body?.tabId) {
        return reply.code(400).send({ error: 'tabId is required' });
      }
      try {
        const { startTabRecording } = await loadSvc();
        return await startTabRecording({
          port: body.port,
          tabId: body.tabId,
          includeAllTypes: body.includeAllTypes,
        });
      } catch (err) {
        return reply.code(400).send({
          error: err instanceof Error ? err.message : 'Failed to start tab recording',
        });
      }
    });

    scoped.post('/browser-recorder/stop', async () => {
      const { stopTabRecording } = await loadSvc();
      return stopTabRecording();
    });

    scoped.get('/browser-recorder/status', async () => {
      const { getRecorderStatus } = await loadSvc();
      return getRecorderStatus();
    });

    scoped.post('/browser-recorder/clear', async () => {
      const { clearRecordedCalls } = await loadSvc();
      return clearRecordedCalls();
    });

    scoped.post('/browser-recorder/save-collection', async (req, reply) => {
      const body = req.body as {
        folderPath?: string;
        collectionName?: string;
        callIds?: string[];
      };
      if (!body?.folderPath?.trim()) {
        return reply.code(400).send({ error: 'folderPath is required' });
      }
      try {
        const { saveRecordedAsCollection } = await loadSvc();
        return await saveRecordedAsCollection({
          folderPath: body.folderPath.trim(),
          collectionName: body.collectionName ?? '',
          callIds: body.callIds,
        });
      } catch (err) {
        return reply.code(400).send({
          error: err instanceof Error ? err.message : 'Failed to save collection',
        });
      }
    });

    scoped.post('/browser-recorder/save-flow', async (req, reply) => {
      const body = req.body as { folderPath?: string; flowName?: string };
      if (!body?.folderPath?.trim()) {
        return reply.code(400).send({ error: 'folderPath is required' });
      }
      try {
        const { saveRecordedAsFlow } = await loadSvc();
        return await saveRecordedAsFlow({
          folderPath: body.folderPath.trim(),
          flowName: body.flowName,
        });
      } catch (err) {
        return reply.code(400).send({
          error: err instanceof Error ? err.message : 'Failed to save flow',
        });
      }
    });

    scoped.post('/browser-recorder/sync-auth', async (req, reply) => {
      const body = req.body as { folderPath?: string };
      if (!body?.folderPath?.trim()) {
        return reply.code(400).send({ error: 'folderPath is required' });
      }
      try {
        const { syncAuthFromRecorded } = await loadSvc();
        return await syncAuthFromRecorded({ folderPath: body.folderPath.trim() });
      } catch (err) {
        return reply.code(400).send({
          error: err instanceof Error ? err.message : 'Failed to sync auth',
        });
      }
    });

    scoped.get('/browser-recorder/export-har', async () => {
      const { exportRecordedAsHar } = await loadSvc();
      return exportRecordedAsHar();
    });
  });
}
