import type { FastifyInstance } from 'fastify';
import { registerBrowserRecorderRoutes } from './routes/browserRecorderRoutes.js';
import { registerCoreWorkbenchRoutes } from './routes/coreWorkbenchRoutes.js';
import { registerFolderCompareRoutes } from './routes/folderCompareRoutes.js';
import { registerGitHelperRoutes } from './routes/gitHelperRoutes.js';
import { registerTrafficAndContractRoutes } from './routes/trafficAndContractRoutes.js';

export async function workbenchController(app: FastifyInstance): Promise<void> {
  registerCoreWorkbenchRoutes(app);
  registerTrafficAndContractRoutes(app);
  registerFolderCompareRoutes(app);
  registerBrowserRecorderRoutes(app);
  registerGitHelperRoutes(app);
}
