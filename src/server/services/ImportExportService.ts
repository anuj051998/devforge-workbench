import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  Collection,
  CollectionImportSource,
  Environment,
  GlobalConfig,
  HistoryEntry,
  HttpRequestItem,
  KeyValuePair,
  ProjectData,
  WorkspaceExportBundle,
} from '../../shared/types.js';
import {
  fetchOpenApiSpecFromUrl,
  mergeImportedCollection,
  parseCollectionByFormat,
  parseCurlCommand,
  parseHarArchive,
  parseOpenApiSpec,
  parsePostmanCollection,
  parsePostmanEnvironment,
} from '../importers.js';
import { projectService } from './ProjectService.js';

function resolveWorkspaceImportPath(folderPath: string, filePath: string): string {
  const baseDir = path.resolve(folderPath);
  const resolved = path.resolve(baseDir, filePath.trim());
  const normBase = process.platform === 'win32' ? baseDir.toLowerCase() : baseDir;
  const normTarget = process.platform === 'win32' ? resolved.toLowerCase() : resolved;
  if (normTarget !== normBase && !normTarget.startsWith(normBase + path.sep)) {
    throw new Error('Import filePath must reside within the active workspace directory');
  }
  return resolved;
}

export class ImportExportService {
  async importPostmanCollection(
    folderPath: string,
    content?: string,
    filePath?: string
  ): Promise<Collection> {
    let text = content ?? '';
    if (!text.trim() && filePath?.trim()) {
      text = await fs.readFile(resolveWorkspaceImportPath(folderPath, filePath), 'utf8');
    }
    const collection = parsePostmanCollection(text);
    if (filePath?.trim()) {
      collection.importSource = {
        kind: 'file',
        location: filePath.trim(),
        format: 'postman',
        lastSyncedAt: new Date().toISOString(),
      };
    }
    await projectService.saveCollection(folderPath, collection);
    return collection;
  }

  async importPostmanEnvironment(
    folderPath: string,
    content: string
  ): Promise<Environment> {
    const environment = parsePostmanEnvironment(content);
    await projectService.saveEnvironment(folderPath, environment);
    return environment;
  }

  async importOpenApi(
    folderPath: string,
    content?: string,
    url?: string,
    filePath?: string
  ): Promise<Collection> {
    let specText = content ?? '';
    const urlToFetch =
      url?.trim() || (/^https?:\/\/\S+$/i.test(specText.trim()) ? specText.trim() : '');
    if (urlToFetch) {
      specText = await fetchOpenApiSpecFromUrl(urlToFetch);
    } else if (!specText.trim() && filePath?.trim()) {
      specText = await fs.readFile(resolveWorkspaceImportPath(folderPath, filePath), 'utf8');
    }
    const collection = parseOpenApiSpec(specText, urlToFetch || undefined);
    if (url?.trim()) {
      collection.importSource = {
        kind: 'url',
        location: url.trim(),
        format: 'openapi',
        lastSyncedAt: new Date().toISOString(),
      };
    } else if (filePath?.trim()) {
      collection.importSource = {
        kind: 'file',
        location: filePath.trim(),
        format: 'openapi',
        lastSyncedAt: new Date().toISOString(),
      };
    }
    await projectService.saveCollection(folderPath, collection);
    return collection;
  }

  async importHar(
    folderPath: string,
    content?: string,
    name?: string,
    filePath?: string
  ): Promise<Collection> {
    let text = content ?? '';
    if (!text.trim() && filePath?.trim()) {
      text = await fs.readFile(resolveWorkspaceImportPath(folderPath, filePath), 'utf8');
    }
    const collection = parseHarArchive(text, name || 'HAR Import');
    if (filePath?.trim()) {
      collection.importSource = {
        kind: 'file',
        location: filePath.trim(),
        format: 'har',
        lastSyncedAt: new Date().toISOString(),
      };
    }
    await projectService.saveCollection(folderPath, collection);
    return collection;
  }

  async syncCollection(
    folderPath: string,
    collectionId: string,
    overrideSource?: CollectionImportSource
  ): Promise<{ collection: Collection; addedCount: number; addedNames: string[] }> {
    const project = await projectService.ensureProjectFolder(folderPath);
    const col = project.collections.find((c) => c.id === collectionId);
    if (!col) throw new Error('Collection not found');

    const source = overrideSource ?? col.importSource;
    if (!source?.location?.trim()) {
      throw new Error('No import source URL or file path configured');
    }

    const rawText =
      source.kind === 'url'
        ? await fetchOpenApiSpecFromUrl(source.location.trim())
        : await fs.readFile(resolveWorkspaceImportPath(folderPath, source.location), 'utf8');

    const incoming = parseCollectionByFormat(rawText, source.format);
    const {
      collection: merged,
      addedCount,
      addedNames,
    } = mergeImportedCollection(col, incoming);
    merged.importSource = {
      ...source,
      lastSyncedAt: new Date().toISOString(),
    };
    await projectService.saveCollection(folderPath, merged);
    return { collection: merged, addedCount, addedNames };
  }

  parseCurl(curl: string): HttpRequestItem {
    return parseCurlCommand(curl);
  }

  async importDotenv(
    folderPath: string,
    name: string,
    content: string
  ): Promise<Environment> {
    const variables: KeyValuePair[] = [];
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq <= 0) continue;
      const key = line.slice(0, eq).trim();
      const value = line
        .slice(eq + 1)
        .trim()
        .replace(/^["']|["']$/g, '');
      const secret = /secret|token|key|password|pwd|auth/i.test(key);
      variables.push({ id: randomUUID(), key, value, enabled: true, secret });
    }
    const env: Environment = {
      id: randomUUID(),
      name: name.trim() || '.env Environment',
      variables,
    };
    await projectService.saveEnvironment(folderPath, env);
    return env;
  }

  async exportCollection(folderPath: string, collectionId: string): Promise<Collection> {
    const project = await projectService.ensureProjectFolder(folderPath);
    const col = project.collections.find((c) => c.id === collectionId);
    if (!col) throw new Error('Collection not found');
    return col;
  }

  async exportWorkspace(
    folderPath: string,
    stripSecrets: boolean
  ): Promise<WorkspaceExportBundle> {
    const project = await projectService.ensureProjectFolder(folderPath);
    const sanitizeVars = <T extends { secret?: boolean; value: string }>(vars: T[]): T[] =>
      stripSecrets ? vars.map((v) => (v.secret ? { ...v, value: '' } : v)) : vars;

    return {
      format: 'DevForgeWorkbench-workspace-v1',
      exportedAt: new Date().toISOString(),
      projectName: project.name,
      settings: project.settings,
      collections: project.collections.map((c) => ({
        ...c,
        variables: sanitizeVars(c.variables),
      })),
      environments: project.environments.map((e) => ({
        ...e,
        variables: sanitizeVars(e.variables),
      })),
    };
  }

  async importWorkspace(
    folderPath: string,
    content: string
  ): Promise<{ config: GlobalConfig; project: ProjectData; history: HistoryEntry[] }> {
    const bundle = JSON.parse(content) as WorkspaceExportBundle;
    if (bundle?.format !== 'DevForgeWorkbench-workspace-v1') {
      throw new Error('Invalid DevForgeWorkbench workspace bundle');
    }
    const project = await projectService.ensureProjectFolder(
      folderPath,
      bundle.projectName
    );
    for (const col of bundle.collections ?? []) {
      await projectService.saveCollection(project.folderPath, col);
    }
    for (const env of bundle.environments ?? []) {
      await projectService.saveEnvironment(project.folderPath, env);
    }
    const updated = await projectService.ensureProjectFolder(project.folderPath);
    const config = await projectService.getGlobalConfig();
    const history = await projectService.getHistory(project.folderPath);
    return { config, project: updated, history };
  }
}

export const importExportService = new ImportExportService();
