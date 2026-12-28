import type { BaseEntity } from './BaseEntity.js';

export interface ImageColorPickerEntity extends BaseEntity {
  name: string;
  payload: string;
}
