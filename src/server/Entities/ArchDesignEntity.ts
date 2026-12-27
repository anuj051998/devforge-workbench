import type { BaseEntity } from './BaseEntity.js';

export interface ArchDesignEntity extends BaseEntity {
  folderPath: string;
  designId: string;
  design: { id: string } & Record<string, unknown>;
}
