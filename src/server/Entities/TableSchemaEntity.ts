import type { BaseEntity } from './BaseEntity.js';

export interface TableColumnDef {
  id: string;
  name: string;
  type: string;
  primaryKey: boolean;
  nullable: boolean;
  unique: boolean;
  defaultValue?: string;
}

export interface TableDef {
  id: string;
  name: string;
  x: number;
  y: number;
  columns: TableColumnDef[];
}

export interface TableRelationDef {
  id: string;
  fromTableId: string;
  fromColumnId: string;
  toTableId: string;
  toColumnId: string;
  kind: '1:1' | '1:N' | 'N:M';
}

export interface TableSchemaEntity extends BaseEntity {
  folderPath: string;
  name: string;
  dialect: 'postgres' | 'mysql' | 'sqlite' | 'mssql';
  tables: TableDef[];
  relations: TableRelationDef[];
}
