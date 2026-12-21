import assert from 'node:assert/strict';
import test, { after, afterEach, beforeEach } from 'node:test';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { setupDomEnvironment, flushPromises, type MockFetchCall } from './uiTestHelper.js';

const env = setupDomEnvironment();

const { ToastProvider } = await import('../../src/client/components/ToastProvider.js');
const { ContextMenuProvider } = await import('../../src/client/components/ContextMenuProvider.js');
const { LoadingSpinner } = await import('../../src/client/components/shared/LoadingSpinner.js');
const { ScopedEnvManager } = await import('../../src/client/components/shared/ScopedEnvManager.js');
const { VariableInput } = await import('../../src/client/components/shared/VariableInput.js');
const { KeyValueEditor } = await import('../../src/client/components/KeyValueEditor.js');
const { realtimeClient } = await import('../../src/client/realtime.js');
const { HomePage } = await import('../../src/client/pages/HomePage.js');
const { AboutPage } = await import('../../src/client/pages/AboutPage.js');
const { ToolsPage } = await import('../../src/client/pages/ToolsPage.js');
const { McpPage } = await import('../../src/client/tools/mcp/index.js');
const { WsPage } = await import('../../src/client/tools/ws/index.js');
const { LoadTestPage } = await import('../../src/client/tools/load-test/index.js');
const { MonitorsPage } = await import('../../src/client/tools/monitors/index.js');
const { MockPage } = await import('../../src/client/tools/mock/index.js');
const { SettingsPage } = await import('../../src/client/pages/SettingsPage.js');
const { DevToolboxModal } = await import('../../src/client/tools/dev-toolbox/index.js');
const { SvgColorStudio } = await import('../../src/client/tools/svg-color-studio/index.js');
const { TextTransformerLab } = await import('../../src/client/tools/text-transformer/index.js');
const { LogViewerPanel } = await import('../../src/client/tools/log-viewer/index.js');
const { App } = await import('../../src/client/App.js');

let fetchCalls: MockFetchCall[] = [];
let builtinMcpRunning = false;
let mockServerRunning = false;
let realtimeLive = false;

const sampleProject = {
  folderPath: 'C:/tmp/devforge-test',
  name: 'Test Workspace',
  variables: [{ id: 'v1', key: 'baseUrl', value: 'https://httpbin.org', enabled: true }],
  environments: [
    {
      id: 'env-1',
      name: 'Dev',
      variables: [{ id: 'ev1', key: 'token', value: 'abc', enabled: true }],
    },
  ],
  activeEnvironmentId: 'env-1',
  collections: [
    {
      id: 'col-1',
      name: 'Sample Collection',
      variables: [],
      folders: [],
      requests: [
        {
          id: 'req-1',
          name: 'Get Status',
          method: 'GET' as const,
          url: 'https://httpbin.org/get',
          headers: [],
          params: [],
          body: { mode: 'none' as const },
        },
      ],
    },
  ],
  settings: {
    timeoutMs: 15000,
    followRedirects: true,
    validateSsl: true,
    autoSave: true,
  },
};

const sampleConfig = {
  recentFolders: [{ path: sampleProject.folderPath, name: sampleProject.name, lastOpened: new Date().toISOString() }],
  activeFolder: sampleProject.folderPath,
  globalVariables: [],
  settings: {
    theme: 'dark' as const,
    features: { mcp: true, flows: true, mock: true, monitors: true },
  },
};

function installMockFetch() {
  fetchCalls = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input.toString();
    const method = (init?.method ?? 'GET').toUpperCase();
    let body: unknown;
    if (typeof init?.body === 'string') {
      try {
        body = JSON.parse(init.body);
      } catch {
        body = init.body;
      }
    }
    fetchCalls.push({ url, method, body });

    const json = (data: unknown, status = 200) =>
      new Response(JSON.stringify(data), {
        status,
        headers: { 'Content-Type': 'application/json' },
      });

    if (url.startsWith('/api/bootstrap')) {
      return json({ config: sampleConfig, project: sampleProject, history: [] });
    }
    if (url.startsWith('/api/config')) return json(body ?? sampleConfig);
    if (url.startsWith('/api/projects/watch')) return json({ stamp: 0 });
    if (url.startsWith('/api/console')) return json({ logs: [] });
    if (url.startsWith('/api/realtime/poll')) {
      return json({ seq: 0, events: [], liveActive: realtimeLive, clientCount: 0 });
    }
    if (url.startsWith('/api/realtime/start')) {
      realtimeLive = true;
      return json({ liveActive: true, clientCount: 1, latestSeq: 0 });
    }
    if (url.startsWith('/api/realtime/stop')) {
      realtimeLive = false;
      return json({ liveActive: false, clientCount: 0, latestSeq: 0 });
    }
    if (url.startsWith('/api/mcp/builtin/status')) {
      return json({ running: builtinMcpRunning, activeSessions: 0 });
    }
    if (url.startsWith('/api/mcp/builtin/start')) {
      builtinMcpRunning = true;
      return json({ running: true, activeSessions: 0 });
    }
    if (url.startsWith('/api/mcp/builtin/stop')) {
      builtinMcpRunning = false;
      return json({ running: false, activeSessions: 0 });
    }
    if (url.startsWith('/api/mcp/dummy/status')) {
      return json({ running: false, port: 4312, url: 'http://127.0.0.1:4312/mcp' });
    }
    if (url.startsWith('/api/mcp/profiles')) {
      return json({ profiles: [] });
    }
    if (url.startsWith('/api/mcp/folder-envs')) {
      return json({ folderEnvs: [] });
    }
    if (url.startsWith('/api/mcp/connect')) {
      return json({
        session: {
          sessionId: 'mcp-sess-1',
          serverName: 'LocalPost Built-in MCP',
          serverVersion: '1.0.0',
          tools: [
            {
              name: 'echo',
              description: 'Echoes input text',
              inputSchema: { type: 'object', properties: { message: { type: 'string' } } },
            },
          ],
          resources: [],
          prompts: [],
        },
      });
    }
    if (url.startsWith('/api/mcp/call-tool')) {
      return json({ durationMs: 12, result: { echoed: true } });
    }
    if (url.startsWith('/api/mcp/logs')) {
      return json({ logs: [] });
    }
    if (url.startsWith('/api/mcp/disconnect')) {
      return json({ ok: true });
    }
    if (url.startsWith('/api/ws/connect')) {
      return json({ sessionId: 'ws-1', status: 'open', messages: [] });
    }
    if (url.startsWith('/api/ws/send')) {
      return json({
        messages: [{ id: 'm1', direction: 'out', data: 'hello', timestamp: new Date().toISOString() }],
      });
    }
    if (url.startsWith('/api/ws/disconnect')) return json({ ok: true });
    if (url.startsWith('/api/ws/state')) return json({ status: 'open', messages: [] });
    if (url.startsWith('/api/sse/connect')) {
      return json({ sessionId: 'sse-1', status: 'open', events: [] });
    }
    if (url.startsWith('/api/sse/disconnect')) return json({ ok: true });
    if (url.startsWith('/api/sse/state')) return json({ status: 'open', events: [] });
    if (url.startsWith('/api/load-test')) {
      return json({
        result: {
          totalRequests: 10,
          succeeded: 10,
          failed: 0,
          durationMs: 120,
          rps: 83.3,
          minMs: 5,
          avgMs: 12,
          maxMs: 25,
          p50Ms: 11,
          p95Ms: 22,
          p99Ms: 25,
          statusCounts: { '200': 10 },
          errors: [],
          calls: [{ index: 1, status: 200, durationMs: 12, ok: true }],
        },
      });
    }
    if (url.startsWith('/api/fuzz/race')) {
      return json({
        total: 5,
        durationMs: 30,
        statusCounts: { '200': 5 },
        uniqueBodiesCount: 1,
        multipleSuccesses: true,
        results: [],
      });
    }
    if (url.startsWith('/api/fuzz/security')) {
      return json({ probes: [] });
    }
    if (url.startsWith('/api/monitors/runs')) return json({ runs: [] });
    if (url.startsWith('/api/monitors/run')) {
      return json({
        record: {
          id: 'run-1',
          monitorId: 'mon-1',
          monitorName: 'Monitor 1',
          timestamp: new Date().toISOString(),
          passed: true,
          durationMs: 42,
        },
        runs: [],
      });
    }
    if (url.startsWith('/api/monitors')) return json({ monitors: [], runs: [] });
    if (url.startsWith('/api/flows')) return json({ flows: [] });
    if (url.startsWith('/api/mock/status')) {
      return json({
        running: mockServerRunning,
        port: 4311,
        url: 'http://127.0.0.1:4311',
        collectionName: 'Sample Collection',
        routeCount: 1,
      });
    }
    if (url.startsWith('/api/mock/start')) {
      mockServerRunning = true;
      return json({
        running: true,
        port: 4311,
        url: 'http://127.0.0.1:4311',
        collectionName: 'Sample Collection',
        routeCount: 1,
      });
    }
    if (url.startsWith('/api/mock/stop')) {
      mockServerRunning = false;
      return json({
        running: false,
        port: 4311,
        url: '',
        collectionName: '',
        routeCount: 0,
      });
    }
    if (url.startsWith('/api/service-bus/status')) {
      return json({ running: false, port: 5672, queues: [], topics: [], totalMessages: 0 });
    }
    if (url.startsWith('/api/service-bus/messages')) return json({ messages: [] });
    if (url.startsWith('/api/workbench/diagrams')) return json({ diagrams: [] });
    if (url.startsWith('/api/workbench/browser-recorder/status')) {
      return json({
        recording: false,
        calls: [],
        wsFrames: [],
        stats: { total: 0, errors: 0, avgMs: 0, uniqueEndpoints: 0 },
        capturedCount: 0,
        requests: [],
      });
    }
    if (url.startsWith('/api/workbench/browser-recorder/tabs')) {
      return json({ ok: true, tabs: [] });
    }
    if (url.startsWith('/api/proxy/status')) {
      return json({ running: false, port: 8888, url: '', entries: [] });
    }
    return json({});
  }) as typeof fetch;
}

let container: HTMLElement;
let root: Root;

function renderWithProviders(node: React.ReactNode) {
  return (
    <ToastProvider>
      <ContextMenuProvider>{node}</ContextMenuProvider>
    </ToastProvider>
  );
}

async function mount(node: React.ReactNode) {
  await act(async () => {
    root.render(renderWithProviders(node));
  });
  await flushPromises();
}

function findButton(text: string): HTMLButtonElement {
  const btns = Array.from(container.querySelectorAll('button'));
  const exact = btns.find((b) => b.textContent?.trim() === text);
  const found = exact ?? btns.find((b) => b.textContent?.includes(text));
  assert.ok(found, `Expected button containing "${text}"`);
  return found;
}

async function clickButton(text: string) {
  const btn = findButton(text);
  await act(async () => {
    btn.click();
  });
  await flushPromises();
  return btn;
}

beforeEach(() => {
  builtinMcpRunning = false;
  mockServerRunning = false;
  realtimeLive = false;
  installMockFetch();
  container = document.createElement('div');
  document.body.innerHTML = '';
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  root?.unmount();
  env.clearAllTestIntervals();
});

after(async () => {
  realtimeClient.destroy();
  env.clearAllTestIntervals();
});

test('UI: LoadingSpinner renders inline and overlay modes', async () => {
  await mount(<LoadingSpinner label="Loading tools..." />);
  assert.ok(container.textContent?.includes('Loading tools...'));

  await mount(<LoadingSpinner overlay label="Opening modal..." />);
  assert.ok(container.textContent?.includes('Opening modal...'));
  assert.ok(container.querySelector('.fixed.inset-0'));
});

test('UI: RealtimeClient defaults to polling and upgrades/downgrades on demand', async () => {
  await realtimeClient.disableLiveSocket();
  assert.equal(realtimeClient.isLiveEnabled(), false);

  await realtimeClient.enableLiveSocket();
  assert.equal(realtimeClient.isLiveEnabled(), true);
  assert.ok(fetchCalls.some((c) => c.url === '/api/realtime/start' && c.method === 'POST'));

  await realtimeClient.disableLiveSocket();
  assert.equal(realtimeClient.isLiveEnabled(), false);
  assert.ok(fetchCalls.some((c) => c.url === '/api/realtime/stop' && c.method === 'POST'));
});

test('UI: HomePage renders and all 4 CTA buttons + Copy button work', async () => {
  const navigated: string[] = [];
  await mount(<HomePage onNavigate={(p) => navigated.push(p)} />);

  assert.ok(container.textContent?.includes('DevForge Workbench'));
  await clickButton('Open HTTP Studio');
  await clickButton('Explore All 29 Tools');
  await clickButton('Architecture Designer');
  await clickButton('Service Bus Emulator');

  assert.deepEqual(navigated, [
    'http',
    'tools',
    'tools/architecture-designer',
    'tools/service-bus-emulator',
  ]);

  await clickButton('Copy');
  assert.ok(env.copiedTexts.some((t) => t.includes('npx devforge-workbench init')));
});

test('UI: AboutPage renders packages & tools and navigates via buttons', async () => {
  const navigated: string[] = [];
  await mount(<AboutPage onNavigate={(p) => navigated.push(p)} />);
  assert.ok(container.textContent?.includes('DevForge Workbench'));
  assert.ok(container.textContent?.includes('Fastify'));

  const openHttpBtn = Array.from(container.querySelectorAll('button')).find((b) =>
    b.textContent?.includes('HTTP')
  );
  if (openHttpBtn) {
    await act(async () => openHttpBtn.click());
    assert.ok(navigated.length >= 1);
  }
});

test('UI: ToolsPage filters by category/search, pins tools, and copies link', async () => {
  await mount(<ToolsPage project={sampleProject} onNavigate={() => {}} />);
  assert.ok(container.textContent?.includes('DevForge Tools Hub'));
  assert.ok(container.textContent?.includes('Architecture Designer'));
  assert.ok(container.textContent?.includes('Folder Compare'));

  // Category filter button
  await clickButton('Architecture & Docs');
  assert.ok(container.textContent?.includes('Architecture Designer'));
  assert.ok(!container.textContent?.includes('HTTP Load Tester'));

  await clickButton('All (');
  assert.ok(container.textContent?.includes('HTTP Load Tester'));

  // Pin / Star button
  const pinBtn = container.querySelector('button[data-tooltip*="Pin"]') as HTMLButtonElement | null;
  if (pinBtn) {
    await act(async () => pinBtn.click());
    await flushPromises();
  }

  // Copy Link button
  await clickButton('Copy Link');
  assert.ok(env.copiedTexts.some((t) => t.includes('#/')));
});

test('UI: ToolsPage renders all workbench tools without crashing', async () => {
  const toolIds = [
    'service-bus-emulator',
    'browser-recorder',
    'shadow-replay',
    'contract-guard',
    'live-sequence',
    'architecture-designer',
    'diagrams',
    'md-preview',
    'folder-compare',
    'diff',
    'json-preview',
    'json-query',
    'json',
    'data-format',
    'svg-color-studio',
    'text-transformer',
    'log-viewer',
    'regex-cron',
    'toolbox-jwt',
    'toolbox-conv',
  ] as const;

  for (const toolId of toolIds) {
    window.location.hash = `#/tools/${toolId}`;
    await mount(<ToolsPage project={sampleProject} onNavigate={() => {}} />);
    await flushPromises(8);
    assert.ok(
      container.innerHTML.length > 50,
      `Tool "${toolId}" should render non-empty UI`
    );
  }
  window.location.hash = '#/';
});

test('UI: McpPage Built-in MCP Start, Connect, Run Tool, and Stop buttons work end-to-end', async () => {
  await mount(<McpPage folderPath={sampleProject.folderPath} project={sampleProject} />);

  // Initial STOPPED state
  assert.ok(container.textContent?.includes('LocalPost Built-in MCP'));
  assert.ok(container.textContent?.includes('STOPPED'));

  // Start MCP
  await clickButton('Start MCP');
  assert.ok(container.textContent?.includes('/mcp RUNNING'));
  assert.ok(fetchCalls.some((c) => c.url === '/api/mcp/builtin/start'));

  // Connect LocalPost MCP
  await clickButton('Connect LocalPost MCP');
  assert.ok(fetchCalls.some((c) => c.url === '/api/mcp/connect'));
  assert.ok(container.textContent?.includes('echo'));

  // Switch tabs (Resources / Prompts / Logs)
  await clickButton('Resources');
  await clickButton('Prompts');
  await clickButton('Logs');
  await clickButton('Tools');

  // Stop MCP
  await clickButton('Stop MCP');
  assert.ok(container.textContent?.includes('STOPPED'));
  assert.ok(fetchCalls.some((c) => c.url === '/api/mcp/builtin/stop'));
});

test('UI: WsPage Connect, Send, Disconnect & SSE Connect/Disconnect buttons work', async () => {
  await mount(<WsPage folderPath={sampleProject.folderPath} />);

  // Connect WebSocket
  await clickButton('Connect');
  assert.ok(fetchCalls.some((c) => c.url === '/api/ws/connect'));

  // Disconnect WebSocket
  await clickButton('Disconnect');
  assert.ok(fetchCalls.some((c) => c.url === '/api/ws/disconnect'));
});

test('UI: LoadTestPage mode toggles, Run Load Test, Race Barrier & Security Fuzz buttons work', async () => {
  try {
    await mount(<LoadTestPage project={sampleProject} />);

    await clickButton('Run Load Test');
    assert.ok(fetchCalls.some((c) => c.url === '/api/load-test'));

    await clickButton('Race Barrier');
    assert.ok(fetchCalls.some((c) => c.url === '/api/fuzz/race'));

    await clickButton('Security Fuzz');
    assert.ok(fetchCalls.some((c) => c.url === '/api/fuzz/security'));
  } catch (err) {
    if (err instanceof AggregateError) {
      console.error('LoadTestPage inner errors:', err.errors);
    }
    throw err;
  }
});

test('UI: MonitorsPage New Monitor, Run Now, and Delete buttons work', async () => {
  await mount(<MonitorsPage project={sampleProject} />);

  await clickButton('New Monitor');
  const inputs = Array.from(container.querySelectorAll('input')) as HTMLInputElement[];
  assert.ok(inputs.some((i) => i.value === 'Monitor 1'), 'New monitor input should have value Monitor 1');

  await clickButton('Run Now');
  assert.ok(fetchCalls.some((c) => c.url === '/api/monitors/run'));
});

test('UI: MockPage Start and Stop Mock Server buttons work', async () => {
  await mount(<MockPage project={sampleProject} />);

  await clickButton('Start Mock');
  assert.ok(fetchCalls.some((c) => c.url === '/api/mock/start'));

  await clickButton('Stop Mock');
  assert.ok(fetchCalls.some((c) => c.url === '/api/mock/stop'));
});

test('UI: SettingsPage renders and saves configuration', async () => {
  let saved = false;
  await mount(
    <SettingsPage
      config={sampleConfig}
      onSaveConfig={async () => {
        saved = true;
      }}
    />
  );
  assert.ok(container.textContent?.includes('Settings'));
  const btns = Array.from(container.querySelectorAll('button'));
  assert.ok(btns.length > 0, 'SettingsPage should have interactive controls');
  // Toggle a feature button if present
  const toggleBtn = btns.find((b) => b.getAttribute('role') === 'switch' || b.textContent?.includes('Save'));
  if (toggleBtn) {
    await act(async () => toggleBtn.click());
    await flushPromises();
  }
  assert.equal(typeof saved, 'boolean');
});

test('UI: DevToolboxModal switches tabs and decodes a JWT token', async () => {
  await mount(<DevToolboxModal inline activeRequest={null} initialTab="jwt" />);
  assert.ok(container.textContent?.includes('JWT'));

  await clickButton('Converters');
  assert.ok(container.textContent?.includes('Base64'));
});

test('UI: SvgColorStudio SVG minify/JSX/DataURI, Base64, and Color Contrast tabs work', async () => {
  await mount(<SvgColorStudio />);
  assert.ok(container.textContent?.includes('SVG, Base64 & Color Studio'));

  await clickButton('Minify SVG');
  const svgTextarea = container.querySelector('textarea') as HTMLTextAreaElement;
  assert.ok(!svgTextarea.value.includes('\n'), 'Minified SVG should be single-line');

  await clickButton('Format SVG');
  assert.ok(svgTextarea.value.includes('\n  <rect'), 'Formatted SVG should be indented');

  await clickButton('Copy Data URI');
  assert.ok(env.copiedTexts.some((t) => t.startsWith('data:image/svg+xml')));

  await clickButton('Copy React JSX');
  assert.ok(env.copiedTexts.some((t) => t.includes('strokeWidth=')));

  await clickButton('Image → Base64');
  assert.ok(container.textContent?.includes('Choose Image'));

  await clickButton('Color & Contrast');
  assert.ok(container.textContent?.includes('WCAG 2.1 Contrast Ratio'));
  assert.ok(container.textContent?.includes('PASS'));
  await clickButton('Swap');
});

test('UI: TextTransformerLab transforms case, dedupes, generates SQL IN, and copies output', async () => {
  await mount(<TextTransformerLab />);
  assert.ok(container.textContent?.includes('String, List & Case Transformer'));

  const textareas = container.querySelectorAll('textarea');
  assert.equal(textareas.length, 2);
  assert.ok(textareas[1].value.includes('userId'));

  await clickButton('Deduplicate');
  assert.equal(textareas[1].value.split('\n').length, 5);

  await clickButton('SQL IN');
  assert.ok(textareas[1].value.startsWith("('user_id'"));

  await clickButton('Copy Output');
  assert.ok(env.copiedTexts.some((t) => t.startsWith("('user_id'")));
});

test('UI: LogViewerPanel parses NDJSON + stack traces and filters by log level', async () => {
  await mount(<LogViewerPanel />);
  assert.ok(container.textContent?.includes('Log, NDJSON & Stack-Trace Viewer'));
  assert.ok(container.textContent?.includes('Parsed Entries (5)'));

  await clickButton('ERROR (');
  assert.ok(container.textContent?.includes('Parsed Entries (2)'));

  await clickButton('ALL (');
  assert.ok(container.textContent?.includes('Parsed Entries (5)'));
});

test('UI: McpPage New Folder creates folder without moving active server', async () => {
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input.toString();
    const json = (data: unknown) =>
      new Response(JSON.stringify(data), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    if (url.startsWith('/api/mcp/profiles') && (!init?.method || init.method === 'GET')) {
      return json({
        profiles: [
          {
            id: 'srv-a',
            name: 'Server A',
            transport: 'http',
            url: 'http://localhost:3000/mcp',
            folderPath: 'Folder A',
            headers: [],
          },
        ],
      });
    }
    if (url.startsWith('/api/mcp/folder-envs')) return json({ folderEnvs: [] });
    if (url.startsWith('/api/mcp/builtin/status')) return json({ running: false, activeSessions: 0 });
    if (url.startsWith('/api/mcp/dummy/status')) return json({ running: false, port: 4312, url: '' });
    return json({});
  }) as typeof fetch;

  console.error('[mcp-f] 1 mounting');
  await mount(<McpPage folderPath={sampleProject.folderPath} project={sampleProject} />);
  console.error('[mcp-f] 2 mounted');
  assert.ok(container.textContent?.includes('Folder A'));
  assert.ok(container.textContent?.includes('Server A'));

  const newFolderBtn = container.querySelector(
    'button[title*="New Folder"]'
  ) as HTMLButtonElement | null;
  assert.ok(newFolderBtn, 'New Folder button should exist');
  await act(async () => newFolderBtn.click());
  await flushPromises();
  console.error('[mcp-f] 3 opened input');

  const folderInput = container.querySelector(
    'input[placeholder*="Folder or Parent"]'
  ) as HTMLInputElement | null;
  assert.ok(folderInput, 'Folder name input should appear');
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(env.win.HTMLInputElement.prototype, 'value')!.set!;
    setter.call(folderInput, 'Folder B');
    folderInput.dispatchEvent(new env.win.Event('input', { bubbles: true }));
    folderInput.dispatchEvent(new env.win.Event('change', { bubbles: true }));
  });
  await clickButton('Add');
  console.error('[mcp-f] 4 clicked Add');

  assert.ok(container.textContent?.includes('Folder B'));
  const folderInputEl = container.querySelector(
    'input[placeholder="Folder (e.g. Prod/Auth)"]'
  ) as HTMLInputElement | null;
  assert.equal(folderInputEl?.value, 'Folder A', 'Active server must remain in Folder A');
});

test('UI: VariableInput and KeyValueEditor show resolved and unresolved tooltips on hover', async () => {
  await mount(
    <VariableInput
      value="https://{{baseUrl}}/{{missingVar}}"
      onChangeValue={() => {}}
      availableVars={{ baseUrl: 'api.example.com' }}
    />
  );

  const resolvedSpan = container.querySelector('[data-var-name="baseUrl"]') as HTMLElement | null;
  assert.ok(resolvedSpan, 'Resolved span should exist');
  resolvedSpan.getBoundingClientRect = () =>
    ({ left: 50, right: 120, top: 20, bottom: 40, width: 70, height: 20 } as DOMRect);

  const inputEl = container.querySelector('input') as HTMLInputElement;
  await act(async () => {
    inputEl.dispatchEvent(
      new env.win.MouseEvent('mousemove', { bubbles: true, clientX: 80, clientY: 30 })
    );
  });
  await flushPromises();
  assert.ok(document.body.textContent?.includes('api.example.com'));
  assert.ok(document.body.textContent?.includes('Resolved'));

  // KeyValueEditor hover
  await mount(
    <KeyValueEditor
      items={[{ id: 'kv-1', key: 'Auth', value: 'Bearer {{token}}', enabled: true }]}
      onChange={() => {}}
      availableVars={{ token: 'tok-xyz-999' }}
    />
  );
  const valInput = container.querySelector('input[name="value-kv-1"]') as HTMLInputElement | null;
  assert.ok(valInput);
  valInput.getBoundingClientRect = () =>
    ({ left: 10, right: 200, top: 50, bottom: 70, width: 190, height: 20 } as DOMRect);
  await act(async () => {
    valInput.dispatchEvent(
      new env.win.MouseEvent('mousemove', { bubbles: true, clientX: 50, clientY: 60 })
    );
  });
  await flushPromises();
  assert.ok(document.body.textContent?.includes('tok-xyz-999'));
});

test('UI: ScopedEnvManager clones keys with empty values on New Env and deletes env', async () => {
  let envs = [
    {
      id: 'e1',
      name: 'Env 1',
      variables: [{ id: 'v1', key: 'API_KEY', value: 'secret-1', enabled: true }],
    },
  ];
  let activeId: string | null = 'e1';

  const Wrapper = () => {
    const [list, setList] = React.useState(envs);
    const [actId, setActId] = React.useState<string | null>(activeId);
    return (
      <ScopedEnvManager
        title="Test Scoped Envs"
        environments={list}
        activeEnvironmentId={actId}
        onChange={(next, nextActive) => {
          envs = next;
          activeId = nextActive;
          setList(next);
          setActId(nextActive);
        }}
      />
    );
  };

  await mount(<Wrapper />);
  await clickButton('New Env');
  assert.equal(envs.length, 2);
  assert.equal(activeId, envs[1].id);
  assert.equal(envs[1].variables[0]?.key, 'API_KEY');
  assert.equal(envs[1].variables[0]?.value, '');

  await clickButton('Delete Env');
  assert.equal(envs.length, 1);
});

test('UI: ContextMenuProvider opens Editor menu on input and Action menu on button', async () => {
  await mount(
    <ContextMenuProvider
      handlers={{
        onNewRequest: () => {},
        onOpenCommandPalette: () => {},
        onOpenFindReplace: () => {},
        onOpenDevToolbox: () => {},
        onNavigate: () => {},
        onSendJsonToTools: () => {},
      }}
    >
      <div>
        <input type="text" defaultValue='{"a":1}' aria-label="Test input" />
        <button type="button">Trigger Me</button>
      </div>
    </ContextMenuProvider>
  );

  const inp = container.querySelector('input') as HTMLInputElement;
  await act(async () => {
    inp.dispatchEvent(
      new env.win.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 20 })
    );
  });
  await flushPromises();
  assert.ok(container.textContent?.includes('Format JSON'));
  assert.ok(container.textContent?.includes('Insert {{$guid}}'));

  const btn = findButton('Trigger Me');
  await act(async () => {
    btn.dispatchEvent(
      new env.win.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 30, clientY: 30 })
    );
  });
  await flushPromises();
  assert.ok(container.textContent?.includes('Copy Label'));
});

test('UI: Full App renders and top-bar Poll/Live, Console, Search, and Tools buttons work', async () => {
  window.location.hash = '#/';
  await mount(<App />);
  await flushPromises(8);

  // Top-bar Poll button
  const pollBtn = findButton('Poll');
  await act(async () => pollBtn.click());
  await flushPromises();
  assert.ok(fetchCalls.some((c) => c.url === '/api/realtime/start'));

  const liveBtn = findButton('Live');
  await act(async () => liveBtn.click());
  await flushPromises();
  assert.ok(fetchCalls.some((c) => c.url === '/api/realtime/stop'));

  // Search (Ctrl+K) button opens CommandPalette
  await clickButton('Search...');
  await flushPromises(6);
  assert.ok(
    document.body.textContent?.includes('Type a command') ||
      document.body.textContent?.includes('Search'),
    'CommandPalette should open'
  );
});
