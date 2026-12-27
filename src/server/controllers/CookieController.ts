import type { FastifyInstance } from 'fastify';
import type { StoredCookie } from '../../shared/types.js';
import { cookieService } from '../services/CookieService.js';

export function registerCookieController(app: FastifyInstance): void {
  app.get<{ Querystring: { folderPath: string } }>('/api/cookies', async (req) => {
    return { cookies: await cookieService.getCookies(req.query.folderPath) };
  });

  app.put<{ Body: { folderPath: string; cookies: StoredCookie[] } }>(
    '/api/cookies',
    async (req) => {
      return {
        cookies: await cookieService.saveCookies(req.body.folderPath, req.body.cookies),
      };
    }
  );

  app.delete<{ Querystring: { folderPath: string } }>('/api/cookies', async (req) => {
    await cookieService.saveCookies(req.query.folderPath, []);
    return { ok: true };
  });
}
