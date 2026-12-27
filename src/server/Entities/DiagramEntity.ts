import type { SavedDiagram } from '../../shared/workbenchTypes.js';
import type { BaseEntity } from './BaseEntity.js';

export interface DiagramEntity extends BaseEntity {
  folderPath: string;
  diagram: SavedDiagram;
}
