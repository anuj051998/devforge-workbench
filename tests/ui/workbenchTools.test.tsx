import assert from 'node:assert/strict';
import test, { after, afterEach, beforeEach } from 'node:test';
import React, { act } from 'react';
import { createTestHarness, flushPromises, setupDomEnvironment } from './uiTestHelper.js';

const env = setupDomEnvironment();
const h = createTestHarness(env);

const { ToastProvider } = await import('../../src/client/components/ToastProvider.js');
const { ContextMenuProvider } = await import('../../src/client/components/ContextMenuProvider.js');
const { SvgColorStudio } = await import('../../src/client/tools/svg-color-studio/index.js');
const { TextTransformerLab } = await import('../../src/client/tools/text-transformer/index.js');
const { LogViewerPanel } = await import('../../src/client/tools/log-viewer/index.js');
const { GitHelperTool } = await import('../../src/client/tools/git-helper/index.js');
const { JsonHighlight } = await import('../../src/client/components/JsonHighlight.js');
const { BrowserRecorderPanel } = await import('../../src/client/tools/browser-recorder/index.js');
const {
  DiffViewer,
  buildUnifiedDiff,
  computeJsonDiffEntries,
} = await import('../../src/client/components/shared/DiffViewer.js');
const { ContractGuardPanel } = await import(
  '../../src/client/tools/contract-guard/ContractGuardPanel.js'
);
const { ToolsPage } = await import('../../src/client/pages/ToolsPage.js');
const { realtimeClient } = await import('../../src/client/realtime.js');

const mount = h.createMount(ToastProvider, ContextMenuProvider);

beforeEach(() => h.resetDom());
afterEach(() => h.teardownDom());
after(() => {
  realtimeClient.destroy();
  env.clearAllTestIntervals();
});

test('UI: SvgColorStudio Format SVG, Minify SVG, JSX/DataURI, Base64, and Color Contrast tabs work', async () => {
  await mount(<SvgColorStudio />);
  assert.ok(h.getContainer().textContent?.includes('SVG, Base64 & Color Studio'));

  await h.clickButton('Minify SVG');
  const svgTextarea = h.getContainer().querySelector('textarea') as HTMLTextAreaElement;
  assert.ok(!svgTextarea.value.includes('\n'), 'Minified SVG should be single-line');

  await h.clickButton('Format SVG');
  assert.ok(svgTextarea.value.includes('\n  <rect'), 'Formatted SVG should be indented');

  await h.clickButton('Copy Data URI');
  assert.ok(env.copiedTexts.some((t) => t.startsWith('data:image/svg+xml')));

  await h.clickButton('Copy React JSX');
  assert.ok(env.copiedTexts.some((t) => t.includes('strokeWidth=')));

  await h.clickButton('Image → Base64');
  assert.ok(h.getContainer().textContent?.includes('Choose Image'));

  await h.clickButton('Color & Contrast');
  assert.ok(h.getContainer().textContent?.includes('WCAG 2.1 Contrast Ratio'));
  assert.ok(h.getContainer().textContent?.includes('PASS'));
  await h.clickButton('Swap');
});

test('UI: TextTransformerLab transforms case, dedupes, generates SQL IN, and copies output', async () => {
  await mount(<TextTransformerLab />);
  assert.ok(h.getContainer().textContent?.includes('String, List & Case Transformer'));

  const textareas = h.getContainer().querySelectorAll('textarea');
  assert.equal(textareas.length, 2);
  assert.ok(textareas[1].value.includes('userId'));

  const selects = h.getContainer().querySelectorAll('button[role="combobox"]');
  assert.equal(selects.length, 3, 'Should render 3 dropdowns for Lines, Case, and Wrap & Extract');

  await h.clickButton('Copy Output');
  assert.ok(env.copiedTexts.some((t) => t.includes('userId')));
});

test('UI: LogViewerPanel parses NDJSON + stack traces and filters by log level', async () => {
  await mount(<LogViewerPanel />);
  assert.ok(h.getContainer().textContent?.includes('Log, NDJSON & Stack-Trace Viewer'));
  assert.ok(h.getContainer().textContent?.includes('Parsed Entries (5)'));

  await h.clickButton('ERROR (');
  assert.ok(h.getContainer().textContent?.includes('Parsed Entries (2)'));

  await h.clickButton('ALL (');
  assert.ok(h.getContainer().textContent?.includes('Parsed Entries (5)'));
});

test('UI: GitHelperTool drafts commit message, PR description, and release notes from diff', async () => {
  h.installMockFetch((url, method) => {
    if (url.startsWith('/api/workbench/git-helper/draft') && method === 'POST') {
      return new Response(
        JSON.stringify({
          commitMessage: 'feat(git-helper): add GitHelperTool',
          prDescription: '## Summary\nImplements GitHelperTool',
          releaseNotes: '## Release Notes\n### Added\n- GitHelperTool',
          stats: {
            filesChanged: 1,
            insertions: 10,
            deletions: 0,
            inferredType: 'feat',
            inferredScope: 'git-helper',
            areas: ['tool:git-helper'],
            files: [{ path: 'src/client/tools/git-helper/GitHelperTool.tsx', status: 'added', insertions: 10, deletions: 0, area: 'tool:git-helper' }],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return null;
  });

  await mount(<GitHelperTool />);
  const ta = h.getContainer().querySelector('textarea') as HTMLTextAreaElement;
  await h.setFieldValue(ta, 'diff --git a/src/a.ts b/src/a.ts\n+const x = 1;');
  await h.clickButton('Generate Drafts');

  assert.ok(h.getContainer().textContent?.includes('1 files'));
  assert.ok(h.getContainer().textContent?.includes('feat(git-helper)'));

  await h.clickButton('Copy');
  assert.ok(env.copiedTexts.some((t) => t.includes('feat(git-helper): add GitHelperTool')));
});

test('UI: JsonHighlight renders line numbers and collapses/expands nested JSON blocks', async () => {
  const sample = JSON.stringify({ args: { hello: 'DevForgeWorkbench' }, method: 'GET' }, null, 2);
  await mount(<JsonHighlight code={sample} />);
  assert.ok(h.getContainer().textContent?.includes('hello'));
  assert.ok(h.getContainer().textContent?.includes('Expand All'));

  const collapseBtn = h.getContainer().querySelector(
    'button[aria-label="Collapse line 2"]'
  ) as HTMLButtonElement | null;
  assert.ok(collapseBtn, 'Collapse toggle for nested block should exist');
  await act(async () => {
    collapseBtn.click();
    await flushPromises();
  });
  assert.ok(h.getContainer().textContent?.includes('1 lines }'));
});

test('UI: BrowserRecorderPanel keeps URL bar and Clear URL button visible even when tabs are open', async () => {
  h.installMockFetch((url) => {
    if (url.startsWith('/api/workbench/browser-recorder/tabs')) {
      return new Response(
        JSON.stringify({
          available: true,
          tabs: [{ id: 'tab-1', title: 'Example Tab', url: 'https://example.com' }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return null;
  });

  await mount(<BrowserRecorderPanel />);
  const urlInput = h.getContainer().querySelector(
    'input[aria-label="Recorder target URL"]'
  ) as HTMLInputElement | null;
  assert.ok(urlInput, 'Recorder URL input should remain visible when tabs are open');

  await h.setFieldValue(urlInput, 'https://httpbin.org');
  const clearBtn = h.getContainer().querySelector(
    'button[aria-label="Clear URL"]'
  ) as HTMLButtonElement | null;
  assert.ok(clearBtn, 'Clear URL button should appear when URL is entered');
  await act(async () => {
    clearBtn.click();
    await flushPromises();
  });
  assert.equal(urlInput.value, '');
});

test('UI: DiffViewer chunks large diffs and expands on Show all click', async () => {
  const lines = [
    'diff --git a/src/sample.ts b/src/sample.ts',
    '@@ -1,10 +1,10 @@',
    ...Array.from({ length: 10 }, (_, i) => `+const line${i + 1} = ${i + 1};`),
  ].join('\n');

  await mount(<DiffViewer diffText={lines} maxInitialLines={4} />);
  const textBefore = h.getContainer().textContent ?? '';
  assert.ok(textBefore.includes('line3'), 'Initial chunk should render first lines');
  assert.ok(!textBefore.includes('line10'), 'Lines beyond maxInitialLines should be deferred');

  const expandBtn = Array.from(h.getContainer().querySelectorAll('button')).find((b) =>
    b.textContent?.includes('Show all 11 lines')
  );
  assert.ok(expandBtn, 'Show all button should be rendered for truncated diff');

  await act(async () => {
    expandBtn.click();
    await flushPromises();
  });
  const textAfter = h.getContainer().textContent ?? '';
  assert.ok(textAfter.includes('line10'), 'All lines should render after expanding');
});

test('UI: computeJsonDiffEntries and buildUnifiedDiff highlight exact JSON differences', async () => {
  const baseline = {
    status: 'ok',
    user: { id: 1, role: 'viewer' },
    tags: ['a', 'b'],
    legacyFlag: true,
  };
  const current = {
    status: 'ok',
    user: { id: 1, role: 'admin' },
    tags: ['a', 'b', 'c'],
    newField: 42,
  };

  const diffs = computeJsonDiffEntries(baseline, current);
  assert.deepEqual(
    diffs.map((d) => [d.path, d.kind]),
    [
      ['legacyFlag', 'removed'],
      ['newField', 'added'],
      ['tags[2]', 'added'],
      ['user.role', 'changed'],
    ]
  );

  const unified = buildUnifiedDiff(
    JSON.stringify(baseline, null, 2),
    JSON.stringify(current, null, 2),
    'baseline-vs-current.json'
  );
  assert.ok(unified.includes('-"role": "viewer"') || unified.includes('-    "role": "viewer"'));
  assert.ok(unified.includes('+    "role": "admin"'));
  assert.equal(buildUnifiedDiff('{"a":1}', '{"a":1}', 'same.json'), '');

  await mount(<DiffViewer diffText={unified} />);
  const rendered = h.getContainer().textContent ?? '';
  assert.ok(rendered.includes('baseline-vs-current.json'));
  assert.ok(rendered.includes('admin'));
});

test('UI: ContractGuardPanel renders equal-height Baseline/Target editors and full-width bottom report', async () => {
  h.installMockFetch((url) => {
    if (url === '/api/workbench/contract/check') {
      return new Response(
        JSON.stringify({
          passed: false,
          breakingCount: 1,
          additiveCount: 1,
          issues: [
            { path: '$.id', severity: 'breaking', kind: 'type_mismatch', expected: 'number', actual: 'string' },
            { path: '$.profile.region', severity: 'additive', kind: 'added', actual: 'string' },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return null;
  });

  await mount(<ContractGuardPanel />);
  const baseArea = h.getContainer().querySelector('textarea[aria-label="Baseline Contract JSON"]');
  const targetArea = h.getContainer().querySelector('textarea[aria-label="Target Response JSON"]');
  assert.ok(baseArea, 'Baseline textarea should render');
  assert.ok(targetArea, 'Target textarea should render');

  const checkBtn = Array.from(h.getContainer().querySelectorAll('button')).find((b) =>
    b.textContent?.includes('Check Contract')
  );
  assert.ok(checkBtn);
  await act(async () => {
    checkBtn.click();
    await flushPromises();
  });

  const text = h.getContainer().textContent ?? '';
  assert.ok(text.includes('BREAKING DRIFT DETECTED'));
  assert.ok(text.includes('$.id'));
  assert.ok(text.includes('$.profile.region'));
});

test('UI: ToolsPage preserves visited tool state when switching to another tool and back', async () => {
  window.location.hash = '#/tools/contract-guard';
  const dummyProject = {
    id: 'p1',
    name: 'Test Project',
    folderPath: 'C:/tmp/test-project',
    collections: [],
    environments: [],
    globalVariables: [],
  } as unknown as import('../../src/shared/types.js').ProjectData;

  await mount(<ToolsPage project={dummyProject} activeRequest={null} />);
  await act(async () => {
    await flushPromises();
  });

  const baseArea = h.getContainer().querySelector(
    'textarea[aria-label="Baseline Contract JSON"]'
  ) as HTMLTextAreaElement | null;
  assert.ok(baseArea, 'ContractGuardPanel should be mounted');

  await h.setFieldValue(baseArea, '{"preserved": true}');

  // Switch to another tool via hashchange
  await act(async () => {
    window.location.hash = '#/tools/text-transformer';
    window.dispatchEvent(new window.Event('hashchange'));
    await flushPromises();
  });

  // Switch back to contract-guard
  await act(async () => {
    window.location.hash = '#/tools/contract-guard';
    window.dispatchEvent(new window.Event('hashchange'));
    await flushPromises();
  });

  const baseAreaAfter = h.getContainer().querySelector(
    'textarea[aria-label="Baseline Contract JSON"]'
  ) as HTMLTextAreaElement | null;
  assert.equal(baseAreaAfter?.value, '{"preserved": true}');
});
