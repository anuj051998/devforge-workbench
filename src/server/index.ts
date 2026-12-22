import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { exec } from 'node:child_process';
import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fastifyStatic from '@fastify/static';
import Fastify from 'fastify';
import { fetch as undiciFetch, request as undiciRequest } from 'undici';
import type {
  ApiFlow,
  Collection,
  CollectionFolder,
  CollectionImportSource,
  CollectionRunPayload,
  Environment,
  ExecuteRequestPayload,
  GlobalConfig,
  KeyValuePair,
  LoadTestPayload,
  McpServerProfile,
  MonitorConfig,
  ProjectMeta,
  RunnerStreamEvent,
  StoredCookie,
  WorkspaceExportBundle,
} from '../shared/types.js';
import { workbenchController } from './controllers/workbenchController.js';
import { runCollection } from './collectionRunner.js';
import { clearConsoleLogs, getConsoleLogs, pushConsoleLog } from './consoleLog.js';
import {
  getDummyMcpStatus,
  startDummyMcpServer,
  stopDummyMcpServer,
} from './dummyMcpServer.js';
import { getCookies, saveCookies } from './cookieJar.js';
import { serviceBusEmulator } from './serviceBusEmulator.js';
import { pickNativeFolder } from './folderPicker.js';
import { executeHttpRequest } from './httpRunner.js';
import {
  fetchOpenApiSpecFromUrl,
  mergeImportedCollection,
  parseCollectionByFormat,
  parseCurlCommand,
  parseHarArchive,
  parseOpenApiSpec,
  parsePostmanCollection,
  parsePostmanEnvironment,
} from './importers.js';
import {
  callMcpTool,
  connectMcpServer,
  disconnectMcpServer,
  getMcpLogs,
  getMcpPrompt,
  loadTestMcpTool,
  readMcpResource,
} from './mcpManager.js';
import type { ChaosRule } from './proxyCapture.js';
import {
  closeRealtimeBus,
  emitRealtime,
  getLatestRealtimeSeq,
  getRealtimeClientCount,
  initRealtimeBus,
  isRealtimeBusActive,
  pollRealtimeEvents,
} from './realtimeBus.js';
import { runScriptAsync } from './scriptRunner.js';
import { validateJsonSchema } from './schemaValidator.js';
import {
  appendHistory,
  clearHistory,
  deleteCollection,
  deleteEnvironment,
  ensureProjectFolder,
  forgetFolder,
  getActiveOrDefaultProject,
  getFlows,
  getGlobalConfig,
  getHistory,
  getMcpProfiles,
  rememberFolder,
  saveCollection,
  saveEnvironment,
  saveFlows,
  saveGlobalConfig,
  saveMcpProfiles,
  saveProjectMeta,
} from './storage.js';
import { buildVariableMap, DYNAMIC_VARIABLES } from './variables.js';

declare const __DEV_FORGE_EMBEDDED_HTML__: string | undefined;
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

// ============================================================================
// Headless CLI Mode: `node devforge.cjs run <collection.json> [-e <env.json>]`
// ============================================================================
async function maybeRunCli(): Promise<boolean> {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h') || args[0] === 'help') {
    console.log(`
DevForge Workbench — Local-First API, Mock, Flow, MCP & Developer Tools

Usage:
  devforge-workbench [start] [--port 4310] [--no-open]   Start server & open UI
  devforge-workbench init [--dir <path>] [--name <name>] Copy devforge.cjs & setup folder
  devforge-workbench run <collection.json> [-e <env.json>] [-n <iterations>]
                                                         Run a collection headlessly
  devforge-workbench mcp                                 Start MCP server (stdio)
`);
    return true;
  }

  if (args[0] === 'init') {
    const dirIdx = args.indexOf('--dir');
    const nameIdx = args.indexOf('--name');
    const baseDir =
      dirIdx !== -1 && args[dirIdx + 1]
        ? path.resolve(args[dirIdx + 1])
        : process.cwd();
    const projectName =
      nameIdx !== -1 && args[nameIdx + 1]
        ? args[nameIdx + 1]
        : path.basename(baseDir) || 'DevForge Workspace';
    const dataFolder = path.join(baseDir, 'devforge-data', 'default');
    await ensureProjectFolder(dataFolder, projectName);
    await rememberFolder(dataFolder, projectName);

    const targetCjs = path.join(baseDir, 'devforge.cjs');
    const serverEntryPath = path.join(__dirname, 'index.js');
    let wroteLauncher = false;
    if (existsSync(serverEntryPath)) {
      const launcherCode = `#!/usr/bin/env node
const { pathToFileURL } = require('node:url');
process.env.DEVFORGE_PACKAGED = '1';
let entry;
try {
  entry = require.resolve('devforge-workbench/dist/server/index.js');
} catch {
  entry = ${JSON.stringify(serverEntryPath)};
}
import(pathToFileURL(entry).href).catch((err) => {
  console.error(err);
  process.exit(1);
});
`;
      await fs.writeFile(targetCjs, launcherCode, 'utf8');
      wroteLauncher = true;
    }

    console.log(`\nInitialized DevForge Workbench in: ${baseDir}`);
    if (wroteLauncher) {
      console.log(`  - Launcher: ${targetCjs}`);
    }
    console.log(`  - Data:     ${dataFolder}`);
    console.log('\nStart the server:');
    console.log(wroteLauncher ? '  node devforge.cjs start' : '  npx devforge-workbench start');
    console.log('');
    return true;
  }

  if (args[0] === 'mcp') {
    const [{ createDevForgeMcpServer }, { StdioServerTransport }] = await Promise.all([
      import('./devForgeMcpServer.js'),
      import('@modelcontextprotocol/sdk/server/stdio.js'),
    ]);
    const server = createDevForgeMcpServer();
    const transport = new StdioServerTransport();
    await server.connect(transport);
    return true;
  }
  if (args[0] !== 'run') return false;

  const colPath = args[1];
  if (!colPath) {
    console.error('Usage: DevForgeWorkbench run <collection.json> [-e <environment.json>] [-n <iterations>]');
    process.exit(1);
  }
  const envIdx = args.indexOf('-e');
  const envPath = envIdx !== -1 ? args[envIdx + 1] : undefined;
  const iterIdx = args.indexOf('-n');
  const iterations = iterIdx !== -1 ? Number(args[iterIdx + 1]) || 1 : 1;
  const junitIdx = args.indexOf('--junit');
  const junitPath = junitIdx !== -1 ? args[junitIdx + 1] : undefined;
  const htmlIdx = args.indexOf('--html');
  const htmlPath = htmlIdx !== -1 ? args[htmlIdx + 1] : undefined;
  const jsonIdx = args.indexOf('--json');
  const jsonOutPath = jsonIdx !== -1 ? args[jsonIdx + 1] : undefined;
  const bail = args.includes('--bail');

  const colRaw = await fs.readFile(path.resolve(colPath), 'utf8');
  const parsedCol = JSON.parse(colRaw) as Collection;
  const collection: Collection =
    'info' in parsedCol && 'item' in parsedCol
      ? parsePostmanCollection(parsedCol)
      : parsedCol;

  let envVars: KeyValuePair[] = [];
  if (envPath) {
    const envRaw = await fs.readFile(path.resolve(envPath), 'utf8');
    const parsedEnv = JSON.parse(envRaw) as Environment;
    const envObj =
      'values' in parsedEnv && !('variables' in parsedEnv)
        ? parsePostmanEnvironment(parsedEnv)
        : parsedEnv;
    envVars = envObj.variables ?? [];
  }

  const vars = buildVariableMap([], envVars, collection.variables ?? []);
  const result = await runCollection({
    collection,
    vars,
    settings: { timeoutMs: 30000, verifySsl: true, followRedirects: true },
    iterations,
  });

  console.log(`\DevForge-Workbench CLI Runner — ${result.collectionName}`);
  console.log(
    `Requests: ${result.totalRequests} | Tests: ${result.passedTests}/${result.totalTests} passed | Duration: ${result.durationMs}ms\n`
  );
  for (const item of result.items) {
    const badge = item.status >= 200 && item.status < 400 ? 'OK' : 'ERR';
    console.log(`  [${badge} ${item.status}] ${item.method} ${item.name} (${item.durationMs}ms)`);
    for (const t of item.tests) {
      console.log(`     ${t.passed ? 'PASS' : 'FAIL'} ${t.name}${t.error ? ` — ${t.error}` : ''}`);
    }
  }

  if (jsonOutPath) {
    await fs.writeFile(path.resolve(jsonOutPath), JSON.stringify(result, null, 2), 'utf8');
    console.log(`Wrote JSON report: ${jsonOutPath}`);
  }
  if (junitPath) {
    const esc = (s: string) =>
      s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const cases = result.items
      .map((item) => {
        const failedTests = item.tests.filter((t) => !t.passed);
        const failBody =
          failedTests.length > 0
            ? `<failure message="${esc(failedTests.map((t) => `${t.name}: ${t.error ?? 'failed'}`).join('; '))}" />`
            : item.error
              ? `<error message="${esc(item.error)}" />`
              : '';
        return `  <testcase name="${esc(`${item.method} ${item.name} (#${item.iteration})`)}" time="${(item.durationMs / 1000).toFixed(3)}">${failBody}</testcase>`;
      })
      .join('\n');
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<testsuite name="${esc(result.collectionName)}" tests="${result.totalRequests}" failures="${result.failedTests}" time="${(result.durationMs / 1000).toFixed(3)}">\n${cases}\n</testsuite>\n`;
    await fs.writeFile(path.resolve(junitPath), xml, 'utf8');
    console.log(`Wrote JUnit XML report: ${junitPath}`);
  }
  if (htmlPath) {
    const rows = result.items
      .map(
        (i) =>
          `<tr><td>#${i.iteration}</td><td>${i.method}</td><td>${i.name}</td><td>${i.status || 'ERR'}</td><td>${i.durationMs}ms</td><td>${i.tests.filter((t) => t.passed).length}/${i.tests.length}</td></tr>`
      )
      .join('');
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${result.collectionName} Report</title><style>body{font-family:system-ui,sans-serif;background:#09090b;color:#f4f4f5;padding:24px}table{width:100%;border-collapse:collapse;margin-top:16px}th,td{border:1px solid #27272a;padding:8px;text-align:left;font-size:13px}th{background:#18181b}</style></head><body><h1>${result.collectionName}</h1><p>Requests: ${result.totalRequests} | Tests: ${result.passedTests}/${result.totalTests} passed | Duration: ${result.durationMs}ms</p><table><thead><tr><th>Iter</th><th>Method</th><th>Name</th><th>Status</th><th>Duration</th><th>Tests</th></tr></thead><tbody>${rows}</tbody></table></body></html>`;
    await fs.writeFile(path.resolve(htmlPath), html, 'utf8');
    console.log(`Wrote HTML report: ${htmlPath}`);
  }

  const hasErrors = result.failedTests > 0 || (bail && result.items.some((i) => i.status === 0 || i.status >= 400));
  process.exit(hasErrors ? 1 : 0);
}

const __dirname =
  typeof __DEV_FORGE_EMBEDDED_HTML__ === 'string' &&
    __DEV_FORGE_EMBEDDED_HTML__.length > 0
    ? process.cwd()
    : path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 4310);

const app = Fastify({ logger: false, bodyLimit: 25 * 1024 * 1024 });

app.get('/api/health', async () => ({ ok: true, version: '0.1.0' }));

app.get('/api/bootstrap', async () => {
  const project = await getActiveOrDefaultProject();
  const config = await getGlobalConfig();
  const history = await getHistory(project.folderPath);
  return { config, project, history };
});

app.put<{ Body: GlobalConfig }>('/api/config', async (req) => {
  return saveGlobalConfig(req.body);
});

app.post('/api/projects/pick-folder', async () => {
  const folderPath = await pickNativeFolder();
  return { folderPath };
});

app.post<{ Body: { folderPath: string; name?: string } }>(
  '/api/projects/open',
  async (req, reply) => {
    if (!req.body?.folderPath?.trim()) {
      return reply.code(400).send({ error: 'folderPath is required' });
    }
    const project = await ensureProjectFolder(req.body.folderPath, req.body.name);
    const config = await getGlobalConfig();
    const history = await getHistory(project.folderPath);
    return { config, project, history };
  }
);

app.post<{ Body: { folderPath: string } }>('/api/projects/forget', async (req) => {
  const config = await forgetFolder(req.body.folderPath);
  return { config };
});

app.put<{ Body: { folderPath: string; meta: ProjectMeta } }>(
  '/api/projects/meta',
  async (req) => {
    const meta = await saveProjectMeta(req.body.folderPath, req.body.meta);
    const config = await getGlobalConfig();
    return { meta, config };
  }
);

app.post<{
  Body: {
    folderPath: string;
    bundle: {
      projectName?: string;
      settings?: ProjectMeta['settings'];
      variables?: KeyValuePair[];
      headers?: KeyValuePair[];
      collections?: Collection[];
      environments?: Environment[];
      flows?: ApiFlow[];
    };
  };
}>('/api/projects/import-bundle', async (req) => {
  const { folderPath, bundle } = req.body;
  const existing = await ensureProjectFolder(folderPath, bundle.projectName);
  if (bundle.settings || bundle.variables || bundle.headers) {
    await saveProjectMeta(folderPath, {
      id: existing.id,
      name: bundle.projectName || existing.name,
      settings: bundle.settings ?? existing.settings,
      variables: bundle.variables ?? existing.variables,
      activeEnvironmentId: existing.activeEnvironmentId,
      headers: bundle.headers ?? existing.headers,
      auth: existing.auth,
      preRequestScript: existing.preRequestScript,
      postResponseScript: existing.postResponseScript,
    });
  }
  for (const col of bundle.collections ?? []) {
    await saveCollection(folderPath, col);
  }
  for (const env of bundle.environments ?? []) {
    await saveEnvironment(folderPath, env);
  }
  if (bundle.flows?.length) {
    const currentFlows = await getFlows(folderPath);
    const merged = [...currentFlows];
    for (const f of bundle.flows) {
      if (!merged.some((x) => x.id === f.id)) merged.push(f);
    }
    await saveFlows(folderPath, merged);
  }
  const project = await ensureProjectFolder(folderPath);
  return { project };
});

app.post<{ Body: { folderPath: string; collection: Collection } }>(
  '/api/collections',
  async (req) => {
    return saveCollection(req.body.folderPath, req.body.collection);
  }
);

app.put<{ Params: { id: string }; Body: { folderPath: string; collection: Collection } }>(
  '/api/collections/:id',
  async (req) => {
    return saveCollection(req.body.folderPath, {
      ...req.body.collection,
      id: req.params.id,
    });
  }
);

app.delete<{ Params: { id: string }; Querystring: { folderPath: string } }>(
  '/api/collections/:id',
  async (req) => {
    await deleteCollection(req.query.folderPath, req.params.id);
    return { ok: true };
  }
);

app.post<{ Body: { folderPath: string; environment: Environment } }>(
  '/api/environments',
  async (req) => {
    return saveEnvironment(req.body.folderPath, req.body.environment);
  }
);

app.put<{ Params: { id: string }; Body: { folderPath: string; environment: Environment } }>(
  '/api/environments/:id',
  async (req) => {
    return saveEnvironment(req.body.folderPath, {
      ...req.body.environment,
      id: req.params.id,
    });
  }
);

app.delete<{ Params: { id: string }; Querystring: { folderPath: string } }>(
  '/api/environments/:id',
  async (req) => {
    await deleteEnvironment(req.query.folderPath, req.params.id);
    return { ok: true };
  }
);

app.get<{ Querystring: { folderPath: string } }>('/api/history', async (req) => {
  return getHistory(req.query.folderPath);
});

app.delete<{ Querystring: { folderPath: string } }>('/api/history', async (req) => {
  await clearHistory(req.query.folderPath);
  return { ok: true };
});

app.post<{ Body: ExecuteRequestPayload }>('/api/execute', async (req) => {
  const config = await getGlobalConfig();
  const project = req.body.projectFolderPath
    ? await ensureProjectFolder(req.body.projectFolderPath)
    : await getActiveOrDefaultProject();

  const activeEnv = project.environments.find(
    (e) => e.id === project.activeEnvironmentId
  );
  const collection = project.collections.find((c) => c.id === req.body.collectionId);
  const collectionEnv = collection?.environments?.find(
    (e) => e.id === collection.activeEnvironmentId
  );

  const vars = buildVariableMap(
    config.globalVariables,
    [...(project.variables ?? []), ...(activeEnv?.variables ?? [])],
    [...(collection?.variables ?? []), ...(collectionEnv?.variables ?? [])]
  );

  // 1. Pre-request scripts (Project -> Collection -> Request)
  const preLogs: string[] = [];
  const preUpdates: Record<string, string> = {};
  for (const script of [
    project.preRequestScript,
    collection?.preRequestScript,
    req.body.request.preRequestScript,
  ]) {
    const resPre = await runScriptAsync({
      code: script,
      phase: 'pre',
      vars,
      request: req.body.request,
    });
    Object.assign(vars, resPre.envUpdates);
    Object.assign(preUpdates, resPre.envUpdates);
    preLogs.push(...resPre.logs);
  }

  // Merge inherited headers: Project -> Collection -> Folder(s) -> Request
  const folderChain: CollectionFolder[] = [];
  if (collection) {
    const walkChain = (folders: CollectionFolder[]): boolean => {
      for (const f of folders) {
        if (f.requests.some((r) => r.id === req.body.request.id)) {
          folderChain.push(f);
          return true;
        }
        if (walkChain(f.folders)) {
          folderChain.unshift(f);
          return true;
        }
      }
      return false;
    };
    walkChain(collection.folders);
  }
  const folderHeaders = folderChain.flatMap((f) => f.headers ?? []);
  const mergedHeaders = [
    ...(project.headers ?? []),
    ...(collection?.headers ?? []),
    ...folderHeaders,
    ...(req.body.request.headers ?? []),
  ];
  const effectiveRequest = { ...req.body.request, headers: mergedHeaders };

  const folderChainAuth = [...folderChain]
    .reverse()
    .find((f) => f.auth && f.auth.type !== 'inherit')?.auth;

  const inheritedAuth =
    req.body.folderAuth && req.body.folderAuth.type !== 'inherit'
      ? req.body.folderAuth
      : folderChainAuth
        ? folderChainAuth
        : collection?.auth && collection.auth.type !== 'inherit'
          ? collection.auth
          : project.auth;

  const response = await executeHttpRequest(
    effectiveRequest,
    vars,
    project.settings,
    inheritedAuth,
    config.settings,
    project.folderPath
  );

  // 2. Post-response scripts (Project -> Collection -> Request)
  const postLogs: string[] = [];
  const postTests: NonNullable<typeof response.testResults> = [];
  const postUpdates: Record<string, string> = {};
  for (const script of [
    project.postResponseScript,
    collection?.postResponseScript,
    req.body.request.postResponseScript,
  ]) {
    const resPost = await runScriptAsync({
      code: script,
      phase: 'post',
      vars,
      request: effectiveRequest,
      response,
    });
    Object.assign(vars, resPost.envUpdates);
    Object.assign(postUpdates, resPost.envUpdates);
    postLogs.push(...resPost.logs);
    postTests.push(...resPost.tests);
    if (resPost.visualizerHtml) {
      response.visualizerHtml = resPost.visualizerHtml;
    }
  }

  const allEnvUpdates = { ...preUpdates, ...postUpdates };
  if (activeEnv && Object.keys(allEnvUpdates).length > 0) {
    const updatedVars = [...activeEnv.variables];
    for (const [k, v] of Object.entries(allEnvUpdates)) {
      const idx = updatedVars.findIndex((item) => item.key === k);
      if (idx >= 0) {
        updatedVars[idx] = { ...updatedVars[idx], value: v, enabled: true };
      } else {
        updatedVars.push({ id: randomUUID(), key: k, value: v, enabled: true });
      }
    }
    await saveEnvironment(project.folderPath, { ...activeEnv, variables: updatedVars });
  }

  if (effectiveRequest.responseSchema?.trim() && response.body.trim()) {
    try {
      const schemaObj = JSON.parse(effectiveRequest.responseSchema) as Record<string, unknown>;
      const dataObj = JSON.parse(response.body);
      const schemaErrors = validateJsonSchema(dataObj, schemaObj);
      response.schemaErrors = schemaErrors;
      postTests.push({
        name: 'Response matches JSON Schema',
        passed: schemaErrors.length === 0,
        error: schemaErrors.length > 0 ? schemaErrors.slice(0, 3).join('; ') : undefined,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Invalid JSON for schema validation';
      response.schemaErrors = [msg];
      postTests.push({ name: 'Response matches JSON Schema', passed: false, error: msg });
    }
  }

  response.testResults = postTests;
  response.scriptLogs = [...preLogs, ...postLogs];
  if (Object.keys(allEnvUpdates).length > 0) {
    response.envUpdates = allEnvUpdates;
  }

  const httpDetail =
    response.error ||
    (!response.ok
      ? `${response.status} ${response.statusText}${response.body ? ` — ${response.body.slice(0, 300)}` : ''}`
      : undefined);

  pushConsoleLog(
    'http',
    response.ok ? 'info' : 'error',
    `${req.body.request.method} ${response.resolvedUrl} → ${response.status || 'ERR'} (${response.durationMs}ms)`,
    httpDetail
  );
  for (const line of response.scriptLogs) {
    pushConsoleLog('script', 'info', line);
  }

  const history = await appendHistory(
    project.folderPath,
    {
      id: randomUUID(),
      timestamp: new Date().toISOString(),
      method: req.body.request.method,
      url: req.body.request.url,
      resolvedUrl: response.resolvedUrl,
      status: response.status,
      statusText: response.statusText,
      durationMs: response.durationMs,
      sizeBytes: response.sizeBytes,
      requestSnapshot: req.body.request,
    },
    config.settings?.historyLimit
  );

  return { response, history };
});

app.post<{ Body: { folderPath: string; content?: string; filePath?: string } }>(
  '/api/import/postman-collection',
  async (req, reply) => {
    try {
      let text = req.body.content ?? '';
      if (!text.trim() && req.body.filePath?.trim()) {
        text = await fs.readFile(req.body.filePath.trim(), 'utf8');
      }
      const collection = parsePostmanCollection(text);
      if (req.body.filePath?.trim()) {
        collection.importSource = {
          kind: 'file',
          location: req.body.filePath.trim(),
          format: 'postman',
          lastSyncedAt: new Date().toISOString(),
        };
      }
      await saveCollection(req.body.folderPath, collection);
      return { collection };
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : 'Failed to parse Postman collection',
      });
    }
  }
);

app.post<{ Body: { folderPath: string; content: string } }>(
  '/api/import/postman-environment',
  async (req, reply) => {
    try {
      const environment = parsePostmanEnvironment(req.body.content);
      await saveEnvironment(req.body.folderPath, environment);
      return { environment };
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : 'Failed to parse Postman environment',
      });
    }
  }
);

app.post<{ Body: { folderPath: string; content?: string; url?: string; filePath?: string } }>(
  '/api/import/openapi',
  async (req, reply) => {
    try {
      let specText = req.body.content ?? '';
      const urlToFetch =
        req.body.url?.trim() ||
        (/^https?:\/\/\S+$/i.test(specText.trim()) ? specText.trim() : '');
      if (urlToFetch) {
        specText = await fetchOpenApiSpecFromUrl(urlToFetch);
      } else if (!specText.trim() && req.body.filePath?.trim()) {
        specText = await fs.readFile(req.body.filePath.trim(), 'utf8');
      }
      const collection = parseOpenApiSpec(specText, urlToFetch || undefined);
      if (req.body.url?.trim()) {
        collection.importSource = {
          kind: 'url',
          location: req.body.url.trim(),
          format: 'openapi',
          lastSyncedAt: new Date().toISOString(),
        };
      } else if (req.body.filePath?.trim()) {
        collection.importSource = {
          kind: 'file',
          location: req.body.filePath.trim(),
          format: 'openapi',
          lastSyncedAt: new Date().toISOString(),
        };
      }
      await saveCollection(req.body.folderPath, collection);
      return { collection };
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : 'Failed to parse OpenAPI/Swagger spec',
      });
    }
  }
);

app.post<{ Body: { folderPath: string; content?: string; name?: string; filePath?: string } }>(
  '/api/import/har',
  async (req, reply) => {
    try {
      let text = req.body.content ?? '';
      if (!text.trim() && req.body.filePath?.trim()) {
        text = await fs.readFile(req.body.filePath.trim(), 'utf8');
      }
      const collection = parseHarArchive(text, req.body.name || 'HAR Import');
      if (req.body.filePath?.trim()) {
        collection.importSource = {
          kind: 'file',
          location: req.body.filePath.trim(),
          format: 'har',
          lastSyncedAt: new Date().toISOString(),
        };
      }
      await saveCollection(req.body.folderPath, collection);
      return { collection };
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : 'Failed to parse HAR archive',
      });
    }
  }
);

app.post<{
  Params: { id: string };
  Body: { folderPath: string; source?: CollectionImportSource };
}>('/api/collections/:id/sync', async (req, reply) => {
  try {
    const project = await ensureProjectFolder(req.body.folderPath);
    const col = project.collections.find((c) => c.id === req.params.id);
    if (!col) return reply.code(404).send({ error: 'Collection not found' });

    const source = req.body.source ?? col.importSource;
    if (!source?.location?.trim()) {
      return reply.code(400).send({ error: 'No import source URL or file path configured' });
    }

    let rawText = '';
    if (source.kind === 'url') {
      rawText = await fetchOpenApiSpecFromUrl(source.location.trim());
    } else {
      rawText = await fs.readFile(source.location.trim(), 'utf8');
    }

    const incoming = parseCollectionByFormat(rawText, source.format);
    const { collection: merged, addedCount, addedNames } = mergeImportedCollection(col, incoming);
    merged.importSource = {
      ...source,
      lastSyncedAt: new Date().toISOString(),
    };
    await saveCollection(req.body.folderPath, merged);
    return { collection: merged, addedCount, addedNames };
  } catch (err) {
    return reply.code(400).send({
      error: err instanceof Error ? err.message : 'Failed to sync collection from source',
    });
  }
});

app.post<{ Body: { curl: string } }>('/api/import/curl', async (req, reply) => {
  try {
    const requestItem = parseCurlCommand(req.body.curl);
    return { request: requestItem };
  } catch (err) {
    return reply.code(400).send({
      error: err instanceof Error ? err.message : 'Failed to parse cURL command',
    });
  }
});

app.get('/api/variables/dynamic', async () => {
  return { variables: DYNAMIC_VARIABLES };
});

app.get<{ Params: { id: string }; Querystring: { folderPath: string } }>(
  '/api/export/collection/:id',
  async (req, reply) => {
    const project = await ensureProjectFolder(req.query.folderPath);
    const col = project.collections.find((c) => c.id === req.params.id);
    if (!col) {
      return reply.code(404).send({ error: 'Collection not found' });
    }
    return col;
  }
);

app.get<{ Querystring: { folderPath: string; stripSecrets?: string } }>(
  '/api/export/workspace',
  async (req) => {
    const project = await ensureProjectFolder(req.query.folderPath);
    const stripSecrets = req.query.stripSecrets === 'true';

    const sanitizeVars = <T extends { secret?: boolean; value: string }>(vars: T[]): T[] =>
      stripSecrets
        ? vars.map((v) => (v.secret ? { ...v, value: '' } : v))
        : vars;

    const bundle: WorkspaceExportBundle = {
      format: 'DevForgeWorkbench-workspace-v1',
      exportedAt: new Date().toISOString(),
      projectName: project.name,
      settings: project.settings,
      collections: project.collections.map((c) => ({
        ...c,
        variables: sanitizeVars(c.variables),
      })),
      environments: project.environments.map((e) => ({
        ...e,
        variables: sanitizeVars(e.variables),
      })),
    };
    return bundle;
  }
);

app.post<{ Body: { folderPath: string; content: string } }>(
  '/api/import/workspace',
  async (req, reply) => {
    try {
      const bundle = JSON.parse(req.body.content) as WorkspaceExportBundle;
      if (bundle?.format !== 'DevForgeWorkbench-workspace-v1') {
        return reply.code(400).send({ error: 'Invalid DevForgeWorkbench workspace bundle' });
      }
      const project = await ensureProjectFolder(req.body.folderPath, bundle.projectName);
      for (const col of bundle.collections ?? []) {
        await saveCollection(project.folderPath, col);
      }
      for (const env of bundle.environments ?? []) {
        await saveEnvironment(project.folderPath, env);
      }
      const updated = await ensureProjectFolder(project.folderPath);
      const config = await getGlobalConfig();
      const history = await getHistory(project.folderPath);
      return { config, project: updated, history };
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : 'Failed to import workspace bundle',
      });
    }
  }
);

const activeLoadTests = new Map<string, AbortController>();

app.post<{ Body: LoadTestPayload & { runId?: string } }>('/api/load-test', async (req) => {
  const config = await getGlobalConfig();
  const project = req.body.projectFolderPath
    ? await ensureProjectFolder(req.body.projectFolderPath)
    : await getActiveOrDefaultProject();

  const activeEnv = project.environments.find(
    (e) => e.id === project.activeEnvironmentId
  );
  const collection = project.collections.find((c) => c.id === req.body.collectionId);
  const collectionEnv = collection?.environments?.find(
    (e) => e.id === collection.activeEnvironmentId
  );

  const vars = buildVariableMap(
    config.globalVariables,
    [...(project.variables ?? []), ...(activeEnv?.variables ?? [])],
    [...(collection?.variables ?? []), ...(collectionEnv?.variables ?? [])]
  );

  const runId = req.body.runId ?? randomUUID();
  const controller = new AbortController();
  activeLoadTests.set(runId, controller);
  req.raw.on('close', () => controller.abort());

  const inheritedAuth = req.body.folderAuth ?? collection?.auth;
  try {
    const { runLoadTest } = await import('./loadTester.js');
    const result = await runLoadTest({
      request: req.body.request,
      vars,
      settings: project.settings,
      inheritedAuth,
      concurrency: req.body.concurrency,
      totalRequests: req.body.totalRequests,
      durationSeconds: req.body.durationSeconds,
      runId,
      signal: controller.signal,
    });
    return { result };
  } finally {
    activeLoadTests.delete(runId);
  }
});

app.post<{ Body: { runId: string } }>('/api/load-test/stop', async (req) => {
  const controller = activeLoadTests.get(req.body.runId);
  if (controller) {
    controller.abort();
    activeLoadTests.delete(req.body.runId);
    return { stopped: true };
  }
  return { stopped: false };
});

// ============================================================================
// MCP Studio Endpoints
// ============================================================================

async function resolveProjectVars(folderPath?: string): Promise<Record<string, string>> {
  const config = await getGlobalConfig();
  const project = folderPath
    ? await ensureProjectFolder(folderPath)
    : await getActiveOrDefaultProject();
  const activeEnv = project.environments.find(
    (e) => e.id === project.activeEnvironmentId
  );
  return buildVariableMap(config.globalVariables, activeEnv?.variables ?? []);
}

app.get<{ Querystring: { folderPath: string } }>('/api/mcp/profiles', async (req) => {
  return { profiles: await getMcpProfiles(req.query.folderPath) };
});

app.put<{ Body: { folderPath: string; profiles: McpServerProfile[] } }>(
  '/api/mcp/profiles',
  async (req) => {
    return {
      profiles: await saveMcpProfiles(req.body.folderPath, req.body.profiles),
    };
  }
);

app.get<{ Querystring: { folderPath: string } }>('/api/mcp/folder-envs', async (req) => {
  const fp = req.query.folderPath;
  if (!fp) return { folderEnvs: [] };
  try {
    const raw = await fs.readFile(path.join(fp, 'mcp-folder-envs.json'), 'utf8');
    const parsed = JSON.parse(raw);
    return { folderEnvs: Array.isArray(parsed) ? parsed : [] };
  } catch {
    return { folderEnvs: [] };
  }
});

app.put<{ Body: { folderPath: string; folderEnvs: unknown[] } }>(
  '/api/mcp/folder-envs',
  async (req, reply) => {
    const fp = req.body?.folderPath;
    if (!fp) return reply.code(400).send({ error: 'folderPath is required' });
    await fs.mkdir(fp, { recursive: true });
    await fs.writeFile(
      path.join(fp, 'mcp-folder-envs.json'),
      JSON.stringify(req.body.folderEnvs ?? [], null, 2),
      'utf8'
    );
    return { folderEnvs: req.body.folderEnvs ?? [] };
  }
);

app.post<{ Body: { folderPath?: string; profile: McpServerProfile } }>(
  '/api/mcp/connect',
  async (req, reply) => {
    try {
      const vars = await resolveProjectVars(req.body.folderPath);
      const session = await connectMcpServer(req.body.profile, vars);
      return { session };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to connect to MCP server';
      pushConsoleLog(
        'mcp',
        'error',
        `MCP connect failed (${req.body.profile.name}): ${req.body.profile.url || req.body.profile.command || req.body.profile.transport}`,
        msg
      );
      return reply.code(400).send({
        error: msg,
      });
    }
  }
);

app.post<{ Body: { sessionId: string } }>('/api/mcp/disconnect', async (req) => {
  await disconnectMcpServer(req.body.sessionId);
  return { ok: true };
});

app.post<{
  Body: { folderPath?: string; sessionId: string; name: string; argsJson: string };
}>('/api/mcp/call-tool', async (req, reply) => {
  try {
    const vars = await resolveProjectVars(req.body.folderPath);
    return await callMcpTool(
      req.body.sessionId,
      req.body.name,
      req.body.argsJson,
      vars
    );
  } catch (err) {
    return reply.code(400).send({
      error: err instanceof Error ? err.message : 'MCP tool call failed',
    });
  }
});

app.post<{ Body: { sessionId: string; uri: string } }>(
  '/api/mcp/read-resource',
  async (req, reply) => {
    try {
      return await readMcpResource(req.body.sessionId, req.body.uri);
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : 'MCP resource read failed',
      });
    }
  }
);

app.post<{ Body: { sessionId: string; name: string; argsJson: string } }>(
  '/api/mcp/get-prompt',
  async (req, reply) => {
    try {
      return await getMcpPrompt(req.body.sessionId, req.body.name, req.body.argsJson);
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : 'MCP prompt fetch failed',
      });
    }
  }
);

app.get<{ Params: { sessionId: string } }>('/api/mcp/logs/:sessionId', async (req) => {
  return { logs: getMcpLogs(req.params.sessionId) };
});

app.get('/api/mcp/dummy/status', async () => getDummyMcpStatus());

app.post<{ Body: { port?: number } }>('/api/mcp/dummy/start', async (req) => {
  return await startDummyMcpServer(req.body?.port ?? 4312);
});

app.post('/api/mcp/dummy/stop', async () => {
  return await stopDummyMcpServer();
});

app.post<{
  Body: {
    folderPath?: string;
    sessionId: string;
    toolName: string;
    argsJson: string;
    concurrency: number;
    totalRequests: number;
  };
}>('/api/mcp/load-test', async (req, reply) => {
  try {
    const vars = await resolveProjectVars(req.body.folderPath);
    const result = await loadTestMcpTool({
      sessionId: req.body.sessionId,
      toolName: req.body.toolName,
      rawArgsJson: req.body.argsJson,
      vars,
      concurrency: req.body.concurrency,
      totalRequests: req.body.totalRequests,
    });
    return { result };
  } catch (err) {
    return reply.code(400).send({
      error: err instanceof Error ? err.message : 'MCP load test failed',
    });
  }
});

// ============================================================================
// WebSocket Endpoints
// ============================================================================

app.post<{ Body: { folderPath?: string; url: string; headers: KeyValuePair[] } }>(
  '/api/ws/connect',
  async (req, reply) => {
    try {
      const vars = await resolveProjectVars(req.body.folderPath);
      const { connectWs } = await import('./wsManager.js');
      return await connectWs(req.body.url, req.body.headers ?? [], vars);
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : 'WebSocket connection failed',
      });
    }
  }
);

app.post<{ Body: { folderPath?: string; sessionId: string; data: string } }>(
  '/api/ws/send',
  async (req, reply) => {
    try {
      const vars = await resolveProjectVars(req.body.folderPath);
      const { sendWsMessage } = await import('./wsManager.js');
      return { messages: sendWsMessage(req.body.sessionId, req.body.data, vars) };
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : 'WebSocket send failed',
      });
    }
  }
);

app.get<{ Params: { sessionId: string } }>('/api/ws/state/:sessionId', async (req) => {
  const { getWsState } = await import('./wsManager.js');
  return getWsState(req.params.sessionId);
});

app.post<{ Body: { sessionId: string } }>('/api/ws/disconnect', async (req) => {
  const { disconnectWs } = await import('./wsManager.js');
  disconnectWs(req.body.sessionId);
  return { ok: true };
});

// ============================================================================
// SSE (Server-Sent Events) Endpoints
// ============================================================================

app.post<{ Body: { folderPath?: string; url: string; headers: KeyValuePair[] } }>(
  '/api/sse/connect',
  async (req, reply) => {
    try {
      const vars = await resolveProjectVars(req.body.folderPath);
      const { connectSse } = await import('./sseManager.js');
      return await connectSse(req.body.url, req.body.headers ?? [], vars);
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : 'SSE connection failed',
      });
    }
  }
);

app.get<{ Params: { sessionId: string } }>('/api/sse/state/:sessionId', async (req) => {
  const { getSseState } = await import('./sseManager.js');
  return getSseState(req.params.sessionId);
});

app.post<{ Body: { sessionId: string } }>('/api/sse/disconnect', async (req) => {
  const { disconnectSse } = await import('./sseManager.js');
  disconnectSse(req.body.sessionId);
  return { ok: true };
});

// ============================================================================
// Collection Runner & File Watcher Stamp
// ============================================================================

app.post<{ Body: CollectionRunPayload }>('/api/runner/run', async (req, reply) => {
  const config = await getGlobalConfig();
  const project = await ensureProjectFolder(req.body.folderPath);
  const collection = project.collections.find((c) => c.id === req.body.collectionId);
  if (!collection) {
    return reply.code(404).send({ error: 'Collection not found' });
  }
  const activeEnv = project.environments.find(
    (e) => e.id === project.activeEnvironmentId
  );
  const vars = buildVariableMap(
    config.globalVariables,
    activeEnv?.variables ?? [],
    collection.variables ?? []
  );
  const result = await runCollection({
    collection,
    folderId: req.body.folderId,
    vars,
    settings: project.settings,
    iterations: req.body.iterations,
    delayMs: req.body.delayMs,
    dataRows: req.body.dataRows,
  });
  return { result };
});

app.post<{
  Body: CollectionRunPayload & { concurrency?: number };
}>('/api/runner/stream', async (req, reply) => {
  const config = await getGlobalConfig();
  const project = await ensureProjectFolder(req.body.folderPath);
  const collection = project.collections.find((c) => c.id === req.body.collectionId);
  if (!collection) {
    return reply.code(404).send({ error: 'Collection not found' });
  }
  const activeEnv = project.environments.find(
    (e) => e.id === project.activeEnvironmentId
  );
  const vars = buildVariableMap(
    config.globalVariables,
    activeEnv?.variables ?? [],
    collection.variables ?? []
  );

  reply.raw.writeHead(200, {
    'Content-Type': 'application/x-ndjson; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
  });

  const controller = new AbortController();
  req.raw.on('close', () => controller.abort());

  const runId = randomUUID();
  const writeEvent = (ev: RunnerStreamEvent) => {
    emitRealtime({
      channel: 'runner',
      timestamp: new Date().toISOString(),
      runId,
      event: ev,
    });
    if (!reply.raw.writableEnded) {
      reply.raw.write(`${JSON.stringify(ev)}\n`);
    }
  };

  writeEvent({ type: 'start', total: 0, collectionName: collection.name });

  const concurrency = Math.max(1, Math.floor(req.body.concurrency ?? 1));
  const hasDataRows = Array.isArray(req.body.dataRows) && req.body.dataRows.length > 0;

  try {
    if (concurrency > 1 && !hasDataRows) {
      const { runCollectionBenchmark } = await import('./benchmarkRunner.js');
      const stats = await runCollectionBenchmark({
        collection,
        folderId: req.body.folderId,
        vars,
        settings: project.settings,
        iterations: req.body.iterations ?? 1,
        concurrency,
        signal: controller.signal,
        onItem: (item, completed, total, elapsedMs) => {
          writeEvent({ type: 'item', item, completed, total, elapsedMs });
        },
      });
      writeEvent({ type: 'done', stats });
    } else {
      const result = await runCollection({
        collection,
        folderId: req.body.folderId,
        vars,
        settings: project.settings,
        iterations: req.body.iterations,
        delayMs: req.body.delayMs,
        dataRows: req.body.dataRows,
        signal: controller.signal,
        onItem: (item, completed, total, elapsedMs) => {
          writeEvent({ type: 'item', item, completed, total, elapsedMs });
        },
      });
      writeEvent({ type: 'done', result });
    }
  } catch (err) {
    // Stream ends cleanly
  } finally {
    if (!reply.raw.writableEnded) {
      reply.raw.end();
    }
  }
  return reply;
});

app.get<{ Querystring: { folderPath: string } }>('/api/projects/watch', async (req) => {
  const resolved = path.resolve(req.query.folderPath);
  let stamp = 0;
  for (const sub of ['collections', 'environments']) {
    const dir = path.join(resolved, sub);
    try {
      const entries = await fs.readdir(dir);
      for (const entry of entries) {
        if (entry.endsWith('.json')) {
          const st = await fs.stat(path.join(dir, entry));
          stamp = Math.max(stamp, st.mtimeMs);
        }
      }
    } catch {
      // ignore
    }
  }
  return { stamp };
});

app.post<{
  Body: {
    folderPath?: string;
    tokenUrl: string;
    clientId: string;
    clientSecret: string;
    scope?: string;
  };
}>('/api/auth/oauth2-token', async (req, reply) => {
  try {
    const vars = await resolveProjectVars(req.body.folderPath);
    const { interpolateString } = await import('./variables.js');
    const tokenUrl = interpolateString(req.body.tokenUrl, vars);
    const clientId = interpolateString(req.body.clientId, vars);
    const clientSecret = interpolateString(req.body.clientSecret, vars);
    const scope = interpolateString(req.body.scope ?? '', vars);

    const params = new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: clientId,
      client_secret: clientSecret,
    });
    if (scope.trim()) params.set('scope', scope.trim());

    const res = await undiciFetch(tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
    });
    const data = (await res.json()) as Record<string, unknown>;
    if (!res.ok || !data.access_token) {
      return reply.code(400).send({
        error: String(data.error_description ?? data.error ?? `HTTP ${res.status}`),
      });
    }
    return {
      accessToken: String(data.access_token),
      tokenType: String(data.token_type ?? 'Bearer'),
      expiresIn: data.expires_in,
    };
  } catch (err) {
    return reply.code(400).send({
      error: err instanceof Error ? err.message : 'OAuth 2.0 token fetch failed',
    });
  }
});

// OAuth 2.0 Authorization Code (PKCE)
const pkceSessions = new Map<
  string,
  {
    codeVerifier: string;
    tokenUrl: string;
    clientId: string;
    clientSecret?: string;
    redirectUri: string;
    status: 'pending' | 'success' | 'error';
    accessToken?: string;
    error?: string;
  }
>();

app.post<{
  Body: {
    folderPath?: string;
    authUrl: string;
    tokenUrl: string;
    clientId: string;
    clientSecret?: string;
    scope?: string;
  };
}>('/api/auth/oauth2-pkce/start', async (req) => {
  const vars = await resolveProjectVars(req.body.folderPath);
  const { interpolateString } = await import('./variables.js');
  const authUrl = interpolateString(req.body.authUrl, vars);
  const tokenUrl = interpolateString(req.body.tokenUrl, vars);
  const clientId = interpolateString(req.body.clientId, vars);
  const clientSecret = req.body.clientSecret
    ? interpolateString(req.body.clientSecret, vars)
    : undefined;
  const scope = interpolateString(req.body.scope ?? '', vars);

  const state = randomUUID();
  const codeVerifier = randomBytes(32).toString('base64url');
  const codeChallenge = createHash('sha256').update(codeVerifier).digest('base64url');
  const hostHeader = req.headers.host || `127.0.0.1:${PORT}`;
  const redirectUri = `http://${hostHeader}/api/auth/oauth2-callback`;

  pkceSessions.set(state, {
    codeVerifier,
    tokenUrl,
    clientId,
    clientSecret,
    redirectUri,
    status: 'pending',
  });

  const urlObj = new URL(authUrl);
  urlObj.searchParams.set('response_type', 'code');
  urlObj.searchParams.set('client_id', clientId);
  urlObj.searchParams.set('redirect_uri', redirectUri);
  urlObj.searchParams.set('state', state);
  urlObj.searchParams.set('code_challenge', codeChallenge);
  urlObj.searchParams.set('code_challenge_method', 'S256');
  if (scope.trim()) urlObj.searchParams.set('scope', scope.trim());

  const authorizeUrl = urlObj.toString();
  openBrowserUrl(authorizeUrl);
  return { state, authorizeUrl, redirectUri };
});

app.get<{ Querystring: { code?: string; state?: string; error?: string; error_description?: string } }>(
  '/api/auth/oauth2-callback',
  async (req, reply) => {
    const state = req.query.state ?? '';
    const sess = pkceSessions.get(state);
    if (!sess) {
      return reply.type('text/html').send('<h3>Invalid or expired OAuth2 state.</h3>');
    }
    if (req.query.error || !req.query.code) {
      sess.status = 'error';
      sess.error = req.query.error_description || req.query.error || 'Missing authorization code';
      return reply.type('text/html').send(`<h3>OAuth 2.0 Failed: ${sess.error}</h3><script>window.close();</script>`);
    }
    try {
      const params = new URLSearchParams({
        grant_type: 'authorization_code',
        code: req.query.code,
        redirect_uri: sess.redirectUri,
        client_id: sess.clientId,
        code_verifier: sess.codeVerifier,
      });
      if (sess.clientSecret) params.set('client_secret', sess.clientSecret);
      const res = await undiciFetch(sess.tokenUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.toString(),
      });
      const data = (await res.json()) as Record<string, unknown>;
      if (!res.ok || !data.access_token) {
        sess.status = 'error';
        sess.error = String(data.error_description ?? data.error ?? `HTTP ${res.status}`);
        return reply.type('text/html').send(`<h3>Token Exchange Failed: ${sess.error}</h3>`);
      }
      sess.status = 'success';
      sess.accessToken = String(data.access_token);
      return reply
        .type('text/html')
        .send('<h3>OAuth 2.0 Authorization Complete! You may close this tab and return to DevForgeWorkbench.</h3><script>setTimeout(()=>window.close(),1000);</script>');
    } catch (err) {
      sess.status = 'error';
      sess.error = err instanceof Error ? err.message : 'Token exchange failed';
      return reply.type('text/html').send(`<h3>Error: ${sess.error}</h3>`);
    }
  }
);

app.get<{ Params: { state: string } }>('/api/auth/oauth2-pkce/status/:state', async (req) => {
  const sess = pkceSessions.get(req.params.state);
  if (!sess) return { status: 'error', error: 'Session not found' };
  return { status: sess.status, accessToken: sess.accessToken, error: sess.error };
});

// HTTP Proxy Traffic Capture
app.get('/api/proxy/status', async () => {
  const { getProxyStatus } = await import('./proxyCapture.js');
  return getProxyStatus();
});

app.post<{ Body: { port?: number } }>('/api/proxy/start', async (req, reply) => {
  try {
    const { startProxyCapture } = await import('./proxyCapture.js');
    return await startProxyCapture(req.body?.port ?? 8888);
  } catch (err) {
    return reply.code(400).send({
      error: err instanceof Error ? err.message : 'Failed to start proxy',
    });
  }
});

app.post('/api/proxy/stop', async () => {
  const { stopProxyCapture } = await import('./proxyCapture.js');
  return await stopProxyCapture();
});

app.post('/api/proxy/clear', async () => {
  const { clearProxyEntries, getProxyStatus } = await import('./proxyCapture.js');
  clearProxyEntries();
  return getProxyStatus();
});

app.get('/api/proxy/chaos', async () => {
  const { getChaosRules } = await import('./proxyCapture.js');
  return { rules: getChaosRules() };
});

app.post<{ Body: { rules?: ChaosRule[] } }>('/api/proxy/chaos', async (req) => {
  const { setChaosRules } = await import('./proxyCapture.js');
  return { rules: setChaosRules(req.body?.rules ?? []) };
});

app.post('/api/mock/reset-state', async () => {
  const { resetStatefulMockResources } = await import('./mockServer.js');
  return resetStatefulMockResources();
});

app.post<{ Body: { folderPath: string; collectionId: string; entryIds: string[] } }>(
  '/api/proxy/save',
  async (req, reply) => {
    const project = await ensureProjectFolder(req.body.folderPath);
    const col = project.collections.find((c) => c.id === req.body.collectionId);
    if (!col) return reply.code(404).send({ error: 'Collection not found' });
    const { getProxyStatus, toHttpRequestItem } = await import('./proxyCapture.js');
    const status = getProxyStatus();
    const idSet = new Set(req.body.entryIds);
    const toSave = status.entries.filter((e) => idSet.has(e.id)).map(toHttpRequestItem);
    const updated = { ...col, requests: [...col.requests, ...toSave] };
    await saveCollection(project.folderPath, updated);
    return { collection: updated, added: toSave.length };
  }
);

// ============================================================================
// API Flows (Sequential / Visual Workflow Runner)
// ============================================================================

app.get<{ Querystring: { folderPath: string } }>('/api/flows', async (req) => {
  return { flows: await getFlows(req.query.folderPath) };
});

app.put<{ Body: { folderPath: string; flows: ApiFlow[] } }>(
  '/api/flows',
  async (req) => {
    return { flows: await saveFlows(req.body.folderPath, req.body.flows) };
  }
);

app.post<{ Body: { folderPath: string; flow: ApiFlow } }>(
  '/api/flows/run',
  async (req) => {
    const config = await getGlobalConfig();
    const project = await ensureProjectFolder(req.body.folderPath);
    const activeEnv = project.environments.find(
      (e) => e.id === project.activeEnvironmentId
    );
    const vars = buildVariableMap(config.globalVariables, activeEnv?.variables ?? []);
    const { runApiFlow } = await import('./flowRunner.js');
    const result = await runApiFlow({
      flow: req.body.flow,
      vars,
      settings: project.settings,
    });
    return { result };
  }
);

app.post<{ Body: { folderPath: string; flow: ApiFlow } }>(
  '/api/flows/run-stream',
  async (req, reply) => {
    const config = await getGlobalConfig();
    const project = await ensureProjectFolder(req.body.folderPath);
    const activeEnv = project.environments.find(
      (e) => e.id === project.activeEnvironmentId
    );
    const vars = buildVariableMap(config.globalVariables, activeEnv?.variables ?? []);

    reply.raw.writeHead(200, {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });

    try {
      const { runApiFlow } = await import('./flowRunner.js');
      await runApiFlow({
        flow: req.body.flow,
        vars,
        settings: project.settings,
        onEvent: (ev) => {
          emitRealtime({
            channel: 'flow',
            timestamp: new Date().toISOString(),
            flowId: req.body.flow.id,
            event: ev,
          });
          reply.raw.write(JSON.stringify(ev) + '\n');
        },
      });
    } catch (err) {
      reply.raw.write(
        JSON.stringify({
          type: 'error',
          error: err instanceof Error ? err.message : 'Flow execution failed',
        }) + '\n'
      );
    } finally {
      reply.raw.end();
    }
    return reply;
  }
);

// ============================================================================
// Dashboard Benchmark, Mock Server, Cookie Jar & .env Sync
// ============================================================================

app.post<{
  Body: {
    folderPath: string;
    collectionId: string;
    iterations?: number;
    concurrency?: number;
  };
}>('/api/dashboard/benchmark', async (req, reply) => {
  const config = await getGlobalConfig();
  const project = await ensureProjectFolder(req.body.folderPath);
  const collection = project.collections.find((c) => c.id === req.body.collectionId);
  if (!collection) {
    return reply.code(404).send({ error: 'Collection not found' });
  }
  const activeEnv = project.environments.find(
    (e) => e.id === project.activeEnvironmentId
  );
  const vars = buildVariableMap(
    config.globalVariables,
    activeEnv?.variables ?? [],
    collection.variables ?? []
  );
  const { runCollectionBenchmark } = await import('./benchmarkRunner.js');
  const result = await runCollectionBenchmark({
    collection,
    vars,
    settings: project.settings,
    iterations: req.body.iterations ?? 1,
    concurrency: req.body.concurrency ?? 1,
  });
  return { result };
});

app.get('/api/mock/status', async () => {
  const { getMockServerStatus } = await import('./mockServer.js');
  return getMockServerStatus();
});

app.post<{ Body: { folderPath: string; collectionId: string; port?: number } }>(
  '/api/mock/start',
  async (req, reply) => {
    const project = await ensureProjectFolder(req.body.folderPath);
    const col = project.collections.find((c) => c.id === req.body.collectionId);
    if (!col) return reply.code(404).send({ error: 'Collection not found' });
    const { startMockServer } = await import('./mockServer.js');
    return await startMockServer(col, req.body.port ?? 4311);
  }
);

app.post('/api/mock/stop', async () => {
  const { getMockServerStatus, stopMockServer } = await import('./mockServer.js');
  await stopMockServer();
  return getMockServerStatus();
});

app.post<{ Body: { specText?: string; url?: string } }>(
  '/api/mock/from-openapi',
  async (req, reply) => {
    try {
      let rawText = req.body?.specText ?? '';
      const urlToFetch =
        req.body?.url?.trim() ||
        (/^https?:\/\/\S+$/i.test(rawText.trim()) ? rawText.trim() : '');
      if (urlToFetch) {
        rawText = await fetchOpenApiSpecFromUrl(urlToFetch);
      }
      if (!rawText.trim()) {
        return reply.code(400).send({ error: 'specText or url is required' });
      }
      const { generateMocksFromOpenApi } = await import('./mockServer.js');
      return generateMocksFromOpenApi(rawText);
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : 'Failed to parse OpenAPI spec',
      });
    }
  }
);

app.get<{ Querystring: { folderPath: string } }>('/api/cookies', async (req) => {
  return { cookies: await getCookies(req.query.folderPath) };
});

app.put<{ Body: { folderPath: string; cookies: StoredCookie[] } }>(
  '/api/cookies',
  async (req) => {
    return { cookies: await saveCookies(req.body.folderPath, req.body.cookies) };
  }
);

app.delete<{ Querystring: { folderPath: string } }>('/api/cookies', async (req) => {
  await saveCookies(req.query.folderPath, []);
  return { ok: true };
});

app.post<{ Body: { folderPath: string; name: string; content: string } }>(
  '/api/import/dotenv',
  async (req) => {
    const variables: KeyValuePair[] = [];
    for (const rawLine of req.body.content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq <= 0) continue;
      const key = line.slice(0, eq).trim();
      const value = line
        .slice(eq + 1)
        .trim()
        .replace(/^["']|["']$/g, '');
      const secret = /secret|token|key|password|pwd|auth/i.test(key);
      variables.push({ id: randomUUID(), key, value, enabled: true, secret });
    }
    const env: Environment = {
      id: randomUUID(),
      name: req.body.name.trim() || '.env Environment',
      variables,
    };
    await saveEnvironment(req.body.folderPath, env);
    return { environment: env };
  }
);

app.register(workbenchController, { prefix: '/api/workbench' });

// Azure Service Bus Local AMQP 1.0 Emulator routes
app.get('/api/service-bus/status', async () => serviceBusEmulator.getStatus());

app.post<{ Body: { port?: number } }>('/api/service-bus/start', async (req) => {
  const port = Number(req.body?.port) || 5672;
  return serviceBusEmulator.start(port);
});

app.post('/api/service-bus/stop', async () => serviceBusEmulator.stop());

app.post<{ Body: { name: string; kind?: 'queue' | 'topic' } }>('/api/service-bus/entities', async (req, reply) => {
  const name = req.body?.name?.trim();
  if (!name) return reply.code(400).send({ error: 'Entity name is required' });
  const entity = serviceBusEmulator.createEntity(name, req.body.kind || 'queue');
  return { entity, status: serviceBusEmulator.getStatus() };
});

app.delete<{ Params: { name: string } }>('/api/service-bus/entities/:name', async (req) => {
  const deleted = serviceBusEmulator.deleteEntity(req.params.name);
  return { deleted, status: serviceBusEmulator.getStatus() };
});

app.get<{ Params: { name: string } }>('/api/service-bus/entities/:name/messages', async (req) => {
  return { messages: serviceBusEmulator.getMessages(req.params.name) };
});

app.post<{
  Params: { name: string };
  Body: {
    body: unknown;
    contentType?: string;
    messageId?: string;
    correlationId?: string;
    sessionId?: string;
    subject?: string;
    applicationProperties?: Record<string, unknown>;
    source?: 'amqp' | 'http' | 'ui';
  };
}>('/api/service-bus/entities/:name/messages', async (req) => {
  const message = serviceBusEmulator.pushMessage(req.params.name, {
    ...req.body,
    source: req.body?.source || 'http',
  });
  return { message, status: serviceBusEmulator.getStatus() };
});

app.post<{ Params: { name: string } }>('/api/service-bus/entities/:name/purge', async (req) => {
  const purged = serviceBusEmulator.purgeEntity(req.params.name);
  return { purged, status: serviceBusEmulator.getStatus() };
});

app.post<{ Params: { name: string; id: string }; Body: { reason?: string } }>(
  '/api/service-bus/entities/:name/messages/:id/deadletter',
  async (req) => {
    const ok = serviceBusEmulator.deadLetterMessage(req.params.name, req.params.id, req.body?.reason);
    return { ok, status: serviceBusEmulator.getStatus() };
  }
);

app.post<{ Params: { name: string; id: string } }>(
  '/api/service-bus/entities/:name/messages/:id/requeue',
  async (req) => {
    const ok = serviceBusEmulator.requeueMessage(req.params.name, req.params.id);
    return { ok, status: serviceBusEmulator.getStatus() };
  }
);

app.delete<{ Params: { name: string; id: string } }>(
  '/api/service-bus/entities/:name/messages/:id',
  async (req) => {
    const ok = serviceBusEmulator.deleteMessage(req.params.name, req.params.id);
    return { ok, status: serviceBusEmulator.getStatus() };
  }
);

app.get<{ Params: { id: string }; Querystring: { folderPath?: string } }>(
  '/api/collections/:id/export-openapi',
  async (req, reply) => {
    const folderPath = req.query.folderPath;
    if (!folderPath) {
      return reply.code(400).send({ error: 'folderPath query parameter is required' });
    }
    const project = await ensureProjectFolder(folderPath);
    const col = project.collections.find((c) => c.id === req.params.id);
    if (!col) {
      return reply.code(404).send({ error: 'Collection not found' });
    }
    const { exportCollectionAsOpenApi } = await import('./openApiExporter.js');
    return { openapi: exportCollectionAsOpenApi(col) };
  }
);

app.get<{ Params: { id: string }; Querystring: { folderPath?: string } }>(
  '/api/collections/:id/export-sdk',
  async (req, reply) => {
    const folderPath = req.query.folderPath;
    if (!folderPath) {
      return reply.code(400).send({ error: 'folderPath query parameter is required' });
    }
    const project = await ensureProjectFolder(folderPath);
    const col = project.collections.find((c) => c.id === req.params.id);
    if (!col) return reply.code(404).send({ error: 'Collection not found' });
    const { exportCollectionAsTypedSdk } = await import('./codeExporter.js');
    return { code: exportCollectionAsTypedSdk(col) };
  }
);

app.get<{ Params: { id: string }; Querystring: { folderPath?: string } }>(
  '/api/collections/:id/export-stub',
  async (req, reply) => {
    const folderPath = req.query.folderPath;
    if (!folderPath) {
      return reply.code(400).send({ error: 'folderPath query parameter is required' });
    }
    const project = await ensureProjectFolder(folderPath);
    const col = project.collections.find((c) => c.id === req.params.id);
    if (!col) return reply.code(404).send({ error: 'Collection not found' });
    const { exportCollectionAsBackendStub } = await import('./codeExporter.js');
    return { code: exportCollectionAsBackendStub(col) };
  }
);

app.post<{ Body: { folderPath: string; collectionId: string; name?: string } }>(
  '/api/flows/auto-wire',
  async (req, reply) => {
    const project = await ensureProjectFolder(req.body.folderPath);
    const col = project.collections.find((c) => c.id === req.body.collectionId);
    if (!col) return reply.code(404).send({ error: 'Collection not found' });
    const { autoWireFlowFromCollection } = await import('./flowAutoWirer.js');
    const flow = autoWireFlowFromCollection(col, req.body.name);
    const existing = await getFlows(project.folderPath);
    await saveFlows(project.folderPath, [...existing, flow]);
    return { flow };
  }
);

app.post<{
  Body: {
    projectFolderPath?: string;
    collectionId?: string;
    request: ExecuteRequestPayload['request'];
    concurrency?: number;
  };
}>('/api/fuzz/race', async (req) => {
  const config = await getGlobalConfig();
  const project = req.body.projectFolderPath
    ? await ensureProjectFolder(req.body.projectFolderPath)
    : await getActiveOrDefaultProject();
  const activeEnv = project.environments.find((e) => e.id === project.activeEnvironmentId);
  const col = project.collections.find((c) => c.id === req.body.collectionId);
  const colEnv = col?.environments?.find((e) => e.id === col.activeEnvironmentId);
  const vars = buildVariableMap(
    config.globalVariables,
    [...(project.variables ?? []), ...(activeEnv?.variables ?? [])],
    [...(col?.variables ?? []), ...(colEnv?.variables ?? [])]
  );
  const { runRaceBarrierTest } = await import('./fuzzRunner.js');
  return runRaceBarrierTest({
    request: req.body.request,
    vars,
    settings: project.settings,
    inheritedAuth: col?.auth ?? project.auth,
    appSettings: config.settings,
    folderPath: project.folderPath,
    concurrency: req.body.concurrency,
  });
});

app.post<{
  Body: {
    projectFolderPath?: string;
    collectionId?: string;
    request: ExecuteRequestPayload['request'];
  };
}>('/api/fuzz/security', async (req) => {
  const config = await getGlobalConfig();
  const project = req.body.projectFolderPath
    ? await ensureProjectFolder(req.body.projectFolderPath)
    : await getActiveOrDefaultProject();
  const activeEnv = project.environments.find((e) => e.id === project.activeEnvironmentId);
  const col = project.collections.find((c) => c.id === req.body.collectionId);
  const colEnv = col?.environments?.find((e) => e.id === col.activeEnvironmentId);
  const vars = buildVariableMap(
    config.globalVariables,
    [...(project.variables ?? []), ...(activeEnv?.variables ?? [])],
    [...(col?.variables ?? []), ...(colEnv?.variables ?? [])]
  );
  const { runSecurityFuzzProbe } = await import('./fuzzRunner.js');
  return runSecurityFuzzProbe({
    request: req.body.request,
    vars,
    settings: project.settings,
    inheritedAuth: col?.auth ?? project.auth,
    appSettings: config.settings,
    folderPath: project.folderPath,
  });
});

type BuiltinMcpTransport = import('@modelcontextprotocol/sdk/server/streamableHttp.js').StreamableHTTPServerTransport;
const mcpServerTransports = new Map<string, BuiltinMcpTransport>();
let builtinMcpRunning = false;

async function stopBuiltinMcp() {
  builtinMcpRunning = false;
  const transports = Array.from(mcpServerTransports.values());
  mcpServerTransports.clear();
  await Promise.allSettled(transports.map((t) => t.close()));
}

app.get('/api/mcp/builtin/status', async () => {
  return { running: builtinMcpRunning, activeSessions: mcpServerTransports.size };
});

app.post('/api/mcp/builtin/start', async () => {
  builtinMcpRunning = true;
  return { running: true, activeSessions: mcpServerTransports.size };
});

app.post('/api/mcp/builtin/stop', async () => {
  await stopBuiltinMcp();
  return { running: false, activeSessions: 0 };
});

app.all('/mcp', async (req, reply) => {
  if (!builtinMcpRunning) {
    return reply.code(503).send({
      error: 'Built-in MCP server is stopped. Start it from MCP Studio to accept connections.',
    });
  }
  const sessionId = req.headers['mcp-session-id'] as string | undefined;
  let transport = sessionId ? mcpServerTransports.get(sessionId) : undefined;
  if (!transport) {
    const [{ StreamableHTTPServerTransport }, { createDevForgeMcpServer }] = await Promise.all([
      import('@modelcontextprotocol/sdk/server/streamableHttp.js'),
      import('./devForgeMcpServer.js'),
    ]);
    transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: () => randomUUID(),
      onsessioninitialized: (sid) => {
        if (transport) mcpServerTransports.set(sid, transport);
      },
    });
    transport.onclose = () => {
      const sid = transport?.sessionId;
      if (sid) mcpServerTransports.delete(sid);
    };
    const mcpServer = createDevForgeMcpServer();
    await mcpServer.connect(transport);
  }
  reply.hijack();
  await transport.handleRequest(req.raw, reply.raw, req.body);
});

// ============================================================================
// Global Console, GraphQL Introspection, gRPC & Scheduled Monitors
// ============================================================================

app.get('/api/console', async () => ({ logs: getConsoleLogs() }));

app.delete('/api/console', async () => {
  clearConsoleLogs();
  return { ok: true };
});

app.post<{ Body: { folderPath?: string; url: string; headers?: KeyValuePair[] } }>(
  '/api/graphql/introspect',
  async (req, reply) => {
    try {
      const vars = await resolveProjectVars(req.body.folderPath);
      const { interpolateString } = await import('./variables.js');
      const targetUrl = interpolateString(req.body.url.trim(), vars);
      const hdrs: Record<string, string> = { 'Content-Type': 'application/json' };
      for (const h of req.body.headers ?? []) {
        if (h.enabled && h.key.trim()) {
          hdrs[interpolateString(h.key.trim(), vars)] = interpolateString(h.value, vars);
        }
      }
      const query = `{ __schema { queryType { name } mutationType { name } types { name kind fields { name args { name } } } } }`;
      const res = await undiciFetch(targetUrl, {
        method: 'POST',
        headers: hdrs,
        body: JSON.stringify({ query }),
      });
      const json = (await res.json()) as {
        data?: {
          __schema?: {
            queryType?: { name: string };
            mutationType?: { name: string };
            types?: Array<{
              name: string;
              kind: string;
              fields?: Array<{ name: string; args?: Array<{ name: string }> }>;
            }>;
          };
        };
        errors?: Array<{ message: string }>;
      };
      if (json.errors?.length) {
        return reply.code(400).send({ error: json.errors[0].message });
      }
      const schema = json.data?.__schema;
      const types = (schema?.types ?? []).filter((t) => !t.name.startsWith('__'));
      const queryType = types.find((t) => t.name === schema?.queryType?.name);
      const mutationType = types.find((t) => t.name === schema?.mutationType?.name);
      return {
        queries: queryType?.fields ?? [],
        mutations: mutationType?.fields ?? [],
        types: types.map((t) => ({ name: t.name, kind: t.kind, fieldCount: t.fields?.length ?? 0 })),
      };
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : 'GraphQL introspection failed',
      });
    }
  }
);

app.post<{ Body: { protoContent?: string; protoPath?: string } }>(
  '/api/grpc/inspect',
  async (req, reply) => {
    try {
      const { inspectProto } = await import('./grpcManager.js');
      const services = await inspectProto(req.body);
      return { services };
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : 'Failed to parse .proto',
      });
    }
  }
);

app.post<{
  Body: {
    target: string;
    serviceFullName: string;
    methodName: string;
    payloadJson: string;
    metadata?: KeyValuePair[];
    useTls?: boolean;
    protoContent?: string;
    protoPath?: string;
  };
}>('/api/grpc/invoke', async (req, reply) => {
  emitRealtime({
    channel: 'grpc',
    timestamp: new Date().toISOString(),
    phase: 'start',
    service: req.body.serviceFullName,
    method: req.body.methodName,
  });
  try {
    const { invokeGrpcUnary } = await import('./grpcManager.js');
    const out = await invokeGrpcUnary(req.body);
    pushConsoleLog(
      'grpc',
      'info',
      `gRPC ${req.body.serviceFullName}/${req.body.methodName} (${out.durationMs}ms)`
    );
    emitRealtime({
      channel: 'grpc',
      timestamp: new Date().toISOString(),
      phase: 'done',
      service: req.body.serviceFullName,
      method: req.body.methodName,
      durationMs: out.durationMs,
    });
    return out;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'gRPC invocation failed';
    pushConsoleLog('grpc', 'error', msg);
    emitRealtime({
      channel: 'grpc',
      timestamp: new Date().toISOString(),
      phase: 'error',
      service: req.body.serviceFullName,
      method: req.body.methodName,
      error: msg,
    });
    return reply.code(400).send({ error: msg });
  }
});

app.get<{ Querystring: { folderPath: string } }>('/api/monitors', async (req) => {
  const { getMonitorRuns, getMonitors } = await import('./monitorManager.js');
  return {
    monitors: await getMonitors(req.query.folderPath),
    runs: getMonitorRuns(),
  };
});

app.put<{ Body: { folderPath: string; monitors: MonitorConfig[] } }>(
  '/api/monitors',
  async (req) => {
    const { saveMonitors } = await import('./monitorManager.js');
    return {
      monitors: await saveMonitors(req.body.folderPath, req.body.monitors),
    };
  }
);

app.post<{ Body: { folderPath: string; monitor: MonitorConfig } }>(
  '/api/monitors/run',
  async (req) => {
    const { executeMonitorOnce, getMonitorRuns } = await import('./monitorManager.js');
    const record = await executeMonitorOnce(req.body.folderPath, req.body.monitor);
    return { record, runs: getMonitorRuns() };
  }
);

app.get('/api/monitors/runs', async () => {
  const { getMonitorRuns } = await import('./monitorManager.js');
  return { runs: getMonitorRuns() };
});

app.get<{ Querystring: { since?: string; channels?: string } }>(
  '/api/realtime/poll',
  async (req) => {
    const since = Number(req.query.since ?? 0) || 0;
    const rawChannels = (req.query.channels ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean) as Array<import('../shared/types.js').RealtimeChannel>;
    const channelSet = rawChannels.length > 0 ? new Set(rawChannels) : undefined;
    return pollRealtimeEvents(since, channelSet);
  }
);

app.get('/api/realtime/status', async () => {
  return {
    liveActive: isRealtimeBusActive(),
    clientCount: getRealtimeClientCount(),
    latestSeq: getLatestRealtimeSeq(),
  };
});

app.post('/api/realtime/start', async () => {
  initRealtimeBus(app.server);
  return {
    liveActive: true,
    clientCount: getRealtimeClientCount(),
    latestSeq: getLatestRealtimeSeq(),
  };
});

app.post('/api/realtime/stop', async () => {
  closeRealtimeBus();
  return {
    liveActive: false,
    clientCount: 0,
    latestSeq: getLatestRealtimeSeq(),
  };
});

function findAvailablePort(startPort: number): Promise<number> {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', () => resolve(findAvailablePort(startPort + 1)));
    srv.listen(startPort, '127.0.0.1', () => {
      srv.close(() => resolve(startPort));
    });
  });
}

function openBrowserUrl(url: string): void {
  if (process.env.DEV_FORGE_NO_OPEN === '1') return;
  if (process.platform === 'win32') {
    exec(`start "" "${url}"`);
  } else if (process.platform === 'darwin') {
    exec(`open "${url}"`);
  } else {
    exec(`xdg-open "${url}"`);
  }
}

async function startServer() {
  if (await maybeRunCli()) return;

  // Serve embedded single-file HTML if bundled, otherwise serve dist/client
  if (typeof __DEV_FORGE_EMBEDDED_HTML__ === 'string' && __DEV_FORGE_EMBEDDED_HTML__.length > 0) {
    app.get('/', async (_req, reply) => {
      return reply.type('text/html; charset=utf-8').send(__DEV_FORGE_EMBEDDED_HTML__);
    });
    app.setNotFoundHandler(async (req, reply) => {
      if (req.url.startsWith('/api')) {
        return reply.code(404).send({ error: 'Not found' });
      }
      return reply.type('text/html; charset=utf-8').send(__DEV_FORGE_EMBEDDED_HTML__);
    });
  } else {
    const clientDistDir = path.resolve(__dirname, '../client');
    if (existsSync(path.join(clientDistDir, 'index.html'))) {
      await app.register(fastifyStatic, {
        root: clientDistDir,
        prefix: '/',
      });
      app.setNotFoundHandler(async (req, reply) => {
        if (req.url.startsWith('/api')) {
          return reply.code(404).send({ error: 'Not found' });
        }
        return reply.sendFile('index.html');
      });
    }
  }

  try {
    const cliArgs = process.argv.slice(2);
    const portFlagIdx = cliArgs.indexOf('--port');
    const cliPort =
      portFlagIdx !== -1 && Number(cliArgs[portFlagIdx + 1]) > 0
        ? Number(cliArgs[portFlagIdx + 1])
        : undefined;
    const noOpen = cliArgs.includes('--no-open');
    const basePort = cliPort ?? PORT;
    const isBundled =
      (typeof __DEV_FORGE_EMBEDDED_HTML__ === 'string' &&
        __DEV_FORGE_EMBEDDED_HTML__.length > 0) ||
      process.env.DEVFORGE_PACKAGED === '1';
    const chosenPort =
      cliPort || process.env.PORT || !isBundled
        ? basePort
        : await findAvailablePort(basePort);
    process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
    await app.listen({ port: chosenPort, host: '127.0.0.1' });
    // Realtime WebSocket bus is started on demand (/api/realtime/start) to save VDI resources;
    // clients poll /api/realtime/poll by default.
    const appUrl = `http://127.0.0.1:${chosenPort}`;
    console.log(`DevForge server listening on ${appUrl}`);
    if (isBundled && !noOpen) {
      openBrowserUrl(appUrl);
    }

    const shutdown = async () => {
      const [{ stopAllMonitors }, { stopMockServer }, { stopProxyCapture }] = await Promise.all([
        import('./monitorManager.js'),
        import('./mockServer.js'),
        import('./proxyCapture.js'),
      ]);
      stopAllMonitors();
      await stopMockServer();
      await stopBuiltinMcp();
      await stopDummyMcpServer();
      await stopProxyCapture();
      closeRealtimeBus();
      await app.close();
      process.exit(0);
    };
    process.once('SIGINT', () => void shutdown());
    process.once('SIGTERM', () => void shutdown());
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
}

void startServer();
