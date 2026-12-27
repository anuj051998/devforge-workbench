import type {
  ChecklistEntity,
  SmartNoteEntity,
} from '../Entities/index.js';
import {
  checklistRepository,
  smartNoteRepository,
} from '../repository/index.js';

export class ProductivityService {
  // Smart Notes
  listNotes(folderPath: string): Promise<SmartNoteEntity[]> {
    return smartNoteRepository.findByFolder(folderPath);
  }

  saveNote(
    folderPath: string,
    note: Omit<SmartNoteEntity, 'id' | 'createdAt' | 'updatedAt' | 'folderPath'> & {
      id?: string;
    }
  ): Promise<SmartNoteEntity> {
    return smartNoteRepository.save(folderPath, note);
  }

  deleteNote(id: string): Promise<boolean> {
    return smartNoteRepository.delete(id);
  }

  // Checklists
  listChecklists(folderPath: string): Promise<ChecklistEntity[]> {
    return checklistRepository.findByFolder(folderPath);
  }

  saveChecklist(
    folderPath: string,
    checklist: Omit<ChecklistEntity, 'id' | 'createdAt' | 'updatedAt' | 'folderPath'> & {
      id?: string;
    }
  ): Promise<ChecklistEntity> {
    return checklistRepository.save(folderPath, checklist);
  }

  deleteChecklist(id: string): Promise<boolean> {
    return checklistRepository.delete(id);
  }
}

export const productivityService = new ProductivityService();
