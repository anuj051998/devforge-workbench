import path from 'node:path';
import type { McpFolderEnvEntity } from '../Entities/index.js';
import { getRepository } from './db.js';

export class McpFolderEnvRepository {
  private get repo() {
    return getRepository<McpFolderEnvEntity>('mcp_folder_envs', ['folderPath']);
  }

  private key(folderPath: string): string {
    return path.resolve(folderPath).toLowerCase();
  }

  async findByFolder(folderPath: string): Promise<unknown[]> {
    const row = await this.repo.findById(this.key(folderPath));
    return row?.folderEnvs ?? [];
  }

  async saveForFolder(folderPath: string, folderEnvs: unknown[]): Promise<unknown[]> {
    const resolved = path.resolve(folderPath);
    const id = this.key(resolved);
    const existing = await this.repo.findById(id);
    if (existing) {
      await this.repo.update(id, { folderPath: resolved, folderEnvs });
    } else {
      await this.repo.create({ id, folderPath: resolved, folderEnvs });
    }
    return folderEnvs;
  }
}

export const mcpFolderEnvRepository = new McpFolderEnvRepository();
