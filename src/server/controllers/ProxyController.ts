import type { FastifyInstance } from 'fastify';
import type { ChaosRule } from '../proxyCapture.js';
import { projectService } from '../services/ProjectService.js';

export function registerProxyController(app: FastifyInstance): void {
  app.get('/api/proxy/status', async () => {
    const { getProxyStatus } = await import('../proxyCapture.js');
    return getProxyStatus();
  });

  app.post<{ Body: { port?: number } }>('/api/proxy/start', async (req, reply) => {
    try {
      const { startProxyCapture } = await import('../proxyCapture.js');
      return await startProxyCapture(req.body?.port ?? 8888);
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : 'Failed to start proxy',
      });
    }
  });

  app.post('/api/proxy/stop', async () => {
    const { stopProxyCapture } = await import('../proxyCapture.js');
    return await stopProxyCapture();
  });

  app.post('/api/proxy/clear', async () => {
    const { clearProxyEntries, getProxyStatus } = await import('../proxyCapture.js');
    clearProxyEntries();
    return getProxyStatus();
  });

  app.get('/api/proxy/chaos', async () => {
    const { getChaosRules } = await import('../proxyCapture.js');
    return { rules: getChaosRules() };
  });

  app.post<{ Body: { rules?: ChaosRule[] } }>('/api/proxy/chaos', async (req) => {
    const { setChaosRules } = await import('../proxyCapture.js');
    return { rules: setChaosRules(req.body?.rules ?? []) };
  });

  app.post<{ Body: { folderPath: string; collectionId: string; entryIds: string[] } }>(
    '/api/proxy/save',
    async (req, reply) => {
      const project = await projectService.ensureProjectFolder(req.body.folderPath);
      const col = project.collections.find((c) => c.id === req.body.collectionId);
      if (!col) return reply.code(404).send({ error: 'Collection not found' });
      const { getProxyStatus, toHttpRequestItem } = await import('../proxyCapture.js');
      const status = getProxyStatus();
      const idSet = new Set(req.body.entryIds);
      const toSave = status.entries.filter((e) => idSet.has(e.id)).map(toHttpRequestItem);
      const updated = { ...col, requests: [...col.requests, ...toSave] };
      await projectService.saveCollection(project.folderPath, updated);
      return { collection: updated, added: toSave.length };
    }
  );
}
