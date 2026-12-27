import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  ApiFlow,
  AppSettings,
  Collection,
  Environment,
  GlobalConfig,
  HistoryEntry,
  McpServerProfile,
  ProjectData,
  ProjectMeta,
  RecentFolder,
} from '../../shared/types.js';
import {
  collectionRepository,
  environmentRepository,
  flowRepository,
  getDefaultProjectDir,
  getGlobalDataDir,
  globalConfigRepository,
  historyRepository,
  mcpFolderEnvRepository,
  mcpProfileRepository,
  projectRepository,
} from '../repository/index.js';
import { buildVariableMap } from '../variables.js';

export const DEFAULT_APP_SETTINGS: AppSettings = {
  theme: 'dark',
  accent: 'indigo',
  splitLayout: 'vertical',
  compactSidebar: false,
  colorizeMethods: true,
  editorFontSize: 12,
  tabSize: 2,
  wordWrap: true,
  showLineNumbers: true,
  autoClosePairs: true,
  autoFormatJson: true,
  defaultTimeoutMs: 30000,
  defaultVerifySsl: true,
  defaultFollowRedirects: true,
  maxRedirects: 10,
  defaultUserAgent: 'DevForgeWorkbench/0.1.0',
  noCacheHeader: false,
  historyLimit: 100,
  proxyUrl: '',
  previewCapKb: 200,
  defaultConcurrency: 10,
  defaultFlowDelayMs: 0,
  flowStopOnError: true,
  mcpTimeoutMs: 15000,
  features: {
    http: true,
    flows: true,
    mcp: true,
    ws: false,
    grpc: false,
    runner: false,
    monitors: false,
    mock: false,
    loadTest: false,
    environments: false,
    smtpCatcher: true,
    fakeDataGen: true,
    harCurlAnalyzer: true,
    smartNotes: true,
    releaseChecklist: true,
    tableDesigner: true,
    portInspector: true,
  },
};

let cachedGlobalConfig: GlobalConfig | null = null;
let cachedDataDir: string | null = null;

export function invalidateGlobalConfigCache(): void {
  cachedGlobalConfig = null;
}

function cloneConfig(cfg: GlobalConfig): GlobalConfig {
  return {
    ...cfg,
    recentFolders: cfg.recentFolders.map((rf) => ({ ...rf })),
    globalVariables: [...cfg.globalVariables],
    settings: cfg.settings ? { ...cfg.settings } : { ...DEFAULT_APP_SETTINGS },
  };
}

export class ProjectService {
  async getGlobalConfig(): Promise<GlobalConfig> {
    const currentDir = getGlobalDataDir();
    if (cachedGlobalConfig && cachedDataDir === currentDir) {
      return cloneConfig(cachedGlobalConfig);
    }

    await fs.mkdir(currentDir, { recursive: true });
    const existing = await globalConfigRepository.get();
    if (existing) {
      const enrichedRecent: RecentFolder[] = (existing.recentFolders ?? []).map((rf) => ({
        ...rf,
        exists: existsSync(rf.path),
      }));
      const resolved: GlobalConfig = {
        recentFolders: enrichedRecent,
        activeFolderPath: existing.activeFolderPath ?? null,
        globalVariables: existing.globalVariables ?? [],
        theme: existing.settings?.theme ?? existing.theme ?? 'dark',
        settings: { ...DEFAULT_APP_SETTINGS, ...(existing.settings ?? {}) },
      };
      cachedGlobalConfig = resolved;
      cachedDataDir = currentDir;
      return cloneConfig(resolved);
    }

    const initial: GlobalConfig = {
      recentFolders: [],
      activeFolderPath: null,
      globalVariables: [],
      theme: 'dark',
      settings: { ...DEFAULT_APP_SETTINGS },
    };
    await globalConfigRepository.save(initial);
    cachedGlobalConfig = initial;
    cachedDataDir = currentDir;
    return cloneConfig(initial);
  }

  async saveGlobalConfig(config: GlobalConfig): Promise<GlobalConfig> {
    const clean: GlobalConfig = {
      ...config,
      recentFolders: config.recentFolders.map(({ path: p, name, lastOpenedAt }) => ({
        path: p,
        name,
        lastOpenedAt,
      })),
    };
    await globalConfigRepository.save(clean);
    cachedGlobalConfig = null;
    return this.getGlobalConfig();
  }

  async rememberFolder(
    folderPath: string,
    projectName: string,
    setActive = true
  ): Promise<GlobalConfig> {
    const normalized = path.resolve(folderPath);
    const config = await this.getGlobalConfig();
    const now = new Date().toISOString();
    const filtered = config.recentFolders.filter(
      (f) => path.resolve(f.path).toLowerCase() !== normalized.toLowerCase()
    );
    filtered.unshift({ path: normalized, name: projectName, lastOpenedAt: now });
    config.recentFolders = filtered.slice(0, 25);
    if (setActive) {
      config.activeFolderPath = normalized;
    }
    return this.saveGlobalConfig(config);
  }

  async forgetFolder(folderPath: string): Promise<GlobalConfig> {
    const normalized = path.resolve(folderPath);
    const config = await this.getGlobalConfig();
    config.recentFolders = config.recentFolders.filter(
      (f) => path.resolve(f.path).toLowerCase() !== normalized.toLowerCase()
    );
    if (
      config.activeFolderPath &&
      path.resolve(config.activeFolderPath).toLowerCase() === normalized.toLowerCase()
    ) {
      config.activeFolderPath = config.recentFolders[0]?.path ?? null;
    }
    return this.saveGlobalConfig(config);
  }

  async ensureProjectFolder(
    folderPath: string,
    fallbackName?: string
  ): Promise<ProjectData> {
    const resolved = path.resolve(folderPath);
    await fs.mkdir(resolved, { recursive: true });

    let metaEntity = await projectRepository.findByFolder(resolved);
    if (!metaEntity) {
      const meta: ProjectMeta = {
        id: randomUUID(),
        name: fallbackName?.trim() || path.basename(resolved) || 'My API Project',
        settings: {
          timeoutMs: 30000,
          verifySsl: true,
          followRedirects: true,
        },
        activeEnvironmentId: null,
      };
      metaEntity = await projectRepository.upsert(resolved, meta, false);
    }

    const collections = await collectionRepository.findByFolder(resolved);
    const environments = await environmentRepository.findByFolder(resolved);

    if (collections.length === 0 && !metaEntity.initialized) {
      const starter: Collection = {
        id: randomUUID(),
        name: 'Getting Started',
        description: 'Sample collection to verify requests',
        variables: [],
        folders: [],
        requests: [
          {
            id: randomUUID(),
            kind: 'http',
            name: 'Sample GET Request',
            method: 'GET',
            url: 'https://httpbin.org/get?hello=DevForgeWorkbench',
            params: [
              { id: randomUUID(), key: 'hello', value: 'DevForgeWorkbench', enabled: true },
            ],
            pathParams: [],
            headers: [],
            auth: { type: 'none' },
            body: { mode: 'none' },
          },
        ],
      };
      await collectionRepository.save(resolved, starter);
      collections.push(starter);
      await projectRepository.markInitialized(resolved);
    }

    await this.rememberFolder(resolved, metaEntity.name, true);

    return {
      id: metaEntity.projectId,
      name: metaEntity.name,
      folderPath: resolved,
      settings: metaEntity.settings,
      collections,
      environments,
      activeEnvironmentId: metaEntity.activeEnvironmentId,
      auth: metaEntity.auth,
      headers: metaEntity.headers,
      variables: metaEntity.variables ?? [],
      preRequestScript: metaEntity.preRequestScript,
      postResponseScript: metaEntity.postResponseScript,
    };
  }

  async getActiveOrDefaultProject(): Promise<ProjectData> {
    const config = await this.getGlobalConfig();
    if (config.activeFolderPath && existsSync(config.activeFolderPath)) {
      return this.ensureProjectFolder(config.activeFolderPath);
    }
    const firstExisting = config.recentFolders.find((f) => existsSync(f.path));
    if (firstExisting) {
      return this.ensureProjectFolder(firstExisting.path);
    }
    return this.ensureProjectFolder(getDefaultProjectDir(), 'Default Workspace');
  }

  async saveProjectMeta(folderPath: string, meta: ProjectMeta): Promise<ProjectMeta> {
    const resolved = path.resolve(folderPath);
    await projectRepository.upsert(resolved, meta);
    await this.rememberFolder(resolved, meta.name, true);
    return meta;
  }

  async saveCollection(folderPath: string, collection: Collection): Promise<Collection> {
    return collectionRepository.save(folderPath, collection);
  }

  async deleteCollection(folderPath: string, collectionId: string): Promise<void> {
    await collectionRepository.delete(folderPath, collectionId);
  }

  async saveEnvironment(folderPath: string, env: Environment): Promise<Environment> {
    return environmentRepository.save(folderPath, env);
  }

  async deleteEnvironment(folderPath: string, envId: string): Promise<void> {
    await environmentRepository.delete(folderPath, envId);
  }

  async getHistory(folderPath: string): Promise<HistoryEntry[]> {
    return historyRepository.findByFolder(folderPath);
  }

  async appendHistory(
    folderPath: string,
    entry: HistoryEntry,
    limit = 100
  ): Promise<HistoryEntry[]> {
    return historyRepository.append(folderPath, entry, limit);
  }

  async clearHistory(folderPath: string): Promise<void> {
    await historyRepository.clearByFolder(folderPath);
  }

  async getMcpProfiles(folderPath: string): Promise<McpServerProfile[]> {
    return mcpProfileRepository.findByFolder(folderPath);
  }

  async saveMcpProfiles(
    folderPath: string,
    profiles: McpServerProfile[]
  ): Promise<McpServerProfile[]> {
    return mcpProfileRepository.replaceForFolder(folderPath, profiles);
  }

  async getMcpFolderEnvs(folderPath: string): Promise<unknown[]> {
    return mcpFolderEnvRepository.findByFolder(folderPath);
  }

  async saveMcpFolderEnvs(folderPath: string, folderEnvs: unknown[]): Promise<unknown[]> {
    return mcpFolderEnvRepository.saveForFolder(folderPath, folderEnvs);
  }

  async getFlows(folderPath: string): Promise<ApiFlow[]> {
    return flowRepository.findByFolder(folderPath);
  }

  async saveFlows(folderPath: string, flows: ApiFlow[]): Promise<ApiFlow[]> {
    return flowRepository.replaceForFolder(folderPath, flows);
  }

  async resolveProjectVars(folderPath?: string): Promise<Record<string, string>> {
    const config = await this.getGlobalConfig();
    const project = folderPath
      ? await this.ensureProjectFolder(folderPath)
      : await this.getActiveOrDefaultProject();
    const activeEnv = project.environments.find(
      (e) => e.id === project.activeEnvironmentId
    );
    return buildVariableMap(config.globalVariables, activeEnv?.variables ?? []);
  }

  async importBundle(
    folderPath: string,
    bundle: {
      projectName?: string;
      settings?: ProjectMeta['settings'];
      variables?: ProjectMeta['variables'];
      headers?: ProjectMeta['headers'];
      collections?: Collection[];
      environments?: Environment[];
      flows?: ApiFlow[];
    }
  ): Promise<ProjectData> {
    const existing = await this.ensureProjectFolder(folderPath, bundle.projectName);
    if (bundle.settings || bundle.variables || bundle.headers) {
      await this.saveProjectMeta(folderPath, {
        id: existing.id,
        name: bundle.projectName || existing.name,
        settings: bundle.settings ?? existing.settings,
        variables: bundle.variables ?? existing.variables,
        activeEnvironmentId: existing.activeEnvironmentId,
        headers: bundle.headers ?? existing.headers,
        auth: existing.auth,
        preRequestScript: existing.preRequestScript,
        postResponseScript: existing.postResponseScript,
      });
    }
    for (const col of bundle.collections ?? []) {
      await this.saveCollection(folderPath, col);
    }
    for (const env of bundle.environments ?? []) {
      await this.saveEnvironment(folderPath, env);
    }
    if (bundle.flows?.length) {
      const currentFlows = await this.getFlows(folderPath);
      const merged = [...currentFlows];
      for (const f of bundle.flows) {
        if (!merged.some((x) => x.id === f.id)) merged.push(f);
      }
      await this.saveFlows(folderPath, merged);
    }
    return this.ensureProjectFolder(folderPath);
  }

  async getWatchStamp(folderPath: string): Promise<number> {
    const resolved = path.resolve(folderPath);
    let stamp = 0;
    for (const sub of ['collections', 'environments']) {
      const dir = path.join(resolved, sub);
      try {
        const entries = await fs.readdir(dir);
        for (const entry of entries) {
          if (entry.endsWith('.json')) {
            const st = await fs.stat(path.join(dir, entry));
            stamp = Math.max(stamp, st.mtimeMs);
          }
        }
      } catch {
        // ignore
      }
    }
    return stamp;
  }
}

export const projectService = new ProjectService();
