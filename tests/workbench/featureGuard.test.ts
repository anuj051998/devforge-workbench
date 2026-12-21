import assert from 'node:assert/strict';
import test from 'node:test';
import Fastify from 'fastify';
import { workbenchController } from '../../src/server/controllers/workbenchController.js';
import { getGlobalConfig, saveGlobalConfig } from '../../src/server/storage.js';

test('workbench routes enforce FeatureToggles and return 403 when disabled', async () => {
  const original = await getGlobalConfig();
  const app = Fastify();
  await app.register(workbenchController, { prefix: '/api/workbench' });

  try {
    await saveGlobalConfig({
      ...original,
      settings: {
        theme: original.settings?.theme ?? 'dark',
        accent: original.settings?.accent ?? 'indigo',
        splitLayout: original.settings?.splitLayout ?? 'vertical',
        ...original.settings,
        features: {
          http: true,
          flows: true,
          mcp: true,
          ws: true,
          grpc: true,
          runner: true,
          monitors: true,
          mock: true,
          loadTest: true,
          environments: true,
          workbench: true,
          gitHelper: false,
          browserRecorder: false,
          folderCompare: false,
        },
      },
    });

    const disabledGit = await app.inject({ method: 'GET', url: '/api/workbench/git-helper/repos' });
    assert.equal(disabledGit.statusCode, 403);

    const disabledRec = await app.inject({ method: 'GET', url: '/api/workbench/browser-recorder/status' });
    assert.equal(disabledRec.statusCode, 403);

    await saveGlobalConfig({
      ...original,
      settings: {
        theme: original.settings?.theme ?? 'dark',
        accent: original.settings?.accent ?? 'indigo',
        splitLayout: original.settings?.splitLayout ?? 'vertical',
        ...original.settings,
        features: {
          http: true,
          flows: true,
          mcp: true,
          ws: true,
          grpc: true,
          runner: true,
          monitors: true,
          mock: true,
          loadTest: true,
          environments: true,
          workbench: true,
          gitHelper: true,
          browserRecorder: true,
          folderCompare: true,
        },
      },
    });

    const enabledGit = await app.inject({ method: 'GET', url: '/api/workbench/git-helper/repos' });
    assert.equal(enabledGit.statusCode, 200);
  } finally {
    await saveGlobalConfig(original);
    await app.close();
  }
});
