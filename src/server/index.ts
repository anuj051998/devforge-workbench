import { exec } from 'node:child_process';
import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fastifyStatic from '@fastify/static';
import Fastify from 'fastify';
import type { Collection, Environment, KeyValuePair } from '../shared/types.js';
import { runCollection } from './collectionRunner.js';
import { registerLocalOriginGuard } from './localGuard.js';
import { registerControllers } from './controllers/index.js';
import { stopBuiltinMcp } from './controllers/McpController.js';
import { stopDummyMcpServer } from './dummyMcpServer.js';
import { HttpError } from './errors/HttpError.js';
import { parsePostmanCollection, parsePostmanEnvironment } from './importers.js';
import { closeRealtimeBus } from './realtimeBus.js';
import { closeAllRepositories } from './repository/index.js';
import { projectService } from './services/ProjectService.js';
import { buildVariableMap } from './variables.js';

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
    await projectService.ensureProjectFolder(dataFolder, projectName);
    await projectService.rememberFolder(dataFolder, projectName);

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
    console.log(
      wroteLauncher ? '  node devforge.cjs start' : '  npx devforge-workbench start'
    );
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
    console.error(
      'Usage: DevForgeWorkbench run <collection.json> [-e <environment.json>] [-n <iterations>]'
    );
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
    bail,
  });

  console.log(`\nDevForge-Workbench CLI Runner — ${result.collectionName}`);
  console.log(
    `Requests: ${result.totalRequests} | Tests: ${result.passedTests}/${result.totalTests} passed | Duration: ${result.durationMs}ms\n`
  );
  for (const item of result.items) {
    const badge = item.status >= 200 && item.status < 400 ? 'OK' : 'ERR';
    console.log(
      `  [${badge} ${item.status}] ${item.method} ${item.name} (${item.durationMs}ms)`
    );
    for (const t of item.tests) {
      console.log(
        `     ${t.passed ? 'PASS' : 'FAIL'} ${t.name}${t.error ? ` — ${t.error}` : ''}`
      );
    }
  }

  const esc = (s: string) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  if (jsonOutPath) {
    await fs.writeFile(
      path.resolve(jsonOutPath),
      JSON.stringify(result, null, 2),
      'utf8'
    );
    console.log(`Wrote JSON report: ${jsonOutPath}`);
  }
  if (junitPath) {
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
          `<tr><td>#${i.iteration}</td><td>${esc(i.method)}</td><td>${esc(i.name)}</td><td>${esc(String(i.status || 'ERR'))}</td><td>${i.durationMs}ms</td><td>${i.tests.filter((t) => t.passed).length}/${i.tests.length}</td></tr>`
      )
      .join('');
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(result.collectionName)} Report</title><style>body{font-family:system-ui,sans-serif;background:#09090b;color:#f4f4f5;padding:24px}table{width:100%;border-collapse:collapse;margin-top:16px}th,td{border:1px solid #27272a;padding:8px;text-align:left;font-size:13px}th{background:#18181b}</style></head><body><h1>${esc(result.collectionName)}</h1><p>Requests: ${result.totalRequests} | Tests: ${result.passedTests}/${result.totalTests} passed | Duration: ${result.durationMs}ms</p><table><thead><tr><th>Iter</th><th>Method</th><th>Name</th><th>Status</th><th>Duration</th><th>Tests</th></tr></thead><tbody>${rows}</tbody></table></body></html>`;
    await fs.writeFile(path.resolve(htmlPath), html, 'utf8');
    console.log(`Wrote HTML report: ${htmlPath}`);
  }

  const hasErrors =
    result.failedTests > 0 ||
    result.items.some((i) => i.status === 0 || Boolean(i.error)) ||
    (bail && result.items.some((i) => i.status >= 400));
  process.exit(hasErrors ? 1 : 0);
}

const __dirname =
  typeof __DEV_FORGE_EMBEDDED_HTML__ === 'string' &&
  __DEV_FORGE_EMBEDDED_HTML__.length > 0
    ? process.cwd()
    : path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 4310);

const app = Fastify({ logger: false, bodyLimit: 25 * 1024 * 1024 });
registerLocalOriginGuard(app);
app.setErrorHandler((err, _req, reply) => {
  if (err instanceof HttpError) {
    return reply.code(err.statusCode).send({ error: err.message });
  }
  const msg = err instanceof Error ? err.message : 'Internal server error';
  const statusCode =
    typeof (err as { statusCode?: unknown })?.statusCode === 'number'
      ? (err as { statusCode: number }).statusCode
      : 400;
  return reply.code(statusCode).send({ error: msg });
});
registerControllers(app);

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

  if (
    typeof __DEV_FORGE_EMBEDDED_HTML__ === 'string' &&
    __DEV_FORGE_EMBEDDED_HTML__.length > 0
  ) {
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
    const appUrl = `http://127.0.0.1:${chosenPort}`;
    console.log(`DevForge server listening on ${appUrl}`);
    if (isBundled && !noOpen) {
      openBrowserUrl(appUrl);
    }

    const shutdown = async () => {
      const [{ stopAllMonitors }, { stopMockServer }, { stopProxyCapture }, { smtpCatcherService }] =
        await Promise.all([
          import('./monitorManager.js'),
          import('./mockServer.js'),
          import('./proxyCapture.js'),
          import('./services/SmtpCatcherService.js'),
        ]);
      stopAllMonitors();
      await stopMockServer();
      await stopBuiltinMcp();
      await stopDummyMcpServer();
      await stopProxyCapture();
      await smtpCatcherService.stop();
      closeRealtimeBus();
      await app.close();
      closeAllRepositories();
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
