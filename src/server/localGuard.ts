import type { FastifyInstance } from 'fastify';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);

export function extractHostName(hostHeader: string): string {
  const trimmed = hostHeader.trim().toLowerCase();
  if (trimmed.startsWith('[')) {
    const closeIdx = trimmed.indexOf(']');
    return closeIdx === -1 ? trimmed : trimmed.slice(0, closeIdx + 1);
  }
  return trimmed.split(':')[0] ?? '';
}

export function registerLocalOriginGuard(app: FastifyInstance): void {
  app.addHook('onRequest', async (req, reply) => {
    const hostHeader = req.headers.host;
    if (hostHeader && !LOOPBACK_HOSTS.has(extractHostName(String(hostHeader)))) {
      return reply.code(403).send({ error: 'Forbidden: non-local Host header' });
    }
    const method = req.method.toUpperCase();
    if (method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE') {
      const originHeader = req.headers.origin;
      if (originHeader) {
        try {
          const originHost = extractHostName(new URL(String(originHeader)).host);
          if (!LOOPBACK_HOSTS.has(originHost)) {
            return reply.code(403).send({ error: 'Forbidden: cross-origin request blocked' });
          }
        } catch {
          return reply.code(403).send({ error: 'Forbidden: invalid Origin header' });
        }
      }
    }
  });
}
