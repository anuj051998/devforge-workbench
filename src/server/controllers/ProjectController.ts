import type { FastifyInstance } from 'fastify';
import type {
  ApiFlow,
  Collection,
  Environment,
  GlobalConfig,
  KeyValuePair,
  ProjectMeta,
  RealtimeChannel,
} from '../../shared/types.js';
import { clearConsoleLogs, getConsoleLogs } from '../consoleLog.js';
import { BadRequestError } from '../errors/HttpError.js';
import { pickNativeFolder } from '../folderPicker.js';
import {
  closeRealtimeBus,
  getLatestRealtimeSeq,
  getRealtimeClientCount,
  initRealtimeBus,
  isRealtimeBusActive,
  pollRealtimeEvents,
} from '../realtimeBus.js';
import { projectService } from '../services/ProjectService.js';
import { DYNAMIC_VARIABLES } from '../variables.js';

export function registerProjectController(app: FastifyInstance): void {
  app.get('/api/health', async () => ({ ok: true, version: '0.1.0' }));

  app.get('/api/bootstrap', async () => {
    const project = await projectService.getActiveOrDefaultProject();
    const config = await projectService.getGlobalConfig();
    const history = await projectService.getHistory(project.folderPath);
    return { config, project, history };
  });

  app.put<{ Body: GlobalConfig }>('/api/config', async (req) => {
    return projectService.saveGlobalConfig(req.body);
  });

  app.post('/api/projects/pick-folder', async () => {
    const folderPath = await pickNativeFolder();
    return { folderPath };
  });

  app.post<{ Body: { folderPath: string; name?: string } }>(
    '/api/projects/open',
    async (req) => {
      if (!req.body?.folderPath?.trim()) {
        throw new BadRequestError('folderPath is required');
      }
      const project = await projectService.ensureProjectFolder(
        req.body.folderPath,
        req.body.name
      );
      const config = await projectService.getGlobalConfig();
      const history = await projectService.getHistory(project.folderPath);
      return { config, project, history };
    }
  );

  app.post<{ Body: { folderPath: string } }>('/api/projects/forget', async (req) => {
    const config = await projectService.forgetFolder(req.body.folderPath);
    return { config };
  });

  app.put<{ Body: { folderPath: string; meta: ProjectMeta } }>(
    '/api/projects/meta',
    async (req) => {
      const meta = await projectService.saveProjectMeta(
        req.body.folderPath,
        req.body.meta
      );
      const config = await projectService.getGlobalConfig();
      return { meta, config };
    }
  );

  app.post<{
    Body: {
      folderPath: string;
      bundle: {
        projectName?: string;
        settings?: ProjectMeta['settings'];
        variables?: KeyValuePair[];
        headers?: KeyValuePair[];
        collections?: Collection[];
        environments?: Environment[];
        flows?: ApiFlow[];
      };
    };
  }>('/api/projects/import-bundle', async (req) => {
    const project = await projectService.importBundle(req.body.folderPath, req.body.bundle);
    return { project };
  });

  app.get<{ Querystring: { folderPath: string } }>('/api/projects/watch', async (req) => {
    const stamp = await projectService.getWatchStamp(req.query.folderPath);
    return { stamp };
  });

  app.get('/api/variables/dynamic', async () => {
    return { variables: DYNAMIC_VARIABLES };
  });

  app.get('/api/console', async () => ({ logs: getConsoleLogs() }));

  app.delete('/api/console', async () => {
    clearConsoleLogs();
    return { ok: true };
  });

  app.get<{ Querystring: { since?: string; channels?: string } }>(
    '/api/realtime/poll',
    async (req) => {
      const since = Number(req.query.since ?? 0) || 0;
      const rawChannels = (req.query.channels ?? '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean) as RealtimeChannel[];
      const channelSet = rawChannels.length > 0 ? new Set(rawChannels) : undefined;
      return pollRealtimeEvents(since, channelSet);
    }
  );

  app.get('/api/realtime/status', async () => {
    return {
      liveActive: isRealtimeBusActive(),
      clientCount: getRealtimeClientCount(),
      latestSeq: getLatestRealtimeSeq(),
    };
  });

  app.post('/api/realtime/start', async () => {
    initRealtimeBus(app.server);
    return {
      liveActive: true,
      clientCount: getRealtimeClientCount(),
      latestSeq: getLatestRealtimeSeq(),
    };
  });

  app.post('/api/realtime/stop', async () => {
    closeRealtimeBus();
    return {
      liveActive: false,
      clientCount: 0,
      latestSeq: getLatestRealtimeSeq(),
    };
  });
}
