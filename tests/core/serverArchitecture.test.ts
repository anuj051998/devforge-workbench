import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import Fastify from 'fastify';
import { registerControllers } from '../../src/server/controllers/index.js';
import {
  archDesignRepository,
  closeAllRepositories,
  collectionRepository,
  cookieRepository,
  diagramRepository,
  environmentRepository,
  flowRepository,
  gitRepoRepository,
  historyRepository,
  mcpFolderEnvRepository,
  mcpProfileRepository,
  monitorRepository,
} from '../../src/server/repository/index.js';
import {
  invalidateGlobalConfigCache,
  projectService,
} from '../../src/server/services/ProjectService.js';

test('Server architecture: SqliteRepository, Services, and Controllers end-to-end', async () => {
  const prevDataDir = process.env.DEVFORGE_DATA_DIR;
  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'dfw-arch-test-'));
  const dataDir = path.join(tmpRoot, 'data');
  const workspaceA = path.join(tmpRoot, 'ws-a');
  const workspaceB = path.join(tmpRoot, 'ws-b');
  await fs.mkdir(dataDir, { recursive: true });
  await fs.mkdir(workspaceA, { recursive: true });
  await fs.mkdir(workspaceB, { recursive: true });

  process.env.DEVFORGE_DATA_DIR = dataDir;
  invalidateGlobalConfigCache();

  const app = Fastify();
  registerControllers(app);

  try {
    // 1. Health & Bootstrap
    const health = await app.inject({ method: 'GET', url: '/api/health' });
    assert.equal(health.statusCode, 200);
    assert.equal(health.json().ok, true);

    const openRes = await app.inject({
      method: 'POST',
      url: '/api/projects/open',
      payload: { folderPath: workspaceA, name: 'Workspace A' },
    });
    assert.equal(openRes.statusCode, 200);
    assert.equal(openRes.json().project.name, 'Workspace A');
    assert.ok(openRes.json().project.collections.length >= 1);

    // 2. Collections & Environments scoped per workspace in SqliteRepository
    const colRes = await app.inject({
      method: 'POST',
      url: '/api/collections',
      payload: {
        folderPath: workspaceA,
        collection: {
          id: 'col-1',
          name: 'Users API',
          variables: [],
          folders: [],
          requests: [],
        },
      },
    });
    assert.equal(colRes.statusCode, 200);
    assert.equal((await collectionRepository.findByFolder(workspaceA)).length, 2);
    assert.equal((await collectionRepository.findByFolder(workspaceB)).length, 0);

    await environmentRepository.save(workspaceA, {
      id: 'env-1',
      name: 'Staging',
      variables: [],
    });
    assert.equal((await environmentRepository.findByFolder(workspaceA)).length, 1);

    // 3. History, Flows, Cookies, MCP, Monitors, Diagrams, ArchDesigns, GitRepos
    await historyRepository.append(workspaceA, {
      id: 'h-1',
      timestamp: new Date().toISOString(),
      method: 'GET',
      url: 'https://example.com',
      resolvedUrl: 'https://example.com',
      status: 200,
      statusText: 'OK',
      durationMs: 12,
      sizeBytes: 4,
      requestSnapshot: {
        id: 'r-1',
        kind: 'http',
        name: 'Ex',
        method: 'GET',
        url: 'https://example.com',
        params: [],
        pathParams: [],
        headers: [],
        auth: { type: 'none' },
        body: { mode: 'none' },
      },
    });
    assert.equal((await historyRepository.findByFolder(workspaceA)).length, 1);

    await flowRepository.replaceForFolder(workspaceA, [
      { id: 'flow-1', name: 'Auth Flow', nodes: [], edges: [] } as never,
    ]);
    const flowsRes = await app.inject({
      method: 'GET',
      url: `/api/flows?folderPath=${encodeURIComponent(workspaceA)}`,
    });
    assert.equal(flowsRes.statusCode, 200);
    assert.equal(flowsRes.json().flows.length, 1);

    await cookieRepository.replaceForFolder(workspaceA, [
      { domain: 'example.com', name: 'sid', value: 'abc', raw: 'sid=abc' },
    ]);
    const cookiesRes = await app.inject({
      method: 'GET',
      url: `/api/cookies?folderPath=${encodeURIComponent(workspaceA)}`,
    });
    assert.equal(cookiesRes.statusCode, 200);
    assert.equal(cookiesRes.json().cookies[0].name, 'sid');

    await mcpProfileRepository.replaceForFolder(workspaceA, [
      { id: 'mcp-1', name: 'Local', transport: 'http', url: 'http://127.0.0.1:4312/mcp' },
    ]);
    await mcpFolderEnvRepository.saveForFolder(workspaceA, [{ folder: 'Default', vars: [] }]);
    const mcpEnvRes = await app.inject({
      method: 'GET',
      url: `/api/mcp/folder-envs?folderPath=${encodeURIComponent(workspaceA)}`,
    });
    assert.equal(mcpEnvRes.statusCode, 200);
    assert.equal(mcpEnvRes.json().folderEnvs.length, 1);

    await monitorRepository.replaceForFolder(workspaceA, [
      {
        id: 'mon-1',
        name: 'Health Check',
        targetType: 'collection',
        targetId: 'col-1',
        intervalSec: 60,
        enabled: false,
      },
    ]);
    assert.equal((await monitorRepository.findByFolder(workspaceA)).length, 1);

    await diagramRepository.save(workspaceA, {
      id: 'diag-1',
      name: 'Arch',
      type: 'flowchart',
      code: 'flowchart TD\nA-->B',
      updatedAt: new Date().toISOString(),
    });
    assert.equal((await diagramRepository.findByFolder(workspaceA)).length, 1);

    const archSave = await app.inject({
      method: 'POST',
      url: '/api/workbench/arch-designs',
      payload: { folderPath: workspaceA, design: { id: 'arch-1', title: 'Core' } },
    });
    assert.equal(archSave.statusCode, 200);
    assert.equal((await archDesignRepository.findByFolder(workspaceA)).length, 1);

    await gitRepoRepository.remember(workspaceA);
    assert.equal((await gitRepoRepository.listAll()).length, 1);

    // 4. Verify SQLite DB file was created in DEVFORGE_DATA_DIR
    const stat = await fs.stat(path.join(dataDir, 'devforge.db'));
    assert.ok(stat.size > 0);
    assert.ok(await projectService.getGlobalConfig());
  } finally {
    await app.close();
    closeAllRepositories();
    invalidateGlobalConfigCache();
    if (prevDataDir === undefined) {
      delete process.env.DEVFORGE_DATA_DIR;
    } else {
      process.env.DEVFORGE_DATA_DIR = prevDataDir;
    }
    await fs.rm(tmpRoot, { recursive: true, force: true });
  }
});
