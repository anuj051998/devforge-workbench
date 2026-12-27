import type { FastifyInstance } from 'fastify';
import { BadRequestError } from '../errors/HttpError.js';
import { registerFeatureGuardedRoutes } from './routes/featureGuard.js';

let svcPromise: Promise<typeof import('../services/PortInspectorService.js')> | null = null;
const loadSvc = () => (svcPromise ??= import('../services/PortInspectorService.js'));

export function registerPortInspectorController(app: FastifyInstance): void {
  registerFeatureGuardedRoutes(app, 'portInspector', (scoped) => {
    scoped.get('/api/ports', async () => {
      const { portInspectorService } = await loadSvc();
      return portInspectorService.scanPorts();
    });

    scoped.post<{ Body: { host?: string; port?: number } }>(
      '/api/ports/ping',
      async (req) => {
        const host = (req.body?.host || '127.0.0.1').trim();
        const port = Number(req.body?.port);
        if (!Number.isInteger(port) || port < 1 || port > 65535) {
          throw new BadRequestError('Valid port (1-65535) is required');
        }
        const { portInspectorService } = await loadSvc();
        return portInspectorService.checkPort(host, port);
      }
    );

    scoped.post<{ Body: { pid?: number } }>('/api/ports/kill', async (req) => {
      const pid = Number(req.body?.pid);
      if (!Number.isInteger(pid) || pid <= 4) {
        throw new BadRequestError('Valid non-system PID (> 4) is required');
      }
      if (pid === process.pid) {
        throw new BadRequestError('Cannot terminate the active DevForge Workbench process');
      }
      const { portInspectorService } = await loadSvc();
      return portInspectorService.killProcess(pid);
    });
  });
}
