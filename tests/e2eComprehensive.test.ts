import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

async function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address() as { port: number };
      srv.close((err) => (err ? reject(err) : resolve(addr.port)));
    });
  });
}

async function waitForHealth(baseUrl: string, timeoutMs = 15_000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Server did not become healthy within ${timeoutMs}ms`);
}

async function apiJson<T>(url: string, init?: RequestInit): Promise<{ status: number; data: T }> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });
  const data = (await res.json()) as T;
  return { status: res.status, data };
}

test('E2E Aggressive Suite: full DevForge server API, Swagger/OpenAPI, Inheritance, Mocks, Folder Compare, Workbench & Security', async () => {
  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'devforge-e2e-'));
  const dataDir = path.join(tmpRoot, 'data');
  const workspaceDir = path.join(tmpRoot, 'workspace');
  const leftDir = path.join(tmpRoot, 'cmp-left');
  const rightDir = path.join(tmpRoot, 'cmp-right');
  await fs.mkdir(workspaceDir, { recursive: true });
  await fs.mkdir(path.join(leftDir, 'src'), { recursive: true });
  await fs.mkdir(path.join(rightDir, 'src'), { recursive: true });

  // Echo + Swagger target HTTP server
  const swaggerSpec = {
    swagger: '2.0',
    info: { title: 'E2E Petstore', version: '1.0.0' },
    host: '', // filled after listen
    basePath: '/v2',
    schemes: ['http'],
    paths: {
      '/pet/{petId}/uploadImage': {
        post: {
          tags: ['pet'],
          summary: 'uploads an image',
          consumes: ['multipart/form-data'],
          parameters: [
            { name: 'petId', in: 'path', required: true, type: 'integer' },
            { name: 'additionalMetadata', in: 'formData', required: false, type: 'string' },
            { name: 'file', in: 'formData', required: false, type: 'file' },
          ],
          responses: { '200': { description: 'ok' } },
        },
      },
      '/users': {
        get: {
          tags: ['users'],
          summary: 'list users',
          responses: {
            '200': {
              description: 'ok',
              schema: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string', format: 'uuid' },
                    email: { type: 'string', format: 'email' },
                    fullName: { type: 'string' },
                  },
                },
              },
            },
          },
        },
      },
      '/users/{id}': {
        get: {
          tags: ['users'],
          summary: 'get user',
          parameters: [{ name: 'id', in: 'path', required: true, type: 'string' }],
          responses: { '200': { description: 'ok' } },
        },
      },
    },
  };

  const targetServer = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const bodyText = Buffer.concat(chunks).toString('utf8');

    if (req.url === '/swagger/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<script>SwaggerUIBundle({ url: "/v2/swagger.json" });</script>');
      return;
    }
    if (req.url === '/v2/swagger.json') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(swaggerSpec));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        method: req.method,
        url: req.url,
        headers: req.headers,
        body: bodyText,
      })
    );
  });

  await new Promise<void>((resolve) => targetServer.listen(0, '127.0.0.1', () => resolve()));
  const targetPort = (targetServer.address() as { port: number }).port;
  swaggerSpec.host = `127.0.0.1:${targetPort}`;
  const targetOrigin = `http://127.0.0.1:${targetPort}`;

  const serverPort = await getFreePort();
  const mockPort = await getFreePort();
  const baseUrl = `http://127.0.0.1:${serverPort}`;

  const serverProc = spawn('node', ['--import', 'tsx', 'src/server/index.ts'], {
    env: {
      ...process.env,
      PORT: String(serverPort),
      DEVFORGE_DATA_DIR: dataDir,
    },
    stdio: 'pipe',
  });

  try {
    await waitForHealth(baseUrl);

    // 1. Health & Bootstrap
    const health = await apiJson<{ ok: boolean }>(`${baseUrl}/api/health`);
    assert.equal(health.status, 200);
    assert.equal(health.data.ok, true);

    const openRes = await apiJson<{ project: { id: string; folderPath: string; settings: Record<string, unknown> } }>(
      `${baseUrl}/api/projects/open`,
      {
        method: 'POST',
        body: JSON.stringify({ folderPath: workspaceDir, name: 'E2E Project' }),
      }
    );
    assert.equal(openRes.status, 200);

    // 2. OpenAPI Swagger UI HTML auto-discovery + formData import
    const badImport = await apiJson<{ error: string }>(`${baseUrl}/api/import/openapi`, {
      method: 'POST',
      body: JSON.stringify({ folderPath: workspaceDir, content: 'not valid openapi yaml: [' }),
    });
    assert.equal(badImport.status, 400);

    const imported = await apiJson<{
      collection: {
        id: string;
        name: string;
        folders: Array<{
          id: string;
          name: string;
          requests: Array<{
            id: string;
            name: string;
            url: string;
            body: { mode: string; formData?: Array<{ key: string; fieldType?: string }> };
          }>;
        }>;
      };
    }>(`${baseUrl}/api/import/openapi`, {
      method: 'POST',
      body: JSON.stringify({
        folderPath: workspaceDir,
        content: `${targetOrigin}/swagger/index.html`, // test URL pasted into content field!
      }),
    });
    assert.equal(imported.status, 200);
    assert.equal(imported.data.collection.name, 'E2E Petstore');
    const uploadReq = imported.data.collection.folders
      .flatMap((f) => f.requests)
      .find((r) => r.url.includes('uploadImage'));
    assert.ok(uploadReq, 'Expected uploadImage request to be imported');
    assert.equal(uploadReq.body.mode, 'formdata');
    assert.equal(uploadReq.body.formData?.find((f) => f.key === 'file')?.fieldType, 'file');

    // 3. Project + Collection + Folder Header & Auth Inheritance + Faker Dynamic Vars
    await apiJson(`${baseUrl}/api/projects/meta`, {
      method: 'PUT',
      body: JSON.stringify({
        folderPath: workspaceDir,
        meta: {
          id: openRes.data.project.id,
          name: 'E2E Project',
          settings: openRes.data.project.settings,
          variables: [{ id: 'v1', key: 'target', value: targetOrigin, enabled: true }],
          headers: [{ id: 'ph1', key: 'X-Project-Header', value: 'proj-val', enabled: true }],
        },
      }),
    });

    const folderColId = 'col-inh-1';
    await apiJson(`${baseUrl}/api/collections`, {
      method: 'POST',
      body: JSON.stringify({
        folderPath: workspaceDir,
        collection: {
          id: folderColId,
          name: 'Inheritance Col',
          variables: [],
          headers: [{ id: 'ch1', key: 'X-Col-Header', value: 'col-val', enabled: true }],
          folders: [
            {
              id: 'fld-1',
              name: 'Auth Folder',
              headers: [{ id: 'fh1', key: 'X-Folder-Header', value: 'fld-val', enabled: true }],
              auth: { type: 'bearer', bearerToken: 'folder-secret-token' },
              folders: [],
              requests: [
                {
                  id: 'req-inh-1',
                  kind: 'http',
                  name: 'Test Inherit',
                  method: 'POST',
                  url: '{{target}}/echo',
                  params: [],
                  pathParams: [],
                  headers: [
                    { id: 'rh1', key: 'X-Faker-Email', value: '{{$randomEmail}}', enabled: true },
                  ],
                  auth: { type: 'inherit' },
                  body: { mode: 'json', raw: '{"guid":"{{$guid}}","name":"{{$randomFullName}}"}' },
                  postResponseScript:
                    'pm.test("echo ok", () => pm.expect(pm.response.code).to.equal(200)); pm.environment.set("capturedGuid", pm.response.json().body.length.toString());',
                },
              ],
            },
          ],
          requests: [],
        },
      }),
    });

    const execRes = await apiJson<{
      response: {
        status: number;
        body: string;
        testResults: Array<{ name: string; passed: boolean }>;
        envUpdates?: Record<string, string>;
      };
    }>(`${baseUrl}/api/execute`, {
      method: 'POST',
      body: JSON.stringify({
        projectFolderPath: workspaceDir,
        collectionId: folderColId,
        request: {
          id: 'req-inh-1',
          kind: 'http',
          name: 'Test Inherit',
          method: 'POST',
          url: '{{target}}/echo',
          params: [],
          pathParams: [],
          headers: [{ id: 'rh1', key: 'X-Faker-Email', value: '{{$randomEmail}}', enabled: true }],
          auth: { type: 'inherit' },
          body: { mode: 'json', raw: '{"guid":"{{$guid}}","name":"{{$randomFullName}}"}' },
          postResponseScript:
            'pm.test("echo ok", () => pm.expect(pm.response.code).to.equal(200)); pm.environment.set("capturedLen", String(pm.response.json().body.length));',
        },
      }),
    });
    assert.equal(execRes.status, 200);
    assert.equal(execRes.data.response.status, 200);
    const echoed = JSON.parse(execRes.data.response.body) as {
      headers: Record<string, string>;
      body: string;
    };
    assert.equal(echoed.headers['x-project-header'], 'proj-val');
    assert.equal(echoed.headers['x-col-header'], 'col-val');
    assert.equal(echoed.headers['x-folder-header'], 'fld-val');
    assert.equal(echoed.headers['authorization'], 'Bearer folder-secret-token');
    assert.match(echoed.headers['x-faker-email'] ?? '', /@/);
    assert.ok(!echoed.body.includes('{{$guid}}'));
    assert.equal(execRes.data.response.testResults[0]?.passed, true);
    assert.ok(Number(execRes.data.response.envUpdates?.capturedLen) > 10);

    // 4. OpenAPI -> Faker Mock Server & Stateful CRUD
    const genMocks = await apiJson<{
      mockRoutes: Array<{ id: string; method: string; path: string; responseBody: string }>;
      statefulResources: Array<{ id: string; basePath: string; seedJson: string }>;
    }>(`${baseUrl}/api/mock/from-openapi`, {
      method: 'POST',
      body: JSON.stringify({ url: `${targetOrigin}/v2/swagger.json` }),
    });
    assert.equal(genMocks.status, 200);
    assert.equal(genMocks.data.mockRoutes.length, 3);
    assert.equal(genMocks.data.statefulResources.length, 1);
    const seededUsers = JSON.parse(genMocks.data.statefulResources[0]!.seedJson) as Array<{
      id: string;
      email: string;
    }>;
    assert.equal(seededUsers.length, 3);
    assert.match(seededUsers[0]!.email, /@/);

    await apiJson(`${baseUrl}/api/collections`, {
      method: 'POST',
      body: JSON.stringify({
        folderPath: workspaceDir,
        collection: {
          id: 'col-mock-1',
          name: 'Mock Col',
          variables: [],
          folders: [],
          requests: [],
          mockRoutes: genMocks.data.mockRoutes,
          statefulResources: genMocks.data.statefulResources,
        },
      }),
    });
    const startMock = await apiJson<{ running: boolean; port: number }>(
      `${baseUrl}/api/mock/start`,
      {
        method: 'POST',
        body: JSON.stringify({
          folderPath: workspaceDir,
          collectionId: 'col-mock-1',
          port: mockPort,
        }),
      }
    );
    assert.equal(startMock.data.running, true);

    const mockCrudPost = await apiJson<{ id: string; email: string }>(
      `http://127.0.0.1:${mockPort}/users`,
      {
        method: 'POST',
        body: JSON.stringify({ email: 'e2e@devforge.dev', fullName: 'E2E User' }),
      }
    );
    assert.equal(mockCrudPost.status, 201);
    assert.equal(mockCrudPost.data.email, 'e2e@devforge.dev');

    const mockStop = await apiJson<{ running: boolean }>(`${baseUrl}/api/mock/stop`, {
      method: 'POST',
      body: '{}',
    });
    assert.equal(mockStop.data.running, false);

    // 5. Folder Compare API + Security Traversal Rejection
    await fs.writeFile(path.join(leftDir, 'src', 'a.ts'), 'const x = 1;\n', 'utf8');
    await fs.writeFile(path.join(rightDir, 'src', 'a.ts'), 'const x = 2;\n', 'utf8');
    await fs.writeFile(path.join(leftDir, 'only-l.txt'), 'left', 'utf8');

    const scanRes = await apiJson<{
      stats: { totalFiles: number; modified: number; leftOnly: number };
    }>(`${baseUrl}/api/workbench/folder-compare/scan`, {
      method: 'POST',
      body: JSON.stringify({ leftPath: leftDir, rightPath: rightDir, mode: 'content' }),
    });
    assert.equal(scanRes.status, 200);
    assert.equal(scanRes.data.stats.totalFiles, 2);
    assert.equal(scanRes.data.stats.modified, 1);
    assert.equal(scanRes.data.stats.leftOnly, 1);

    const traversalRes = await apiJson<{ error: string }>(
      `${baseUrl}/api/workbench/folder-compare/file`,
      {
        method: 'POST',
        body: JSON.stringify({
          leftPath: leftDir,
          rightPath: rightDir,
          relativePath: '../../outside.txt',
        }),
      }
    );
    assert.equal(traversalRes.status, 400);
    assert.match(traversalRes.data.error, /escapes root directory/i);

    const patchRes = await apiJson<{ patch: string }>(
      `${baseUrl}/api/workbench/folder-compare/patch`,
      {
        method: 'POST',
        body: JSON.stringify({
          leftPath: leftDir,
          rightPath: rightDir,
          relativePaths: ['src/a.ts'],
        }),
      }
    );
    assert.equal(patchRes.status, 200);
    assert.match(patchRes.data.patch, /-const x = 1;/);
    assert.match(patchRes.data.patch, /\+const x = 2;/);

    // 6. Workbench: JSON Query + Contract Guard + Portable Bundle Import + HAR Export
    const jqRes = await apiJson<{ rowCount: number }>(
      `${baseUrl}/api/workbench/json-query`,
      {
        method: 'POST',
        body: JSON.stringify({
          jsonText: JSON.stringify([
            { id: 1, env: 'prod', latency: 120 },
            { id: 2, env: 'uat', latency: 45 },
          ]),
          mode: 'sql',
          queryExpr: "SELECT * FROM data WHERE env = 'prod'",
        }),
      }
    );
    assert.equal(jqRes.status, 200);
    assert.equal(jqRes.data.rowCount, 1);

    const harRes = await apiJson<{ log: { version: string; entries: unknown[] } }>(
      `${baseUrl}/api/workbench/browser-recorder/export-har`
    );
    assert.equal(harRes.status, 200);
    assert.equal(harRes.data.log.version, '1.2');

    const bundleImport = await apiJson<{ project: { collections: Array<{ id: string }> } }>(
      `${baseUrl}/api/projects/import-bundle`,
      {
        method: 'POST',
        body: JSON.stringify({
          folderPath: workspaceDir,
          bundle: {
            projectName: 'E2E Project',
            collections: [
              {
                id: 'bundle-col-1',
                name: 'Bundled Col',
                variables: [],
                folders: [],
                requests: [],
              },
            ],
          },
        }),
      }
    );
    assert.equal(bundleImport.status, 200);
    assert.ok(bundleImport.data.project.collections.some((c) => c.id === 'bundle-col-1'));
  } finally {
    serverProc.kill();
    await new Promise<void>((resolve) => targetServer.close(() => resolve()));
    await fs.rm(tmpRoot, { recursive: true, force: true }).catch(() => {});
  }
});
