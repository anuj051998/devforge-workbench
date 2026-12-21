import fs from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import type {
  FolderCompareMode,
  FolderSyncDirection,
  SavedDiagram,
  SequenceGeneratePayload,
  SequenceTrafficItem,
  ShadowReplayPayload,
} from '../../shared/workbenchTypes.js';
import { getFlows, saveFlows } from '../storage.js';
import { checkContractDrift } from './contractGuardService.js';
import {
  clearRecordedCalls,
  exportRecordedAsHar,
  getRecorderStatus,
  launchInspectorBrowser,
  listBrowserTabs,
  saveRecordedAsCollection,
  saveRecordedAsFlow,
  startTabRecording,
  stopTabRecording,
  syncAuthFromRecorded,
} from './browserRecorderService.js';
import {
  applySyncPlan,
  buildSyncPlan,
  copyFolderItems,
  deleteFolderItems,
  generateUnifiedPatch,
  listGitRefs,
  readFolderFileDiff,
  revealInExplorer,
  saveFolderFile,
  scanFolders,
} from './folderCompareService.js';
import {
  buildAutoWiredFlowFromTraffic,
  generateSequenceDiagram,
} from './sequenceGeneratorService.js';
import { runShadowReplay } from './shadowReplayService.js';
import {
  deleteDiagram,
  inspectPemCertificates,
  listDiagrams,
  queryJsonData,
  saveDiagram,
} from './workbenchService.js';

export async function workbenchController(app: FastifyInstance): Promise<void> {
  app.get('/diagrams', async (req) => {
    const { folderPath } = req.query as { folderPath?: string };
    if (!folderPath) return { diagrams: [] };
    const diagrams = await listDiagrams(folderPath);
    return { diagrams };
  });

  app.post('/diagrams', async (req, reply) => {
    const body = req.body as {
      folderPath?: string;
      diagram?: Omit<SavedDiagram, 'id' | 'updatedAt'> & { id?: string };
    };
    if (!body?.folderPath || !body?.diagram) {
      return reply.code(400).send({ error: 'folderPath and diagram are required' });
    }
    const saved = await saveDiagram(body.folderPath, body.diagram);
    return { diagram: saved };
  });

  app.delete('/diagrams/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const { folderPath } = req.query as { folderPath?: string };
    if (!folderPath) {
      return reply.code(400).send({ error: 'folderPath is required' });
    }
    await deleteDiagram(folderPath, id);
    return { ok: true };
  });

  app.get('/arch-designs', async (req) => {
    const { folderPath } = req.query as { folderPath?: string };
    if (!folderPath) return { designs: [] };
    try {
      const raw = await fs.readFile(path.join(folderPath, 'arch-designs.json'), 'utf8');
      const parsed = JSON.parse(raw);
      return { designs: Array.isArray(parsed) ? parsed : [] };
    } catch {
      return { designs: [] };
    }
  });

  app.post('/arch-designs', async (req, reply) => {
    const body = req.body as { folderPath?: string; design?: { id: string } & Record<string, unknown> };
    if (!body?.folderPath || !body?.design?.id) {
      return reply.code(400).send({ error: 'folderPath and design are required' });
    }
    const file = path.join(body.folderPath, 'arch-designs.json');
    let list: Array<{ id: string }> = [];
    try {
      const raw = await fs.readFile(file, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      // new file
    }
    const next = [body.design, ...list.filter((d) => d.id !== body.design!.id)];
    await fs.mkdir(body.folderPath, { recursive: true });
    await fs.writeFile(file, JSON.stringify(next, null, 2), 'utf8');
    return { designs: next };
  });

  app.delete('/arch-designs/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const { folderPath } = req.query as { folderPath?: string };
    if (!folderPath) return reply.code(400).send({ error: 'folderPath is required' });
    const file = path.join(folderPath, 'arch-designs.json');
    let list: Array<{ id: string }> = [];
    try {
      const raw = await fs.readFile(file, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      return { designs: [] };
    }
    const next = list.filter((d) => d.id !== id);
    await fs.writeFile(file, JSON.stringify(next, null, 2), 'utf8');
    return { designs: next };
  });

  app.post('/cert/inspect', async (req) => {
    const body = req.body as { pem?: string };
    return inspectPemCertificates(body?.pem ?? '');
  });

  app.post('/json-query', async (req) => {
    const body = req.body as {
      jsonText?: string;
      mode?: 'sql' | 'jsonpath';
      queryExpr?: string;
    };
    return queryJsonData(
      body?.jsonText ?? '',
      body?.mode ?? 'sql',
      body?.queryExpr ?? 'SELECT * FROM data'
    );
  });

  app.post('/shadow-replay', async (req, reply) => {
    const body = req.body as ShadowReplayPayload | undefined;
    if (!body?.baseUrlA?.trim() || !body?.baseUrlB?.trim() || !Array.isArray(body.requests)) {
      return reply
        .code(400)
        .send({ error: 'baseUrlA, baseUrlB, and requests[] are required' });
    }
    return runShadowReplay(body);
  });

  app.post('/sequence/generate', async (req) => {
    const body = (req.body as SequenceGeneratePayload) ?? { items: [] };
    return generateSequenceDiagram(body);
  });

  app.post('/sequence/to-flow', async (req, reply) => {
    const body = req.body as {
      items?: SequenceTrafficItem[];
      flowName?: string;
      folderPath?: string;
      saveToProject?: boolean;
    };
    if (!Array.isArray(body?.items) || body.items.length === 0) {
      return reply.code(400).send({ error: 'items[] is required' });
    }
    const flow = buildAutoWiredFlowFromTraffic(body.items, body.flowName);
    if (body.saveToProject && body.folderPath) {
      const existing = await getFlows(body.folderPath);
      await saveFlows(body.folderPath, [...existing, flow]);
    }
    return { flow };
  });

  app.post('/contract/check', async (req, reply) => {
    const body = req.body as {
      baselineJson?: string;
      baselineStatus?: number;
      targetJson?: string;
      targetUrl?: string;
      method?: string;
    };
    if (!body?.baselineJson?.trim()) {
      return reply.code(400).send({ error: 'baselineJson is required' });
    }
    try {
      return await checkContractDrift({
        baselineJson: body.baselineJson,
        baselineStatus: body.baselineStatus,
        targetJson: body.targetJson,
        targetUrl: body.targetUrl,
        method: body.method,
      });
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : 'Contract check failed',
      });
    }
  });

  app.post('/folder-compare/git-refs', async (req) => {
    const body = req.body as { repoPath?: string };
    if (!body?.repoPath?.trim()) return { isGitRepo: false, refs: [] };
    return listGitRefs(body.repoPath.trim());
  });

  app.post('/folder-compare/scan', async (req, reply) => {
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
      return await scanFolders({
        leftPath: body.leftPath.trim(),
        rightPath: body.rightPath?.trim() || body.leftPath.trim(),
        rightGitRef: body.rightGitRef?.trim(),
        mode: body.mode,
        ignorePatterns: body.ignorePatterns,
        includePatterns: body.includePatterns,
      });
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : 'Folder scan failed',
      });
    }
  });

  app.post('/folder-compare/file', async (req, reply) => {
    const body = req.body as {
      leftPath?: string;
      rightPath?: string;
      rightGitRef?: string;
      relativePath?: string;
    };
    if (!body?.leftPath?.trim() || (!body?.rightPath?.trim() && !body?.rightGitRef?.trim()) || !body?.relativePath) {
      return reply
        .code(400)
        .send({ error: 'leftPath, rightPath (or rightGitRef), and relativePath are required' });
    }
    try {
      return await readFolderFileDiff({
        leftPath: body.leftPath.trim(),
        rightPath: body.rightPath?.trim() || body.leftPath.trim(),
        rightGitRef: body.rightGitRef?.trim(),
        relativePath: body.relativePath,
      });
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : 'Failed to read file diff',
      });
    }
  });

  app.post('/folder-compare/save-file', async (req, reply) => {
    const body = req.body as {
      rootPath?: string;
      relativePath?: string;
      content?: string;
    };
    if (!body?.rootPath?.trim() || !body?.relativePath || typeof body.content !== 'string') {
      return reply
        .code(400)
        .send({ error: 'rootPath, relativePath, and content are required' });
    }
    try {
      return await saveFolderFile({
        rootPath: body.rootPath.trim(),
        relativePath: body.relativePath,
        content: body.content,
      });
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : 'Failed to save file',
      });
    }
  });

  app.post('/folder-compare/copy', async (req, reply) => {
    const body = req.body as {
      sourceRoot?: string;
      targetRoot?: string;
      relativePaths?: string[];
    };
    if (
      !body?.sourceRoot?.trim() ||
      !body?.targetRoot?.trim() ||
      !Array.isArray(body.relativePaths)
    ) {
      return reply
        .code(400)
        .send({ error: 'sourceRoot, targetRoot, and relativePaths[] are required' });
    }
    try {
      return await copyFolderItems({
        sourceRoot: body.sourceRoot.trim(),
        targetRoot: body.targetRoot.trim(),
        relativePaths: body.relativePaths,
      });
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : 'Failed to copy items',
      });
    }
  });

  app.post('/folder-compare/delete', async (req, reply) => {
    const body = req.body as {
      leftPath?: string;
      rightPath?: string;
      target?: 'left' | 'right' | 'both';
      relativePaths?: string[];
    };
    if (!body?.target || !Array.isArray(body.relativePaths)) {
      return reply
        .code(400)
        .send({ error: 'target and relativePaths[] are required' });
    }
    try {
      return await deleteFolderItems({
        leftPath: body.leftPath?.trim(),
        rightPath: body.rightPath?.trim(),
        target: body.target,
        relativePaths: body.relativePaths,
      });
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : 'Failed to delete items',
      });
    }
  });

  app.post('/folder-compare/sync-plan', async (req, reply) => {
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
      return reply
        .code(400)
        .send({ error: 'leftPath, rightPath, and direction are required' });
    }
    try {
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
      return reply.code(400).send({
        error: err instanceof Error ? err.message : 'Failed to build sync plan',
      });
    }
  });

  app.post('/folder-compare/sync-apply', async (req, reply) => {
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
      return reply
        .code(400)
        .send({ error: 'leftPath, rightPath, and direction are required' });
    }
    try {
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
      return reply.code(400).send({
        error: err instanceof Error ? err.message : 'Failed to apply sync',
      });
    }
  });

  app.post('/folder-compare/patch', async (req, reply) => {
    const body = req.body as {
      leftPath?: string;
      rightPath?: string;
      relativePaths?: string[];
    };
    if (!body?.leftPath?.trim() || !body?.rightPath?.trim() || !Array.isArray(body.relativePaths)) {
      return reply
        .code(400)
        .send({ error: 'leftPath, rightPath, and relativePaths[] are required' });
    }
    try {
      return await generateUnifiedPatch({
        leftPath: body.leftPath.trim(),
        rightPath: body.rightPath.trim(),
        relativePaths: body.relativePaths,
      });
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : 'Failed to generate patch',
      });
    }
  });

  app.post('/folder-compare/reveal', async (req, reply) => {
    const body = req.body as { rootPath?: string; relativePath?: string };
    if (!body?.rootPath?.trim()) {
      return reply.code(400).send({ error: 'rootPath is required' });
    }
    try {
      return await revealInExplorer({
        rootPath: body.rootPath.trim(),
        relativePath: body.relativePath,
      });
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : 'Failed to reveal path',
      });
    }
  });

  app.get('/browser-recorder/tabs', async (req) => {
    const { port } = req.query as { port?: string };
    return listBrowserTabs(port ? Number(port) || 9222 : 9222);
  });

  app.post('/browser-recorder/launch', async (req) => {
    const body = req.body as { port?: number; startUrl?: string; folderPath?: string };
    return launchInspectorBrowser({
      port: body?.port,
      startUrl: body?.startUrl,
      folderPath: body?.folderPath,
    });
  });

  app.post('/browser-recorder/start', async (req, reply) => {
    const body = req.body as { port?: number; tabId?: string; includeAllTypes?: boolean };
    if (!body?.tabId) {
      return reply.code(400).send({ error: 'tabId is required' });
    }
    try {
      return await startTabRecording({
        port: body.port,
        tabId: body.tabId,
        includeAllTypes: body.includeAllTypes,
      });
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : 'Failed to start tab recording',
      });
    }
  });

  app.post('/browser-recorder/stop', async () => {
    return stopTabRecording();
  });

  app.get('/browser-recorder/status', async () => {
    return getRecorderStatus();
  });

  app.post('/browser-recorder/clear', async () => {
    return clearRecordedCalls();
  });

  app.post('/browser-recorder/save-collection', async (req, reply) => {
    const body = req.body as {
      folderPath?: string;
      collectionName?: string;
      callIds?: string[];
    };
    if (!body?.folderPath?.trim()) {
      return reply.code(400).send({ error: 'folderPath is required' });
    }
    try {
      return await saveRecordedAsCollection({
        folderPath: body.folderPath.trim(),
        collectionName: body.collectionName ?? '',
        callIds: body.callIds,
      });
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : 'Failed to save collection',
      });
    }
  });

  app.post('/browser-recorder/save-flow', async (req, reply) => {
    const body = req.body as { folderPath?: string; flowName?: string };
    if (!body?.folderPath?.trim()) {
      return reply.code(400).send({ error: 'folderPath is required' });
    }
    try {
      return await saveRecordedAsFlow({
        folderPath: body.folderPath.trim(),
        flowName: body.flowName,
      });
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : 'Failed to save flow',
      });
    }
  });

  app.post('/browser-recorder/sync-auth', async (req, reply) => {
    const body = req.body as { folderPath?: string };
    if (!body?.folderPath?.trim()) {
      return reply.code(400).send({ error: 'folderPath is required' });
    }
    try {
      return await syncAuthFromRecorded({ folderPath: body.folderPath.trim() });
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : 'Failed to sync auth',
      });
    }
  });

  app.get('/browser-recorder/export-har', async () => {
    return exportRecordedAsHar();
  });
}
