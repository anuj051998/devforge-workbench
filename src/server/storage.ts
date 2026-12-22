import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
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
} from '../shared/types.js';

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
  },
};

const GLOBAL_DIR =
  process.env.DEVFORGE_DATA_DIR || path.join(process.cwd(), 'devforge-data');
const GLOBAL_CONFIG_PATH = path.join(GLOBAL_DIR, 'config.json');
const DEFAULT_PROJECT_DIR = path.join(GLOBAL_DIR, 'default-workspace');

let cachedGlobalConfig: GlobalConfig | null = null;

export function invalidateGlobalConfigCache(): void {
  cachedGlobalConfig = null;
}

const DEFAULT_GITIGNORE = `# Local API Client runtime files
history.json
cookies.json
*.local.json
`;

async function ensureDir(dirPath: string): Promise<void> {
  await fs.mkdir(dirPath, { recursive: true });
}

async function readJsonFile<T>(filePath: string): Promise<T | null> {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

async function writeJsonFile(filePath: string, data: unknown): Promise<void> {
  await ensureDir(path.dirname(filePath));
  await fs.writeFile(filePath, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

export async function getGlobalConfig(): Promise<GlobalConfig> {
  if (cachedGlobalConfig) {
    return {
      ...cachedGlobalConfig,
      recentFolders: cachedGlobalConfig.recentFolders.map((rf) => ({ ...rf })),
      globalVariables: [...cachedGlobalConfig.globalVariables],
      settings: cachedGlobalConfig.settings ? { ...cachedGlobalConfig.settings } : { ...DEFAULT_APP_SETTINGS },
    };
  }
  await ensureDir(GLOBAL_DIR);
  const existing = await readJsonFile<GlobalConfig>(GLOBAL_CONFIG_PATH);
  if (existing) {
    const enrichedRecent: RecentFolder[] = existing.recentFolders.map((rf) => ({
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
    return {
      ...resolved,
      recentFolders: resolved.recentFolders.map((rf) => ({ ...rf })),
      globalVariables: [...resolved.globalVariables],
      settings: { ...resolved.settings! },
    };
  }

  const initial: GlobalConfig = {
    recentFolders: [],
    activeFolderPath: null,
    globalVariables: [],
    theme: 'dark',
    settings: { ...DEFAULT_APP_SETTINGS },
  };
  await writeJsonFile(GLOBAL_CONFIG_PATH, initial);
  cachedGlobalConfig = initial;
  return {
    ...initial,
    recentFolders: [],
    globalVariables: [],
    settings: { ...DEFAULT_APP_SETTINGS },
  };
}

export async function saveGlobalConfig(config: GlobalConfig): Promise<GlobalConfig> {
  const clean: GlobalConfig = {
    ...config,
    recentFolders: config.recentFolders.map(({ path: p, name, lastOpenedAt }) => ({
      path: p,
      name,
      lastOpenedAt,
    })),
  };
  await writeJsonFile(GLOBAL_CONFIG_PATH, clean);
  cachedGlobalConfig = null;
  return getGlobalConfig();
}

export async function rememberFolder(
  folderPath: string,
  projectName: string,
  setActive = true
): Promise<GlobalConfig> {
  const normalized = path.resolve(folderPath);
  const config = await getGlobalConfig();
  const now = new Date().toISOString();
  const filtered = config.recentFolders.filter(
    (f) => path.resolve(f.path).toLowerCase() !== normalized.toLowerCase()
  );
  filtered.unshift({ path: normalized, name: projectName, lastOpenedAt: now });
  config.recentFolders = filtered.slice(0, 25);
  if (setActive) {
    config.activeFolderPath = normalized;
  }
  return saveGlobalConfig(config);
}

export async function forgetFolder(folderPath: string): Promise<GlobalConfig> {
  const normalized = path.resolve(folderPath);
  const config = await getGlobalConfig();
  config.recentFolders = config.recentFolders.filter(
    (f) => path.resolve(f.path).toLowerCase() !== normalized.toLowerCase()
  );
  if (
    config.activeFolderPath &&
    path.resolve(config.activeFolderPath).toLowerCase() === normalized.toLowerCase()
  ) {
    config.activeFolderPath = config.recentFolders[0]?.path ?? null;
  }
  return saveGlobalConfig(config);
}

export async function ensureProjectFolder(
  folderPath: string,
  fallbackName?: string
): Promise<ProjectData> {
  const resolved = path.resolve(folderPath);
  await ensureDir(resolved);
  await ensureDir(path.join(resolved, 'collections'));
  await ensureDir(path.join(resolved, 'environments'));

  const gitignorePath = path.join(resolved, '.gitignore');
  if (!existsSync(gitignorePath)) {
    await fs.writeFile(gitignorePath, DEFAULT_GITIGNORE, 'utf8');
  }

  const metaPath = path.join(resolved, 'project.json');
  let meta = await readJsonFile<ProjectMeta>(metaPath);
  if (!meta) {
    meta = {
      id: randomUUID(),
      name: fallbackName?.trim() || path.basename(resolved) || 'My API Project',
      settings: {
        timeoutMs: 30000,
        verifySsl: true,
        followRedirects: true,
      },
      activeEnvironmentId: null,
    };
    await writeJsonFile(metaPath, meta);
  }

  const collections = await loadFolderItems<Collection>(path.join(resolved, 'collections'));
  const environments = await loadFolderItems<Environment>(path.join(resolved, 'environments'));

  // Seed a starter collection if brand new
  if (collections.length === 0 && !existsSync(path.join(resolved, '.initialized'))) {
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
    await saveCollection(resolved, starter);
    collections.push(starter);
    await fs.writeFile(path.join(resolved, '.initialized'), '1', 'utf8');
  }

  await rememberFolder(resolved, meta.name, true);

  return {
    id: meta.id,
    name: meta.name,
    folderPath: resolved,
    settings: meta.settings,
    collections,
    environments,
    activeEnvironmentId: meta.activeEnvironmentId,
    auth: meta.auth,
    headers: meta.headers,
    variables: meta.variables ?? [],
    preRequestScript: meta.preRequestScript,
    postResponseScript: meta.postResponseScript,
  };
}

export async function getActiveOrDefaultProject(): Promise<ProjectData> {
  const config = await getGlobalConfig();
  if (config.activeFolderPath && existsSync(config.activeFolderPath)) {
    return ensureProjectFolder(config.activeFolderPath);
  }
  const firstExisting = config.recentFolders.find((f) => existsSync(f.path));
  if (firstExisting) {
    return ensureProjectFolder(firstExisting.path);
  }
  return ensureProjectFolder(DEFAULT_PROJECT_DIR, 'Default Workspace');
}

async function loadFolderItems<T extends { name?: string }>(dirPath: string): Promise<T[]> {
  try {
    const entries = await fs.readdir(dirPath, { withFileTypes: true });
    const items: T[] = [];
    for (const entry of entries) {
      if (entry.isFile() && entry.name.endsWith('.json')) {
        const parsed = await readJsonFile<T>(path.join(dirPath, entry.name));
        if (parsed) items.push(parsed);
      }
    }
    return items.sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''));
  } catch {
    return [];
  }
}

export async function saveProjectMeta(
  folderPath: string,
  meta: ProjectMeta
): Promise<ProjectMeta> {
  const resolved = path.resolve(folderPath);
  await writeJsonFile(path.join(resolved, 'project.json'), meta);
  await rememberFolder(resolved, meta.name, true);
  return meta;
}

export async function saveCollection(
  folderPath: string,
  collection: Collection
): Promise<Collection> {
  const filePath = path.join(path.resolve(folderPath), 'collections', `${collection.id}.json`);
  await writeJsonFile(filePath, collection);
  return collection;
}

export async function deleteCollection(folderPath: string, collectionId: string): Promise<void> {
  const filePath = path.join(path.resolve(folderPath), 'collections', `${collectionId}.json`);
  await fs.rm(filePath, { force: true });
}

export async function saveEnvironment(
  folderPath: string,
  env: Environment
): Promise<Environment> {
  const filePath = path.join(path.resolve(folderPath), 'environments', `${env.id}.json`);
  await writeJsonFile(filePath, env);
  return env;
}

export async function deleteEnvironment(folderPath: string, envId: string): Promise<void> {
  const filePath = path.join(path.resolve(folderPath), 'environments', `${envId}.json`);
  await fs.rm(filePath, { force: true });
}

export async function getHistory(folderPath: string): Promise<HistoryEntry[]> {
  const filePath = path.join(path.resolve(folderPath), 'history.json');
  return (await readJsonFile<HistoryEntry[]>(filePath)) ?? [];
}

export async function appendHistory(
  folderPath: string,
  entry: HistoryEntry,
  limit = 100
): Promise<HistoryEntry[]> {
  const filePath = path.join(path.resolve(folderPath), 'history.json');
  const existing = await getHistory(folderPath);
  const cap = Math.max(10, Math.min(500, limit || 100));
  const updated = [entry, ...existing].slice(0, cap);
  await writeJsonFile(filePath, updated);
  return updated;
}

export async function clearHistory(folderPath: string): Promise<void> {
  const filePath = path.join(path.resolve(folderPath), 'history.json');
  await writeJsonFile(filePath, []);
}

export async function getMcpProfiles(folderPath: string): Promise<McpServerProfile[]> {
  const filePath = path.join(path.resolve(folderPath), 'mcp-servers.json');
  return (await readJsonFile<McpServerProfile[]>(filePath)) ?? [];
}

export async function saveMcpProfiles(
  folderPath: string,
  profiles: McpServerProfile[]
): Promise<McpServerProfile[]> {
  const filePath = path.join(path.resolve(folderPath), 'mcp-servers.json');
  await writeJsonFile(filePath, profiles);
  return profiles;
}

export async function getFlows(folderPath: string): Promise<ApiFlow[]> {
  const filePath = path.join(path.resolve(folderPath), 'flows.json');
  return (await readJsonFile<ApiFlow[]>(filePath)) ?? [];
}

export async function saveFlows(
  folderPath: string,
  flows: ApiFlow[]
): Promise<ApiFlow[]> {
  const filePath = path.join(path.resolve(folderPath), 'flows.json');
  await writeJsonFile(filePath, flows);
  return flows;
}
