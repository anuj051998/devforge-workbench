import path from 'node:path';
import type { GitRepoEntity } from '../Entities/index.js';
import { getRepository } from './db.js';

export interface SavedGitRepo {
  repoPath: string;
  name: string;
  lastOpenedAt: string;
}

export class GitRepoRepository {
  private get repo() {
    return getRepository<GitRepoEntity>('git_repos', ['lastOpenedAt']);
  }

  private key(repoPath: string): string {
    return path.resolve(repoPath).toLowerCase();
  }

  async listAll(): Promise<SavedGitRepo[]> {
    const rows = await this.repo.findAll({ sortBy: 'lastOpenedAt', order: 'desc' });
    return rows.map(({ repoPath, name, lastOpenedAt }) => ({
      repoPath,
      name,
      lastOpenedAt,
    }));
  }

  async remember(repoPath: string): Promise<SavedGitRepo[]> {
    const resolved = path.resolve(repoPath);
    const id = this.key(resolved);
    const name = path.basename(resolved) || resolved;
    const now = new Date().toISOString();
    const existing = await this.repo.findById(id);
    if (existing) {
      await this.repo.update(id, { repoPath: resolved, name, lastOpenedAt: now });
    } else {
      await this.repo.create({ id, repoPath: resolved, name, lastOpenedAt: now });
    }
    const all = await this.listAll();
    if (all.length > 20) {
      for (const extra of all.slice(20)) {
        await this.repo.delete(this.key(extra.repoPath));
      }
      return all.slice(0, 20);
    }
    return all;
  }

  async remove(repoPath: string): Promise<SavedGitRepo[]> {
    await this.repo.delete(this.key(repoPath));
    return this.listAll();
  }
}

export const gitRepoRepository = new GitRepoRepository();
