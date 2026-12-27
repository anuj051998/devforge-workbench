import type { TableSchemaEntity } from '../Entities/index.js';
import { tableSchemaRepository } from '../repository/index.js';

export class TableDesignerService {
  listSchemas(folderPath: string): Promise<TableSchemaEntity[]> {
    return tableSchemaRepository.findByFolder(folderPath);
  }

  saveSchema(
    folderPath: string,
    schema: Omit<TableSchemaEntity, 'id' | 'createdAt' | 'updatedAt' | 'folderPath'> & {
      id?: string;
    }
  ): Promise<TableSchemaEntity> {
    return tableSchemaRepository.save(folderPath, schema);
  }

  deleteSchema(id: string): Promise<boolean> {
    return tableSchemaRepository.delete(id);
  }
}

export const tableDesignerService = new TableDesignerService();
