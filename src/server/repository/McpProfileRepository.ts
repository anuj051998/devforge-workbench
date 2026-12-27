import path from 'node:path';
import type { McpServerProfile } from '../../shared/types.js';
import type { McpProfileEntity } from '../Entities/index.js';
import { getRepository } from './db.js';

export class McpProfileRepository {
  private get repo() {
    return getRepository<McpProfileEntity>('mcp_profiles', ['folderPath']);
  }

  async findByFolder(folderPath: string): Promise<McpServerProfile[]> {
    const resolved = path.resolve(folderPath);
    const rows = await this.repo.findAll({ filter: { folderPath: resolved } });
    return rows.map((r) => r.profile);
  }

  async replaceForFolder(
    folderPath: string,
    profiles: McpServerProfile[]
  ): Promise<McpServerProfile[]> {
    const resolved = path.resolve(folderPath);
    await this.repo.deleteMany({ folderPath: resolved });
    if (profiles.length > 0) {
      await this.repo.createMany(
        profiles.map((profile) => ({
          id: `${resolved.toLowerCase()}::${profile.id}`,
          folderPath: resolved,
          profile,
        }))
      );
    }
    return profiles;
  }
}

export const mcpProfileRepository = new McpProfileRepository();
