import type { FastifyInstance } from 'fastify';
import type { CollectionImportSource } from '../../shared/types.js';

let svcPromise: Promise<typeof import('../services/ImportExportService.js')> | null = null;
const loadSvc = () => (svcPromise ??= import('../services/ImportExportService.js'));

export function registerImportExportController(app: FastifyInstance): void {
  app.post<{ Body: { folderPath: string; content?: string; filePath?: string } }>(
    '/api/import/postman-collection',
    async (req, reply) => {
      try {
        const { importExportService } = await loadSvc();
        const collection = await importExportService.importPostmanCollection(
          req.body.folderPath,
          req.body.content,
          req.body.filePath
        );
        return { collection };
      } catch (err) {
        return reply.code(400).send({
          error: err instanceof Error ? err.message : 'Failed to parse Postman collection',
        });
      }
    }
  );

  app.post<{ Body: { folderPath: string; content: string } }>(
    '/api/import/postman-environment',
    async (req, reply) => {
      try {
        const { importExportService } = await loadSvc();
        const environment = await importExportService.importPostmanEnvironment(
          req.body.folderPath,
          req.body.content
        );
        return { environment };
      } catch (err) {
        return reply.code(400).send({
          error:
            err instanceof Error ? err.message : 'Failed to parse Postman environment',
        });
      }
    }
  );

  app.post<{
    Body: { folderPath: string; content?: string; url?: string; filePath?: string };
  }>('/api/import/openapi', async (req, reply) => {
    try {
      const { importExportService } = await loadSvc();
      const collection = await importExportService.importOpenApi(
        req.body.folderPath,
        req.body.content,
        req.body.url,
        req.body.filePath
      );
      return { collection };
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : 'Failed to parse OpenAPI/Swagger spec',
      });
    }
  });

  app.post<{
    Body: { folderPath: string; content?: string; name?: string; filePath?: string };
  }>('/api/import/har', async (req, reply) => {
    try {
      const { importExportService } = await loadSvc();
      const collection = await importExportService.importHar(
        req.body.folderPath,
        req.body.content,
        req.body.name,
        req.body.filePath
      );
      return { collection };
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : 'Failed to parse HAR archive',
      });
    }
  });

  app.post<{
    Params: { id: string };
    Body: { folderPath: string; source?: CollectionImportSource };
  }>('/api/collections/:id/sync', async (req, reply) => {
    try {
      const { importExportService } = await loadSvc();
      return await importExportService.syncCollection(
        req.body.folderPath,
        req.params.id,
        req.body.source
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to sync collection from source';
      return reply.code(msg === 'Collection not found' ? 404 : 400).send({ error: msg });
    }
  });

  app.post<{ Body: { curl: string } }>('/api/import/curl', async (req, reply) => {
    try {
      const { importExportService } = await loadSvc();
      return { request: importExportService.parseCurl(req.body.curl) };
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : 'Failed to parse cURL command',
      });
    }
  });

  app.post<{ Body: { folderPath: string; name: string; content: string } }>(
    '/api/import/dotenv',
    async (req) => {
      const { importExportService } = await loadSvc();
      const environment = await importExportService.importDotenv(
        req.body.folderPath,
        req.body.name,
        req.body.content
      );
      return { environment };
    }
  );

  app.get<{ Params: { id: string }; Querystring: { folderPath: string } }>(
    '/api/export/collection/:id',
    async (req, reply) => {
      try {
        const { importExportService } = await loadSvc();
        return await importExportService.exportCollection(
          req.query.folderPath,
          req.params.id
        );
      } catch (err) {
        return reply.code(404).send({
          error: err instanceof Error ? err.message : 'Collection not found',
        });
      }
    }
  );

  app.get<{ Querystring: { folderPath: string; stripSecrets?: string } }>(
    '/api/export/workspace',
    async (req) => {
      const { importExportService } = await loadSvc();
      return importExportService.exportWorkspace(
        req.query.folderPath,
        req.query.stripSecrets === 'true'
      );
    }
  );

  app.post<{ Body: { folderPath: string; content: string } }>(
    '/api/import/workspace',
    async (req, reply) => {
      try {
        const { importExportService } = await loadSvc();
        return await importExportService.importWorkspace(
          req.body.folderPath,
          req.body.content
        );
      } catch (err) {
        return reply.code(400).send({
          error:
            err instanceof Error ? err.message : 'Failed to import workspace bundle',
        });
      }
    }
  );

  app.get<{ Params: { id: string }; Querystring: { folderPath?: string } }>(
    '/api/collections/:id/export-openapi',
    async (req, reply) => {
      if (!req.query.folderPath) {
        return reply.code(400).send({ error: 'folderPath query parameter is required' });
      }
      try {
        const { importExportService } = await loadSvc();
        const col = await importExportService.exportCollection(
          req.query.folderPath,
          req.params.id
        );
        const { exportCollectionAsOpenApi } = await import('../openApiExporter.js');
        return { openapi: exportCollectionAsOpenApi(col) };
      } catch (err) {
        return reply.code(404).send({
          error: err instanceof Error ? err.message : 'Collection not found',
        });
      }
    }
  );

  app.get<{ Params: { id: string }; Querystring: { folderPath?: string } }>(
    '/api/collections/:id/export-sdk',
    async (req, reply) => {
      if (!req.query.folderPath) {
        return reply.code(400).send({ error: 'folderPath query parameter is required' });
      }
      try {
        const { importExportService } = await loadSvc();
        const col = await importExportService.exportCollection(
          req.query.folderPath,
          req.params.id
        );
        const { exportCollectionAsTypedSdk } = await import('../codeExporter.js');
        return { code: exportCollectionAsTypedSdk(col) };
      } catch (err) {
        return reply.code(404).send({
          error: err instanceof Error ? err.message : 'Collection not found',
        });
      }
    }
  );

  app.get<{ Params: { id: string }; Querystring: { folderPath?: string } }>(
    '/api/collections/:id/export-stub',
    async (req, reply) => {
      if (!req.query.folderPath) {
        return reply.code(400).send({ error: 'folderPath query parameter is required' });
      }
      try {
        const { importExportService } = await loadSvc();
        const col = await importExportService.exportCollection(
          req.query.folderPath,
          req.params.id
        );
        const { exportCollectionAsBackendStub } = await import('../codeExporter.js');
        return { code: exportCollectionAsBackendStub(col) };
      } catch (err) {
        return reply.code(404).send({
          error: err instanceof Error ? err.message : 'Collection not found',
        });
      }
    }
  );
}
