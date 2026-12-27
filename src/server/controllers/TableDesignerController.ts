import type { FastifyInstance } from 'fastify';
import type { TableDef, TableRelationDef } from '../Entities/index.js';
import { BadRequestError } from '../errors/HttpError.js';
import { registerFeatureGuardedRoutes } from './routes/featureGuard.js';

let svcPromise: Promise<typeof import('../services/TableDesignerService.js')> | null = null;
const loadSvc = () => (svcPromise ??= import('../services/TableDesignerService.js'));

export function registerTableDesignerController(app: FastifyInstance): void {
  registerFeatureGuardedRoutes(app, 'tableDesigner', (scoped) => {
    scoped.get<{ Querystring: { folderPath?: string } }>(
      '/api/table-designer',
      async (req) => {
        if (!req.query.folderPath) return { schemas: [] };
        const { tableDesignerService } = await loadSvc();
        return { schemas: await tableDesignerService.listSchemas(req.query.folderPath) };
      }
    );

    scoped.post<{
      Body: {
        folderPath?: string;
        schema?: {
          id?: string;
          name: string;
          dialect: 'postgres' | 'mysql' | 'sqlite' | 'mssql';
          tables: TableDef[];
          relations: TableRelationDef[];
        };
      };
    }>('/api/table-designer', async (req) => {
      if (!req.body?.folderPath || !req.body?.schema) {
        throw new BadRequestError('folderPath and schema are required');
      }
      const { tableDesignerService } = await loadSvc();
      const schema = await tableDesignerService.saveSchema(
        req.body.folderPath,
        req.body.schema
      );
      return { schema };
    });

    scoped.delete<{ Params: { id: string } }>('/api/table-designer/:id', async (req) => {
      const { tableDesignerService } = await loadSvc();
      return { deleted: await tableDesignerService.deleteSchema(req.params.id) };
    });
  });
}
