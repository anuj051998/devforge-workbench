import type { BaseEntity } from './BaseEntity.js';

export interface ChecklistTaskItem {
  id: string;
  text: string;
  description?: string;
  done: boolean;
  priority: 'high' | 'medium' | 'low';
  category: string;
}

export interface ChecklistEntity extends BaseEntity {
  folderPath: string;
  title: string;
  description?: string;
  items: ChecklistTaskItem[];
}
