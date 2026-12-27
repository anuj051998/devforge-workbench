import path from 'node:path';
import type { BaseEntity } from '../Entities/index.js';
import { SqliteRepository } from './SqliteRepository.js';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const repoCache = new Map<string, SqliteRepository<any>>();

export function getGlobalDataDir(): string {
  return process.env.DEVFORGE_DATA_DIR || path.join(process.cwd(), 'devforge-data');
}

export function getDefaultProjectDir(): string {
  return path.join(getGlobalDataDir(), 'default-workspace');
}

export function getAppDbPath(): string {
  return path.join(getGlobalDataDir(), 'devforge.db');
}

export function makeScopedId(folderPath: string, itemId: string): string {
  return `${path.resolve(folderPath).toLowerCase()}::${itemId}`;
}

export function getRepository<T extends BaseEntity>(
  model: string,
  indexes: Array<keyof T & string> = []
): SqliteRepository<T> {
  const dbPath = getAppDbPath();
  const key = `${dbPath}::${model}`;
  let repo = repoCache.get(key) as SqliteRepository<T> | undefined;
  if (!repo) {
    repo = new SqliteRepository<T>(model, dbPath);
    for (const field of indexes) {
      repo.createIndex(field);
    }
    repoCache.set(key, repo);
  }
  return repo;
}

export function closeAllRepositories(): void {
  for (const repo of repoCache.values()) {
    repo.close();
  }
  repoCache.clear();
}
