import path from 'node:path';
import type { SavedDiagram } from '../../shared/workbenchTypes.js';
import type { DiagramEntity } from '../Entities/index.js';
import { getRepository, makeScopedId } from './db.js';

export class DiagramRepository {
  private get repo() {
    return getRepository<DiagramEntity>('diagrams', ['folderPath', 'updatedAt']);
  }

  async findByFolder(folderPath: string): Promise<SavedDiagram[]> {
    const resolved = path.resolve(folderPath);
    const rows = await this.repo.findAll({
      filter: { folderPath: resolved },
      sortBy: 'updatedAt',
      order: 'desc',
    });
    return rows
      .map((r) => r.diagram)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async save(folderPath: string, diagram: SavedDiagram): Promise<SavedDiagram> {
    const resolved = path.resolve(folderPath);
    const id = makeScopedId(resolved, diagram.id);
    const existing = await this.repo.findById(id);
    if (existing) {
      await this.repo.update(id, { folderPath: resolved, diagram });
    } else {
      await this.repo.create({ id, folderPath: resolved, diagram });
    }
    return diagram;
  }

  async delete(folderPath: string, diagramId: string): Promise<boolean> {
    return this.repo.delete(makeScopedId(folderPath, diagramId));
  }
}

export const diagramRepository = new DiagramRepository();
