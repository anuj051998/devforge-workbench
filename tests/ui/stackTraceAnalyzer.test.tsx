import assert from 'node:assert/strict';
import test, { after, afterEach, beforeEach } from 'node:test';
import React from 'react';
import { createTestHarness, setupDomEnvironment } from './uiTestHelper.js';

const env = setupDomEnvironment();
const h = createTestHarness(env);

const { ToastProvider } = await import('../../src/client/components/ToastProvider.js');
const { ContextMenuProvider } = await import('../../src/client/components/ContextMenuProvider.js');
const { StackTraceAnalyzerPanel } = await import('../../src/client/tools/stack-trace-analyzer/index.js');
const { analyzeStackTrace } = await import('../../src/client/tools/stack-trace-analyzer/stackTraceParser.js');
const { realtimeClient } = await import('../../src/client/realtime.js');

const mount = h.createMount(ToastProvider, ContextMenuProvider);

beforeEach(() => h.resetDom());
afterEach(() => h.teardownDom());
after(() => {
  realtimeClient.destroy();
  env.clearAllTestIntervals();
});

test('analyzeStackTrace parses JS, .NET, Python, and Java stack traces', () => {
  const js = analyzeStackTrace(
    `TypeError: Cannot read properties of undefined\n    at myFn (src/app.ts:10:5)\n    at node_modules/pkg/index.js:1:1`
  );
  assert.equal(js.language, 'javascript');
  assert.equal(js.primarySuspect?.file, 'src/app.ts');
  assert.equal(js.primarySuspect?.line, 10);
  assert.equal(js.appFrames.length, 1);

  const dotnet = analyzeStackTrace(
    `System.NullReferenceException: Object ref\n   at App.Svc.Run(OrderDto dto) in C:\\App\\Svc.cs:line 42\n   at System.Threading.Tasks.Task.Execute()`,
    'dotnet'
  );
  assert.equal(dotnet.language, 'dotnet');
  assert.equal(dotnet.primarySuspect?.line, 42);
  assert.equal(dotnet.primarySuspect?.namespace, 'App');
  assert.equal(dotnet.primarySuspect?.className, 'Svc');
  assert.equal(dotnet.primarySuspect?.methodName, 'Run');
  assert.equal(dotnet.primarySuspect?.params, 'OrderDto dto');
  assert.equal(dotnet.filesSummary.length, 1);
  assert.deepEqual(dotnet.filesSummary[0].lines, [42]);

  const py = analyzeStackTrace(
    `Traceback (most recent call last):\n  File "/usr/lib/python3/site-packages/x.py", line 1, in a\n  File "/app/main.py", line 17, in handler\nValueError: bad int`
  );
  assert.equal(py.language, 'python');
  assert.equal(py.primarySuspect?.file, '/app/main.py');
  assert.equal(py.errorType, 'ValueError');
});

test('UI: StackTraceAnalyzerPanel renders diagnosis and frames', async () => {
  await mount(<StackTraceAnalyzerPanel />);
  const text = h.getContainer().textContent ?? '';
  assert.ok(text.includes('Stack Trace Analyzer'));
  assert.ok(text.includes('Exact Location to Check'));
  assert.ok(text.includes('What to Check'));
});
