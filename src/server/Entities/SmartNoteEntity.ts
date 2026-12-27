import type { BaseEntity } from './BaseEntity.js';

export interface SmartNoteEntity extends BaseEntity {
  folderPath: string;
  title: string;
  content: string;
  tags: string[];
  pinned: boolean;
}
