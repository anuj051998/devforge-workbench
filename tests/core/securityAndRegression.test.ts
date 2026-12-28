import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import Fastify from 'fastify';
import { runCollection } from '../../src/server/collectionRunner.js';
import { registerControllers } from '../../src/server/controllers/index.js';
import { parsePostmanCollection } from '../../src/server/importers.js';
import { registerLocalOriginGuard } from '../../src/server/localGuard.js';
import { closeAllRepositories } from '../../src/server/repository/index.js';
import { cookieService } from '../../src/server/services/CookieService.js';
import { authService } from '../../src/server/services/AuthService.js';
import {
  getFileDiff,
  readConflictFile,
  resolveConflictFile,
} from '../../src/server/services/gitHelperService.js';
import { importExportService } from '../../src/server/services/ImportExportService.js';
import { invalidateGlobalConfigCache } from '../../src/server/services/ProjectService.js';
import { queryJsonData } from '../../src/server/services/workbenchService.js';
import type { Collection } from '../../src/shared/types.js';

test('LocalOriginGuard blocks non-local Host headers and cross-site mutating Origins', async () => {
  const app = Fastify();
  registerLocalOriginGuard(app);
  registerControllers(app);

  try {
    const okHealth = await app.inject({
      method: 'GET',
      url: '/api/health',
      headers: { host: '127.0.0.1:4310' },
    });
    assert.equal(okHealth.statusCode, 200);

    const evilHost = await app.inject({
      method: 'GET',
      url: '/api/health',
      headers: { host: 'evil.example' },
    });
    assert.equal(evilHost.statusCode, 403);

    const evilOriginPost = await app.inject({
      method: 'POST',
      url: '/api/drive/disconnect',
      headers: { host: '127.0.0.1:4310', origin: 'https://evil.example' },
    });
    assert.equal(evilOriginPost.statusCode, 403);
  } finally {
    await app.close();
  }
});

test('CookieService enforces Secure, Path, host-only Domain, and Max-Age=0', async () => {
  const prevDataDir = process.env.DEVFORGE_DATA_DIR;
  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'dfw-cookie-sec-'));
  process.env.DEVFORGE_DATA_DIR = path.join(tmpRoot, 'data');
  await fs.mkdir(process.env.DEVFORGE_DATA_DIR, { recursive: true });
  invalidateGlobalConfigCache();

  try {
    // Expired Max-Age=0 should not be stored/sent
    await cookieService.upsertResponseCookies(tmpRoot, 'https://example.com/admin', [
      { name: 'sid', value: 'secret', raw: 'sid=secret; Secure; Path=/admin; Max-Age=0' },
    ]);
    assert.equal(
      await cookieService.buildCookieHeaderForUrl(tmpRoot, 'http://sub.example.com/other'),
      undefined
    );
    assert.equal(
      await cookieService.buildCookieHeaderForUrl(tmpRoot, 'https://example.com/admin'),
      undefined
    );

    // Valid host-only Secure Path=/admin cookie
    await cookieService.upsertResponseCookies(tmpRoot, 'https://example.com/admin', [
      { name: 'auth', value: 'tok1', raw: 'auth=tok1; Secure; Path=/admin' },
    ]);
    assert.equal(
      await cookieService.buildCookieHeaderForUrl(tmpRoot, 'http://example.com/admin'),
      undefined
    );
    assert.equal(
      await cookieService.buildCookieHeaderForUrl(tmpRoot, 'https://sub.example.com/admin'),
      undefined
    );
    assert.equal(
      await cookieService.buildCookieHeaderForUrl(tmpRoot, 'https://example.com/other'),
      undefined
    );
    assert.equal(
      await cookieService.buildCookieHeaderForUrl(tmpRoot, 'https://example.com/admin/users'),
      'auth=tok1'
    );
  } finally {
    closeAllRepositories();
    invalidateGlobalConfigCache();
    if (prevDataDir === undefined) delete process.env.DEVFORGE_DATA_DIR;
    else process.env.DEVFORGE_DATA_DIR = prevDataDir;
    await fs.rm(tmpRoot, { recursive: true, force: true });
  }
});

test('runCollection applies collection/folder headers, collection scripts, and --bail', async () => {
  const seenHeaders: Array<Record<string, string | string[] | undefined>> = [];
  const srv = http.createServer((req, res) => {
    seenHeaders.push(req.headers);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
  });
  await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', resolve));
  const addr = srv.address() as { port: number };

  try {
    const col: Collection = {
      id: 'c1',
      name: 'Inherited Col',
      variables: [],
      headers: [{ id: 'ch1', key: 'x-collection', value: 'yes', enabled: true }],
      preRequestScript: `pm.environment.set('fromColScript', 'hello');`,
      folders: [
        {
          id: 'f1',
          name: 'Auth Folder',
          headers: [{ id: 'fh1', key: 'x-folder', value: 'yes', enabled: true }],
          folders: [],
          requests: [
            {
              id: 'r1',
              kind: 'http',
              name: 'Req 1',
              method: 'GET',
              url: `http://127.0.0.1:${addr.port}/first`,
              params: [],
              pathParams: [],
              headers: [{ id: 'rh1', key: 'x-col-var', value: '{{fromColScript}}', enabled: true }],
              auth: { type: 'none' },
              body: { mode: 'none' },
              postResponseScript: `pm.test('fail to trigger bail', () => pm.expect(1).to.equal(2));`,
            },
            {
              id: 'r2',
              kind: 'http',
              name: 'Req 2',
              method: 'GET',
              url: `http://127.0.0.1:${addr.port}/second`,
              params: [],
              pathParams: [],
              headers: [],
              auth: { type: 'none' },
              body: { mode: 'none' },
            },
          ],
        },
      ],
      requests: [],
    };

    const runRes = await runCollection({
      collection: col,
      vars: {},
      settings: { timeoutMs: 5000, verifySsl: false, followRedirects: true },
      bail: true,
    });

    assert.equal(runRes.items.length, 1, 'Expected bail=true to stop after first failed request');
    assert.equal(seenHeaders[0]['x-collection'], 'yes');
    assert.equal(seenHeaders[0]['x-folder'], 'yes');
    assert.equal(seenHeaders[0]['x-col-var'], 'hello');
  } finally {
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }
});

test('parsePostmanCollection imports collection/request scripts and GraphQL bodies', () => {
  const col = parsePostmanCollection({
    info: { name: 'PM GraphQL & Scripts' },
    event: [
      { listen: 'prerequest', script: { exec: ['console.log("col-pre");'] } },
      { listen: 'test', script: { exec: ['pm.test("col-post", () => {});'] } },
    ],
    item: [
      {
        name: 'GQL Query',
        event: [
          { listen: 'prerequest', script: { exec: ['console.log("req-pre");'] } },
          { listen: 'test', script: { exec: ['pm.test("req-post", () => {});'] } },
        ],
        request: {
          method: 'POST',
          url: 'https://api.example.com/graphql',
          body: {
            mode: 'graphql',
            graphql: { query: 'query { viewer { id } }', variables: '{"id":1}' },
          },
        },
      },
    ],
  });

  assert.ok(col.preRequestScript?.includes('col-pre'));
  assert.ok(col.postResponseScript?.includes('col-post'));
  assert.ok(col.requests[0].preRequestScript?.includes('req-pre'));
  assert.ok(col.requests[0].postResponseScript?.includes('req-post'));
  assert.equal(col.requests[0].body.mode, 'graphql');
  assert.equal(col.requests[0].body.graphqlQuery, 'query { viewer { id } }');
  assert.equal(col.requests[0].body.graphqlVariables, '{"id":1}');
});

test('runCollection inherits collection Bearer auth when folder auth is set to inherit', async () => {
  let seenAuth: string | undefined;
  const srv = http.createServer((req, res) => {
    seenAuth = req.headers.authorization;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
  });
  await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', resolve));
  const addr = srv.address() as { port: number };

  try {
    const col: Collection = {
      id: 'c-auth',
      name: 'Auth Col',
      variables: [],
      auth: { type: 'bearer', bearerToken: 'col-bearer-token' },
      folders: [
        {
          id: 'f-inherit',
          name: 'Inherit Folder',
          auth: { type: 'inherit' },
          folders: [],
          requests: [
            {
              id: 'r-inherit',
              kind: 'http',
              name: 'Req Inherit',
              method: 'GET',
              url: `http://127.0.0.1:${addr.port}/auth`,
              params: [],
              pathParams: [],
              headers: [],
              auth: { type: 'inherit' },
              body: { mode: 'none' },
            },
          ],
        },
      ],
      requests: [],
    };

    await runCollection({
      collection: col,
      vars: {},
      settings: { timeoutMs: 5000, verifySsl: false, followRedirects: true },
    });
    assert.equal(seenAuth, 'Bearer col-bearer-token');
  } finally {
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }
});

test('ImportExportService rejects filePath outside active workspace and queryJsonData blocks ATTACH DATABASE', async () => {
  const tmpWs = await fs.mkdtemp(path.join(os.tmpdir(), 'dfw-imp-sec-'));
  const outsideFile = path.join(os.tmpdir(), `outside-${Date.now()}.har`);
  await fs.writeFile(outsideFile, '{"log":{"entries":[]}}', 'utf8');

  try {
    await assert.rejects(
      () => importExportService.importHar(tmpWs, undefined, 'x', outsideFile),
      /must reside within the active workspace/
    );
  } finally {
    await fs.rm(outsideFile, { force: true });
    await fs.rm(tmpWs, { recursive: true, force: true });
  }

  const dbOut = path.join(os.tmpdir(), `attach-test-${Date.now()}.sqlite`);
  const sqlRes = queryJsonData('[{"a":1}]', 'sql', `ATTACH DATABASE '${dbOut}' AS x`);
  assert.ok(sqlRes.error?.includes('Only single read-only SELECT'));
  await assert.rejects(() => fs.access(dbOut));
});

test('gitHelperService rejects path traversal outside repo root', () => {
  const repoPath = process.cwd();
  assert.throws(() => readConflictFile(repoPath, '../../outside.txt'), /escapes repository root/);
  assert.throws(
    () => resolveConflictFile(repoPath, '../../outside.txt', 'custom', 'x'),
    /escapes repository root/
  );
  assert.throws(() => getFileDiff(repoPath, '../../outside.txt', false, true), /escapes repository root/);
});

test('OAuth callback endpoints escape HTML and script payloads', async () => {
  const app = Fastify();
  registerLocalOriginGuard(app);
  registerControllers(app);
  try {
    const payload = '</script><img src=x onerror=alert(1)>';
    const driveRes = await app.inject({
      method: 'GET',
      url: `/api/drive/callback?error=${encodeURIComponent(payload)}`,
      headers: { host: '127.0.0.1:4310' },
    });
    assert.equal(driveRes.statusCode, 200);
    assert.ok(!driveRes.body.includes('<img src=x'));
    assert.ok(driveRes.body.includes('&lt;/script&gt;&lt;img'));
    assert.ok(!driveRes.body.includes('</script><img'));
  } finally {
    await app.close();
    closeAllRepositories();
  }

  process.env.DEV_FORGE_NO_OPEN = '1';
  const started = await authService.startPkce(
    {
      authUrl: 'https://example.com/auth',
      tokenUrl: 'https://example.com/token',
      clientId: 'cid',
    },
    '127.0.0.1:4310'
  );
  const pkceHtml = await authService.handlePkceCallback({
    state: started.state,
    error: '<script>alert(1)</script>',
  });
  assert.ok(!pkceHtml.includes('<script>alert(1)</script>'));
  assert.ok(pkceHtml.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
});
