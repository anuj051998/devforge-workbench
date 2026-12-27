import type { FastifyInstance } from 'fastify';
import { registerFeatureGuardedRoutes } from './routes/featureGuard.js';

let svcPromise: Promise<typeof import('../services/SmtpCatcherService.js')> | null = null;
const loadSvc = () => (svcPromise ??= import('../services/SmtpCatcherService.js'));

export function registerSmtpController(app: FastifyInstance): void {
  registerFeatureGuardedRoutes(app, 'smtpCatcher', (scoped) => {
    scoped.get('/api/smtp/status', async () => {
      const { smtpCatcherService } = await loadSvc();
      return smtpCatcherService.getStatus();
    });

    scoped.post<{ Body: { port?: number } }>('/api/smtp/start', async (req) => {
      const { smtpCatcherService } = await loadSvc();
      return smtpCatcherService.start(req.body?.port ?? 1025);
    });

    scoped.post('/api/smtp/stop', async () => {
      const { smtpCatcherService } = await loadSvc();
      return smtpCatcherService.stop();
    });

    scoped.get('/api/smtp/emails', async () => {
      const { smtpCatcherService } = await loadSvc();
      return { emails: await smtpCatcherService.listEmails() };
    });

    scoped.post<{
      Body: { from?: string; to?: string; subject?: string; htmlBody?: string };
    }>('/api/smtp/test-send', async (req) => {
      const { smtpCatcherService } = await loadSvc();
      const email = await smtpCatcherService.sendTestEmail(req.body);
      return { email };
    });

    scoped.delete<{ Params: { id: string } }>('/api/smtp/emails/:id', async (req) => {
      const { smtpCatcherService } = await loadSvc();
      const deleted = await smtpCatcherService.deleteEmail(req.params.id);
      return { deleted };
    });

    scoped.delete('/api/smtp/emails', async () => {
      const { smtpCatcherService } = await loadSvc();
      await smtpCatcherService.clearEmails();
      return { ok: true };
    });
  });
}
