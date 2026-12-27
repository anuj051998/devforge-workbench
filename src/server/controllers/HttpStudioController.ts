import type { FastifyInstance } from 'fastify';
import type {
  Collection,
  Environment,
  ExecuteRequestPayload,
  KeyValuePair,
} from '../../shared/types.js';
import { authService } from '../services/AuthService.js';
import { graphqlService } from '../services/GraphqlService.js';
import { httpStudioService } from '../services/HttpStudioService.js';
import { projectService } from '../services/ProjectService.js';

const PORT = Number(process.env.PORT ?? 4310);

export function registerHttpStudioController(app: FastifyInstance): void {
  app.post<{ Body: { folderPath: string; collection: Collection } }>(
    '/api/collections',
    async (req) => {
      return projectService.saveCollection(req.body.folderPath, req.body.collection);
    }
  );

  app.put<{
    Params: { id: string };
    Body: { folderPath: string; collection: Collection };
  }>('/api/collections/:id', async (req) => {
    return projectService.saveCollection(req.body.folderPath, {
      ...req.body.collection,
      id: req.params.id,
    });
  });

  app.delete<{ Params: { id: string }; Querystring: { folderPath: string } }>(
    '/api/collections/:id',
    async (req) => {
      await projectService.deleteCollection(req.query.folderPath, req.params.id);
      return { ok: true };
    }
  );

  app.post<{ Body: { folderPath: string; environment: Environment } }>(
    '/api/environments',
    async (req) => {
      return projectService.saveEnvironment(req.body.folderPath, req.body.environment);
    }
  );

  app.put<{
    Params: { id: string };
    Body: { folderPath: string; environment: Environment };
  }>('/api/environments/:id', async (req) => {
    return projectService.saveEnvironment(req.body.folderPath, {
      ...req.body.environment,
      id: req.params.id,
    });
  });

  app.delete<{ Params: { id: string }; Querystring: { folderPath: string } }>(
    '/api/environments/:id',
    async (req) => {
      await projectService.deleteEnvironment(req.query.folderPath, req.params.id);
      return { ok: true };
    }
  );

  app.get<{ Querystring: { folderPath: string } }>('/api/history', async (req) => {
    return projectService.getHistory(req.query.folderPath);
  });

  app.delete<{ Querystring: { folderPath: string } }>('/api/history', async (req) => {
    await projectService.clearHistory(req.query.folderPath);
    return { ok: true };
  });

  app.post<{ Body: ExecuteRequestPayload }>('/api/execute', async (req) => {
    return httpStudioService.executeRequest(req.body);
  });

  app.post<{ Body: { folderPath?: string; url: string; headers?: KeyValuePair[] } }>(
    '/api/graphql/introspect',
    async (req) => {
      return graphqlService.introspect(req.body.url, req.body.headers, req.body.folderPath);
    }
  );

  app.post<{
    Body: {
      folderPath?: string;
      tokenUrl: string;
      clientId: string;
      clientSecret: string;
      scope?: string;
    };
  }>('/api/auth/oauth2-token', async (req) => {
    return authService.fetchClientCredentialsToken(req.body);
  });

  app.post<{
    Body: {
      folderPath?: string;
      authUrl: string;
      tokenUrl: string;
      clientId: string;
      clientSecret?: string;
      scope?: string;
    };
  }>('/api/auth/oauth2-pkce/start', async (req) => {
    const hostHeader = req.headers.host || `127.0.0.1:${PORT}`;
    return authService.startPkce(req.body, hostHeader);
  });

  app.get<{
    Querystring: { code?: string; state?: string; error?: string; error_description?: string };
  }>('/api/auth/oauth2-callback', async (req, reply) => {
    const html = await authService.handlePkceCallback(req.query);
    return reply.type('text/html').send(html);
  });

  app.get<{ Params: { state: string } }>(
    '/api/auth/oauth2-pkce/status/:state',
    async (req) => {
      return authService.getPkceStatus(req.params.state);
    }
  );
}
