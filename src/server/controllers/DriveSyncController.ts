import type { FastifyInstance } from 'fastify';
import { BadRequestError } from '../errors/HttpError.js';

let svcPromise: Promise<typeof import('../services/DriveSyncService.js')> | null = null;
const loadSvc = () => (svcPromise ??= import('../services/DriveSyncService.js'));

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJsonForScript(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
}

export function registerDriveSyncController(app: FastifyInstance): void {
  app.get<{ Querystring: { folderPath?: string } }>('/api/drive/status', async (req) => {
    const { driveSyncService } = await loadSvc();
    if (req.query.folderPath) {
      driveSyncService.setActiveFolderPath(req.query.folderPath);
    }
    return driveSyncService.getStatus();
  });

  app.post<{ Body: { clientId?: string; clientSecret?: string } }>(
    '/api/drive/config',
    async (req) => {
      if (!req.body?.clientId?.trim()) {
        throw new BadRequestError('clientId is required');
      }
      const { driveSyncService } = await loadSvc();
      return driveSyncService.saveConfig({
        clientId: req.body.clientId,
        clientSecret: req.body.clientSecret,
      });
    }
  );

  app.get<{ Querystring: { origin?: string } }>('/api/drive/auth-url', async (req) => {
    const rawHost = req.headers.host || '127.0.0.1:4310';
    const hostname = rawHost.split(':')[0] || '127.0.0.1';
    const serverOrigin = `http://${hostname}:4310`;
    const origin = req.query.origin && !req.query.origin.includes(':5173') ? req.query.origin : serverOrigin;
    const { driveSyncService } = await loadSvc();
    return driveSyncService.getAuthUrl(origin);
  });

  app.get<{ Querystring: { code?: string; state?: string; error?: string } }>(
    '/api/drive/callback',
    async (req, reply) => {
      if (req.query.error) {
        return reply
          .type('text/html')
          .send(`<html><body style="font-family:sans-serif;padding:24px;"><h2>Google Sign-In Cancelled</h2><p>${escapeHtml(req.query.error)}</p><script>window.opener?.postMessage({type:'devforge-drive-error',error:${safeJsonForScript(req.query.error)}},'*');setTimeout(()=>window.close(),1500);</script></body></html>`);
      }
      if (!req.query.code || !req.query.state) {
        throw new BadRequestError('Missing OAuth code or state');
      }
      const rawHost = req.headers.host || '127.0.0.1:4310';
      const origin = `${req.protocol || 'http'}://${rawHost}`;
      const { driveSyncService } = await loadSvc();
      const user = await driveSyncService.handleCallback(req.query.code, req.query.state, origin);
      return reply
        .type('text/html')
        .send(`<html><body style="font-family:sans-serif;padding:24px;background:#09090b;color:#f4f4f5;"><h2>Connected to Google Drive</h2><p>Signed in as <strong>${escapeHtml(user.email ?? 'Google User')}</strong>. You can close this window.</p><script>window.opener?.postMessage({type:'devforge-drive-connected',email:${safeJsonForScript(user.email ?? '')}},'*');setTimeout(()=>window.close(),1000);</script></body></html>`);
    }
  );

  app.post<{ Body: { folderPath?: string } }>('/api/drive/sync', async (req) => {
    const folderPath = req.body?.folderPath || 'default';
    const { driveSyncService } = await loadSvc();
    return driveSyncService.syncUp(folderPath);
  });

  app.get('/api/drive/backups', async () => {
    const { driveSyncService } = await loadSvc();
    return { files: await driveSyncService.listBackups() };
  });

  app.post<{ Body: { folderPath?: string; fileId?: string } }>(
    '/api/drive/restore',
    async (req) => {
      const folderPath = req.body?.folderPath || 'default';
      const { driveSyncService } = await loadSvc();
      return driveSyncService.restoreFromDrive(folderPath, req.body?.fileId);
    }
  );

  app.post('/api/drive/disconnect', async () => {
    const { driveSyncService } = await loadSvc();
    return driveSyncService.disconnect();
  });
}
