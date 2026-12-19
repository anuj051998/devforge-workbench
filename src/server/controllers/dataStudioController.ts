import type { FastifyInstance } from 'fastify';
import type {
  DbConnectionProfile,
  SavedSqlQuery,
} from '../../shared/dbStudioTypes.js';
import {
  deleteConnection,
  deleteSavedQuery,
  executeSqlQuery,
  getObjectDefinition,
  getSchemaTree,
  importDatasetToMemoryTable,
  listConnections,
  listSavedQueries,
  listTables,
  queryJsonData,
  saveConnection,
  saveSqlQuery,
  testConnection,
} from './dataStudioService.js';

export async function dataStudioController(app: FastifyInstance): Promise<void> {
  app.get('/connections', async (req) => {
    const { folderPath } = req.query as { folderPath?: string };
    if (!folderPath) return { connections: [] };
    return { connections: await listConnections(folderPath) };
  });

  app.post('/connections', async (req, reply) => {
    const body = req.body as {
      folderPath?: string;
      connection?: Omit<DbConnectionProfile, 'id' | 'updatedAt'> & { id?: string };
    };
    if (!body?.folderPath || !body?.connection) {
      return reply
        .code(400)
        .send({ error: 'folderPath and connection are required' });
    }
    return {
      connection: await saveConnection(body.folderPath, body.connection),
    };
  });

  app.delete('/connections/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const { folderPath } = req.query as { folderPath?: string };
    if (!folderPath) {
      return reply.code(400).send({ error: 'folderPath is required' });
    }
    await deleteConnection(folderPath, id);
    return { ok: true };
  });

  app.post('/connections/test', async (req, reply) => {
    const body = req.body as { connection?: DbConnectionProfile };
    if (!body?.connection) {
      return reply.code(400).send({ error: 'connection is required' });
    }
    return await testConnection(body.connection);
  });

  app.post('/schema', async (req, reply) => {
    const body = req.body as {
      connection?: DbConnectionProfile;
      database?: string;
    };
    try {
      return await getSchemaTree(body?.connection, body?.database);
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : 'Failed to load schema tree',
      });
    }
  });

  app.post('/ddl', async (req, reply) => {
    const body = req.body as {
      connection?: DbConnectionProfile;
      database?: string;
      schema?: string;
      name: string;
      kind: 'table' | 'view' | 'procedure' | 'function';
    };
    if (!body?.name || !body?.kind) {
      return reply.code(400).send({ error: 'name and kind are required' });
    }
    try {
      return await getObjectDefinition(
        body.connection,
        body.schema || 'dbo',
        body.name,
        body.kind,
        body.database
      );
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : 'Failed to script DDL',
      });
    }
  });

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
      connection?: DbConnectionProfile;
      database?: string;
      limit?: number;
    };
    return await executeSqlQuery(
      body?.sql ?? '',
      body?.connection ?? body?.dbPath,
      body?.limit ?? 500,
      body?.database
    );
  });

  app.get('/queries', async (req) => {
    const { folderPath } = req.query as { folderPath?: string };
    if (!folderPath) return { queries: [] };
    return { queries: await listSavedQueries(folderPath) };
  });

  app.post('/queries', async (req, reply) => {
    const body = req.body as {
      folderPath?: string;
      query?: Omit<SavedSqlQuery, 'id' | 'updatedAt'> & { id?: string };
    };
    if (!body?.folderPath || !body?.query) {
      return reply.code(400).send({ error: 'folderPath and query are required' });
    }
    return { query: await saveSqlQuery(body.folderPath, body.query) };
  });

  app.delete('/queries/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const { folderPath } = req.query as { folderPath?: string };
    if (!folderPath) {
      return reply.code(400).send({ error: 'folderPath is required' });
    }
    await deleteSavedQuery(folderPath, id);
    return { ok: true };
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

  app.post('/json-query', async (req) => {
    const body = req.body as {
      jsonText?: string;
      mode?: 'sql' | 'jsonpath';
      queryExpr?: string;
    };
    return queryJsonData(
      body?.jsonText ?? '',
      body?.mode ?? 'sql',
      body?.queryExpr ?? 'SELECT * FROM data'
    );
  });
}
