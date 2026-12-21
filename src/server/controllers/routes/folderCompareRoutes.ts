import type { FastifyInstance } from 'fastify';
import type { FolderCompareMode, FolderSyncDirection } from '../../../shared/workbenchTypes.js';
import { registerGuardedRoutes } from './featureGuard.js';

let svcPromise: Promise<typeof import('../folderCompareService.js')> | null = null;
const loadSvc = () => (svcPromise ??= import('../folderCompareService.js'));

export function registerFolderCompareRoutes(app: FastifyInstance): void {
  registerGuardedRoutes(app, 'folderCompare', (scoped) => {
    scoped.post('/folder-compare/git-refs', async (req) => {
      const body = req.body as { repoPath?: string };
      if (!body?.repoPath?.trim()) return { isGitRepo: false, refs: [] };
      const { listGitRefs } = await loadSvc();
      return listGitRefs(body.repoPath.trim());
    });

    scoped.post('/folder-compare/scan', async (req, reply) => {
      const body = req.body as {
        leftPath?: string;
        rightPath?: string;
        rightGitRef?: string;
        mode?: FolderCompareMode;
        ignorePatterns?: string[];
        includePatterns?: string[];
      };
      if (!body?.leftPath?.trim() || (!body?.rightPath?.trim() && !body?.rightGitRef?.trim())) {
        return reply.code(400).send({ error: 'leftPath and rightPath (or rightGitRef) are required' });
      }
      try {
        const { scanFolders } = await loadSvc();
        return await scanFolders({
          leftPath: body.leftPath.trim(),
          rightPath: body.rightPath?.trim() || body.leftPath.trim(),
          rightGitRef: body.rightGitRef?.trim(),
          mode: body.mode,
          ignorePatterns: body.ignorePatterns,
          includePatterns: body.includePatterns,
        });
      } catch (err) {
        return reply.code(400).send({ error: err instanceof Error ? err.message : 'Folder scan failed' });
      }
    });

    scoped.post('/folder-compare/file', async (req, reply) => {
      const body = req.body as {
        leftPath?: string;
        rightPath?: string;
        rightGitRef?: string;
        relativePath?: string;
      };
      if (!body?.leftPath?.trim() || (!body?.rightPath?.trim() && !body?.rightGitRef?.trim()) || !body?.relativePath) {
        return reply.code(400).send({ error: 'leftPath, rightPath (or rightGitRef), and relativePath are required' });
      }
      try {
        const { readFolderFileDiff } = await loadSvc();
        return await readFolderFileDiff({
          leftPath: body.leftPath.trim(),
          rightPath: body.rightPath?.trim() || body.leftPath.trim(),
          rightGitRef: body.rightGitRef?.trim(),
          relativePath: body.relativePath,
        });
      } catch (err) {
        return reply.code(400).send({ error: err instanceof Error ? err.message : 'Failed to read file diff' });
      }
    });

    scoped.post('/folder-compare/save-file', async (req, reply) => {
      const body = req.body as { rootPath?: string; relativePath?: string; content?: string };
      if (!body?.rootPath?.trim() || !body?.relativePath || typeof body.content !== 'string') {
        return reply.code(400).send({ error: 'rootPath, relativePath, and content are required' });
      }
      try {
        const { saveFolderFile } = await loadSvc();
        return await saveFolderFile({
          rootPath: body.rootPath.trim(),
          relativePath: body.relativePath,
          content: body.content,
        });
      } catch (err) {
        return reply.code(400).send({ error: err instanceof Error ? err.message : 'Failed to save file' });
      }
    });

    scoped.post('/folder-compare/copy', async (req, reply) => {
      const body = req.body as { sourceRoot?: string; targetRoot?: string; relativePaths?: string[] };
      if (!body?.sourceRoot?.trim() || !body?.targetRoot?.trim() || !Array.isArray(body.relativePaths)) {
        return reply.code(400).send({ error: 'sourceRoot, targetRoot, and relativePaths[] are required' });
      }
      try {
        const { copyFolderItems } = await loadSvc();
        return await copyFolderItems({
          sourceRoot: body.sourceRoot.trim(),
          targetRoot: body.targetRoot.trim(),
          relativePaths: body.relativePaths,
        });
      } catch (err) {
        return reply.code(400).send({ error: err instanceof Error ? err.message : 'Failed to copy items' });
      }
    });

    scoped.post('/folder-compare/delete', async (req, reply) => {
      const body = req.body as {
        leftPath?: string;
        rightPath?: string;
        target?: 'left' | 'right' | 'both';
        relativePaths?: string[];
      };
      if (!body?.target || !Array.isArray(body.relativePaths)) {
        return reply.code(400).send({ error: 'target and relativePaths[] are required' });
      }
      try {
        const { deleteFolderItems } = await loadSvc();
        return await deleteFolderItems({
          leftPath: body.leftPath?.trim(),
          rightPath: body.rightPath?.trim(),
          target: body.target,
          relativePaths: body.relativePaths,
        });
      } catch (err) {
        return reply.code(400).send({ error: err instanceof Error ? err.message : 'Failed to delete items' });
      }
    });

    scoped.post('/folder-compare/sync-plan', async (req, reply) => {
      const body = req.body as {
        leftPath?: string;
        rightPath?: string;
        direction?: FolderSyncDirection;
        deleteExtra?: boolean;
        mode?: FolderCompareMode;
        ignorePatterns?: string[];
        includePatterns?: string[];
      };
      if (!body?.leftPath?.trim() || !body?.rightPath?.trim() || !body?.direction) {
        return reply.code(400).send({ error: 'leftPath, rightPath, and direction are required' });
      }
      try {
        const { buildSyncPlan } = await loadSvc();
        return await buildSyncPlan({
          leftPath: body.leftPath.trim(),
          rightPath: body.rightPath.trim(),
          direction: body.direction,
          deleteExtra: body.deleteExtra,
          mode: body.mode,
          ignorePatterns: body.ignorePatterns,
          includePatterns: body.includePatterns,
        });
      } catch (err) {
        return reply.code(400).send({ error: err instanceof Error ? err.message : 'Failed to build sync plan' });
      }
    });

    scoped.post('/folder-compare/sync-apply', async (req, reply) => {
      const body = req.body as {
        leftPath?: string;
        rightPath?: string;
        direction?: FolderSyncDirection;
        deleteExtra?: boolean;
        mode?: FolderCompareMode;
        ignorePatterns?: string[];
        includePatterns?: string[];
      };
      if (!body?.leftPath?.trim() || !body?.rightPath?.trim() || !body?.direction) {
        return reply.code(400).send({ error: 'leftPath, rightPath, and direction are required' });
      }
      try {
        const { applySyncPlan } = await loadSvc();
        return await applySyncPlan({
          leftPath: body.leftPath.trim(),
          rightPath: body.rightPath.trim(),
          direction: body.direction,
          deleteExtra: body.deleteExtra,
          mode: body.mode,
          ignorePatterns: body.ignorePatterns,
          includePatterns: body.includePatterns,
        });
      } catch (err) {
        return reply.code(400).send({ error: err instanceof Error ? err.message : 'Failed to apply sync' });
      }
    });

    scoped.post('/folder-compare/patch', async (req, reply) => {
      const body = req.body as { leftPath?: string; rightPath?: string; relativePaths?: string[] };
      if (!body?.leftPath?.trim() || !body?.rightPath?.trim() || !Array.isArray(body.relativePaths)) {
        return reply.code(400).send({ error: 'leftPath, rightPath, and relativePaths[] are required' });
      }
      try {
        const { generateUnifiedPatch } = await loadSvc();
        return await generateUnifiedPatch({
          leftPath: body.leftPath.trim(),
          rightPath: body.rightPath.trim(),
          relativePaths: body.relativePaths,
        });
      } catch (err) {
        return reply.code(400).send({ error: err instanceof Error ? err.message : 'Failed to generate patch' });
      }
    });

    scoped.post('/folder-compare/reveal', async (req, reply) => {
      const body = req.body as { rootPath?: string; relativePath?: string };
      if (!body?.rootPath?.trim()) {
        return reply.code(400).send({ error: 'rootPath is required' });
      }
      try {
        const { revealInExplorer } = await loadSvc();
        return await revealInExplorer({
          rootPath: body.rootPath.trim(),
          relativePath: body.relativePath,
        });
      } catch (err) {
        return reply.code(400).send({ error: err instanceof Error ? err.message : 'Failed to reveal path' });
      }
    });
  });
}
