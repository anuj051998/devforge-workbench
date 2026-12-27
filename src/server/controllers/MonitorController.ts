import type { FastifyInstance } from 'fastify';
import type { MonitorConfig } from '../../shared/types.js';
import { monitorService } from '../services/MonitorService.js';

export function registerMonitorController(app: FastifyInstance): void {
  app.get<{ Querystring: { folderPath: string } }>('/api/monitors', async (req) => {
    return monitorService.list(req.query.folderPath);
  });

  app.put<{ Body: { folderPath: string; monitors: MonitorConfig[] } }>(
    '/api/monitors',
    async (req) => {
      return {
        monitors: await monitorService.save(req.body.folderPath, req.body.monitors),
      };
    }
  );

  app.post<{ Body: { folderPath: string; monitor: MonitorConfig } }>(
    '/api/monitors/run',
    async (req) => {
      return monitorService.runOnce(req.body.folderPath, req.body.monitor);
    }
  );

  app.get('/api/monitors/runs', async () => {
    return { runs: await monitorService.getRuns() };
  });
}
