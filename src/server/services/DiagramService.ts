import { randomUUID } from 'node:crypto';
import type { SavedDiagram } from '../../shared/workbenchTypes.js';
import { archDesignRepository, diagramRepository } from '../repository/index.js';

export class DiagramService {
  async listDiagrams(folderPath: string): Promise<SavedDiagram[]> {
    return diagramRepository.findByFolder(folderPath);
  }

  async saveDiagram(
    folderPath: string,
    diagram: Omit<SavedDiagram, 'id' | 'updatedAt'> & { id?: string }
  ): Promise<SavedDiagram> {
    const saved: SavedDiagram = {
      id: diagram.id || randomUUID(),
      name: diagram.name.trim() || 'Untitled Diagram',
      type: diagram.type || 'flowchart',
      code: diagram.code,
      updatedAt: new Date().toISOString(),
    };
    return diagramRepository.save(folderPath, saved);
  }

  async deleteDiagram(folderPath: string, id: string): Promise<void> {
    await diagramRepository.delete(folderPath, id);
  }

  async listArchDesigns(
    folderPath: string
  ): Promise<Array<{ id: string } & Record<string, unknown>>> {
    return archDesignRepository.findByFolder(folderPath);
  }

  async saveArchDesign(
    folderPath: string,
    design: { id: string } & Record<string, unknown>
  ): Promise<Array<{ id: string } & Record<string, unknown>>> {
    return archDesignRepository.upsert(folderPath, design);
  }

  async deleteArchDesign(
    folderPath: string,
    id: string
  ): Promise<Array<{ id: string } & Record<string, unknown>>> {
    return archDesignRepository.delete(folderPath, id);
  }
}

export const diagramService = new DiagramService();
