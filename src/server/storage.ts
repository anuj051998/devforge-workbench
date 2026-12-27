import type {
  ApiFlow,
  Collection,
  Environment,
  GlobalConfig,
  HistoryEntry,
  McpServerProfile,
  ProjectData,
  ProjectMeta,
} from '../shared/types.js';
import {
  DEFAULT_APP_SETTINGS,
  invalidateGlobalConfigCache,
  projectService,
} from './services/ProjectService.js';

export { DEFAULT_APP_SETTINGS, invalidateGlobalConfigCache };

export async function getGlobalConfig(): Promise<GlobalConfig> {
  return projectService.getGlobalConfig();
}

export async function saveGlobalConfig(config: GlobalConfig): Promise<GlobalConfig> {
  return projectService.saveGlobalConfig(config);
}

export async function rememberFolder(
  folderPath: string,
  projectName: string,
  setActive = true
): Promise<GlobalConfig> {
  return projectService.rememberFolder(folderPath, projectName, setActive);
}

export async function forgetFolder(folderPath: string): Promise<GlobalConfig> {
  return projectService.forgetFolder(folderPath);
}

export async function ensureProjectFolder(
  folderPath: string,
  fallbackName?: string
): Promise<ProjectData> {
  return projectService.ensureProjectFolder(folderPath, fallbackName);
}

export async function getActiveOrDefaultProject(): Promise<ProjectData> {
  return projectService.getActiveOrDefaultProject();
}

export async function saveProjectMeta(
  folderPath: string,
  meta: ProjectMeta
): Promise<ProjectMeta> {
  return projectService.saveProjectMeta(folderPath, meta);
}

export async function saveCollection(
  folderPath: string,
  collection: Collection
): Promise<Collection> {
  return projectService.saveCollection(folderPath, collection);
}

export async function deleteCollection(
  folderPath: string,
  collectionId: string
): Promise<void> {
  return projectService.deleteCollection(folderPath, collectionId);
}

export async function saveEnvironment(
  folderPath: string,
  env: Environment
): Promise<Environment> {
  return projectService.saveEnvironment(folderPath, env);
}

export async function deleteEnvironment(folderPath: string, envId: string): Promise<void> {
  return projectService.deleteEnvironment(folderPath, envId);
}

export async function getHistory(folderPath: string): Promise<HistoryEntry[]> {
  return projectService.getHistory(folderPath);
}

export async function appendHistory(
  folderPath: string,
  entry: HistoryEntry,
  limit = 100
): Promise<HistoryEntry[]> {
  return projectService.appendHistory(folderPath, entry, limit);
}

export async function clearHistory(folderPath: string): Promise<void> {
  return projectService.clearHistory(folderPath);
}

export async function getMcpProfiles(folderPath: string): Promise<McpServerProfile[]> {
  return projectService.getMcpProfiles(folderPath);
}

export async function saveMcpProfiles(
  folderPath: string,
  profiles: McpServerProfile[]
): Promise<McpServerProfile[]> {
  return projectService.saveMcpProfiles(folderPath, profiles);
}

export async function getFlows(folderPath: string): Promise<ApiFlow[]> {
  return projectService.getFlows(folderPath);
}

export async function saveFlows(
  folderPath: string,
  flows: ApiFlow[]
): Promise<ApiFlow[]> {
  return projectService.saveFlows(folderPath, flows);
}
