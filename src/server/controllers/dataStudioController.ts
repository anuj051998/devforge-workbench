import type { FastifyInstance } from 'fastify';
import {
  executeSqlQuery,
  importDatasetToMemoryTable,
  listTables,
} from './dataStudioService.js';

export async function dataStudioController(app: FastifyInstance): Promise<void> {
  app.get('/tables', async (req, reply) => {
    const { dbPath } = req.query as { dbPath?: string };
    try {
      return { tables: listTables(dbPath) };
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : 'Failed to list tables',
      });
    }
  });

  app.post('/query', async (req) => {
    const body = req.body as {
      sql?: string;
      dbPath?: string;
      limit?: number;
    };
    return executeSqlQuery(body?.sql ?? '', body?.dbPath, body?.limit ?? 500);
  });

  app.post('/import', async (req, reply) => {
    const body = req.body as {
      tableName?: string;
      format?: 'json' | 'csv';
      content?: string;
    };
    if (!body?.tableName || !body?.format || !body?.content) {
      return reply
        .code(400)
        .send({ error: 'tableName, format, and content are required' });
    }
    try {
      return importDatasetToMemoryTable(body.tableName, body.format, body.content);
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : 'Import failed',
      });
    }
  });
}
