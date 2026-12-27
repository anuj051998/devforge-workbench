import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import Fastify from 'fastify';
import { registerControllers } from '../../src/server/controllers/index.js';
import { closeAllRepositories } from '../../src/server/repository/index.js';
import { driveSyncService } from '../../src/server/services/DriveSyncService.js';
import { invalidateGlobalConfigCache } from '../../src/server/services/ProjectService.js';

test('DriveSyncController & DriveSyncService support OAuth config, auth URL, sync, and restore', async () => {
  const prevDataDir = process.env.DEVFORGE_DATA_DIR;
  const prevFetch = globalThis.fetch;
  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'dfw-drive-test-'));
  const dataDir = path.join(tmpRoot, 'data');
  const workspace = path.join(tmpRoot, 'ws');
  await fs.mkdir(dataDir, { recursive: true });
  await fs.mkdir(workspace, { recursive: true });

  process.env.DEVFORGE_DATA_DIR = dataDir;
  invalidateGlobalConfigCache();

  const app = Fastify();
  registerControllers(app);

  try {
    // 1. Status & Config
    const statusRes = await app.inject({ method: 'GET', url: '/api/drive/status' });
    assert.equal(statusRes.statusCode, 200);
    assert.equal(statusRes.json().connected, false);

    const cfgRes = await app.inject({
      method: 'POST',
      url: '/api/drive/config',
      payload: { clientId: 'test-client.apps.googleusercontent.com', clientSecret: 'test-secret' },
    });
    assert.equal(cfgRes.statusCode, 200);
    assert.equal(cfgRes.json().clientId, 'test-client.apps.googleusercontent.com');

    // 2. Auth URL
    const authRes = await app.inject({
      method: 'GET',
      url: '/api/drive/auth-url?origin=http://127.0.0.1:4310',
    });
    assert.equal(authRes.statusCode, 200);
    const { url, state } = authRes.json() as { url: string; state: string };
    assert.ok(url.startsWith('https://accounts.google.com/o/oauth2/v2/auth'));
    assert.ok(url.includes('drive.appdata'));
    assert.ok(state);

    // 3. Mock OAuth callback + Drive upload/download
    let uploadedPayload = '';
    globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
      const u = String(input);
      if (u.includes('oauth2.googleapis.com/token')) {
        return new Response(
          JSON.stringify({ access_token: 'mock-access', refresh_token: 'mock-refresh', expires_in: 3600 }),
          { status: 200 }
        );
      }
      if (u.includes('googleapis.com/oauth2/v2/userinfo')) {
        return new Response(JSON.stringify({ email: 'dev@example.com', name: 'Dev User' }), { status: 200 });
      }
      if (u.includes('upload/drive/v3/files')) {
        uploadedPayload = String(init?.body ?? '');
        return new Response(JSON.stringify({ id: 'drive-file-123' }), { status: 200 });
      }
      if (u.includes('drive/v3/files/drive-file-123?alt=media')) {
        return new Response(
          JSON.stringify({
            version: 1,
            exportedAt: new Date().toISOString(),
            folderPath: workspace,
            data: {
              collections: [],
              environments: [],
              flows: [],
              monitors: [],
              diagrams: [],
              archDesigns: [],
              smartNotes: [{ title: 'Synced Note', content: '# Hi', tags: ['sync'], pinned: true }],
              checklists: [],
              tableSchemas: [],
            },
          }),
          { status: 200 }
        );
      }
      throw new Error(`Unexpected fetch: ${u}`);
    }) as typeof fetch;

    const cbRes = await app.inject({
      method: 'GET',
      url: `/api/drive/callback?code=mock-code&state=${encodeURIComponent(state)}`,
    });
    assert.equal(cbRes.statusCode, 200);
    assert.ok(cbRes.body.includes('dev@example.com'));

    const syncStatus = await driveSyncService.syncUp(workspace);
    assert.equal(syncStatus.connected, true);
    assert.equal(syncStatus.lastBackupFileId, 'drive-file-123');
    assert.ok(uploadedPayload.includes('devforge-workbench-backup.json'));

    // Background sync skips when nothing changed, and uploads if forced/changed
    driveSyncService.setActiveFolderPath(workspace);
    const skipped = await driveSyncService.runBackgroundSyncTick();
    assert.equal(skipped, false);

    const restored = await driveSyncService.restoreFromDrive(workspace);
    assert.equal(restored.restoredCounts.smartNotes, 1);

    const discRes = await app.inject({ method: 'POST', url: '/api/drive/disconnect' });
    assert.equal(discRes.statusCode, 200);
    assert.equal(discRes.json().connected, false);
  } finally {
    driveSyncService.stopBackgroundSync();
    globalThis.fetch = prevFetch;
    await app.close();
    closeAllRepositories();
    invalidateGlobalConfigCache();
    if (prevDataDir === undefined) delete process.env.DEVFORGE_DATA_DIR;
    else process.env.DEVFORGE_DATA_DIR = prevDataDir;
    await fs.rm(tmpRoot, { recursive: true, force: true });
  }
});
