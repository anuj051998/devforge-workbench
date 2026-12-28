#!/usr/bin/env node
/**
 * Scaffold generator for DevForge Workbench tools.
 * Usage:
 *   npm run add-tool -- <tool-name> [--label "Display Name"] [--category "Patterns & Security"] [--keywords "k1,k2"] [--with-mcp] [--no-server]
 */
import fs from 'node:fs';
import path from 'node:path';

const VALID_CATEGORIES = [
  'API & Protocols',
  'Automation & Testing',
  'Servers, Mocks & Cloud',
  'SQL & Database',
  'JSON & Data',
  'Files, Diff & Git',
  'Architecture & Docs',
  'Patterns & Security',
];

function parseArgs(argv) {
  const args = argv.slice(2);
  let rawName = '';
  let label = '';
  let category = 'Patterns & Security';
  let keywords = [];
  let withServer = true;
  let withMcp = false;

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--no-server') {
      withServer = false;
    } else if (a === '--with-mcp' || a === '--mcp') {
      withMcp = true;
    } else if (a === '--label' && args[i + 1]) {
      label = args[++i];
    } else if (a === '--category' && args[i + 1]) {
      category = args[++i];
    } else if (a === '--keywords' && args[i + 1]) {
      keywords = args[++i]
        .split(',')
        .map((k) => k.trim().toLowerCase())
        .filter(Boolean);
    } else if (!a.startsWith('--') && !rawName) {
      rawName = a;
    }
  }

  return { rawName, label, category, keywords, withServer, withMcp };
}

function toKebab(s) {
  return s
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
}

function toPascal(kebab) {
  return kebab
    .split('-')
    .filter(Boolean)
    .map((p) => p[0].toUpperCase() + p.slice(1))
    .join('');
}

function toCamel(pascal) {
  return pascal[0].toLowerCase() + pascal.slice(1);
}

function toTitle(kebab) {
  return kebab
    .split('-')
    .filter(Boolean)
    .map((p) => p[0].toUpperCase() + p.slice(1))
    .join(' ');
}

function replaceOnce(filePath, target, replacement) {
  const content = fs.readFileSync(filePath, 'utf8');
  if (!content.includes(target)) {
    throw new Error(`Anchor not found in ${filePath}: ${target.slice(0, 60)}...`);
  }
  fs.writeFileSync(filePath, content.replace(target, replacement), 'utf8');
}

const { rawName, label: rawLabel, category, keywords: cliKeywords, withServer, withMcp } = parseArgs(process.argv);
if (!rawName) {
  console.error(
    'Usage: npm run add-tool -- <tool-name> [--label "Display Name"] [--category "Patterns & Security"] [--keywords "k1,k2"] [--no-server]'
  );
  process.exit(1);
}

if (!VALID_CATEGORIES.includes(category)) {
  console.error(`Invalid category "${category}". Valid categories:\n- ${VALID_CATEGORIES.join('\n- ')}`);
  process.exit(1);
}

const kebab = toKebab(rawName);
if (!kebab) {
  console.error('Tool name must contain alphanumeric characters.');
  process.exit(1);
}

const pascal = toPascal(kebab);
const camel = toCamel(pascal);
const snake = kebab.replace(/-/g, '_');
const label = rawLabel.trim() || toTitle(kebab);
const railLabel = label.split(/\s+/)[0].slice(0, 10);

const root = process.cwd();
const clientToolDir = path.join(root, 'src', 'client', 'tools', kebab);
if (fs.existsSync(clientToolDir)) {
  console.error(`Tool directory already exists: ${clientToolDir}`);
  process.exit(1);
}

const created = [];

if (withServer) {
  // 1. Entity
  const entityFile = path.join(root, 'src', 'server', 'Entities', `${pascal}Entity.ts`);
  fs.writeFileSync(
    entityFile,
    `import type { BaseEntity } from './BaseEntity.js';\n\nexport interface ${pascal}Entity extends BaseEntity {\n  name: string;\n  payload: string;\n}\n`,
    'utf8'
  );
  created.push(entityFile);

  const entitiesIndex = path.join(root, 'src', 'server', 'Entities', 'index.ts');
  fs.appendFileSync(entitiesIndex, `export type { ${pascal}Entity } from './${pascal}Entity.js';\n`, 'utf8');

  // 2. Repository
  const repoFile = path.join(root, 'src', 'server', 'repository', `${pascal}Repository.ts`);
  fs.writeFileSync(
    repoFile,
    `import type { ${pascal}Entity } from '../Entities/index.js';
import { getRepository } from './db.js';

export class ${pascal}Repository {
  private get repo() {
    return getRepository<${pascal}Entity>('${snake}_items', ['createdAt']);
  }

  async listAll(limit = 200): Promise<${pascal}Entity[]> {
    return this.repo.findAll({ sortBy: 'createdAt', order: 'desc', limit });
  }

  async create(data: Omit<${pascal}Entity, 'id' | 'createdAt' | 'updatedAt'>): Promise<${pascal}Entity> {
    return this.repo.create(data);
  }

  async delete(id: string): Promise<boolean> {
    return this.repo.delete(id);
  }

  async clearAll(): Promise<void> {
    await this.repo.clear();
  }
}

export const ${camel}Repository = new ${pascal}Repository();
`,
    'utf8'
  );
  created.push(repoFile);

  const repoIndex = path.join(root, 'src', 'server', 'repository', 'index.ts');
  fs.appendFileSync(
    repoIndex,
    `export { ${pascal}Repository, ${camel}Repository } from './${pascal}Repository.js';\n`,
    'utf8'
  );

  // 3. Service
  const serviceFile = path.join(root, 'src', 'server', 'services', `${pascal}Service.ts`);
  fs.writeFileSync(
    serviceFile,
    `import type { ${pascal}Entity } from '../Entities/index.js';
import { BadRequestError } from '../errors/HttpError.js';
import { ${camel}Repository } from '../repository/index.js';

export class ${pascal}Service {
  async listItems(): Promise<${pascal}Entity[]> {
    return ${camel}Repository.listAll();
  }

  async createItem(input: { name?: string; payload?: string }): Promise<${pascal}Entity> {
    if (!input.name?.trim()) {
      throw new BadRequestError('name is required');
    }
    return ${camel}Repository.create({
      name: input.name.trim(),
      payload: input.payload ?? '',
    });
  }

  async deleteItem(id: string): Promise<boolean> {
    return ${camel}Repository.delete(id);
  }

  async clearItems(): Promise<void> {
    await ${camel}Repository.clearAll();
  }
}

export const ${camel}Service = new ${pascal}Service();
`,
    'utf8'
  );
  created.push(serviceFile);

  // 4. Controller
  const ctrlFile = path.join(root, 'src', 'server', 'controllers', `${pascal}Controller.ts`);
  fs.writeFileSync(
    ctrlFile,
    `import type { FastifyInstance } from 'fastify';

let svcPromise: Promise<typeof import('../services/${pascal}Service.js')> | null = null;
const loadSvc = () => (svcPromise ??= import('../services/${pascal}Service.js'));

export function register${pascal}Controller(app: FastifyInstance): void {
  app.get('/api/${kebab}/items', async () => {
    const { ${camel}Service } = await loadSvc();
    return { items: await ${camel}Service.listItems() };
  });

  app.post<{ Body: { name?: string; payload?: string } }>('/api/${kebab}/items', async (req) => {
    const { ${camel}Service } = await loadSvc();
    const item = await ${camel}Service.createItem(req.body ?? {});
    return { item };
  });

  app.delete<{ Params: { id: string } }>('/api/${kebab}/items/:id', async (req) => {
    const { ${camel}Service } = await loadSvc();
    return { deleted: await ${camel}Service.deleteItem(req.params.id) };
  });

  app.delete('/api/${kebab}/items', async () => {
    const { ${camel}Service } = await loadSvc();
    await ${camel}Service.clearItems();
    return { ok: true };
  });
}
`,
    'utf8'
  );
  created.push(ctrlFile);

  const ctrlIndex = path.join(root, 'src', 'server', 'controllers', 'index.ts');
  replaceOnce(
    ctrlIndex,
    `export function registerControllers(app: FastifyInstance): void {`,
    `import { register${pascal}Controller } from './${pascal}Controller.js';\n\nexport function registerControllers(app: FastifyInstance): void {`
  );
  replaceOnce(
    ctrlIndex,
    `  app.register(workbenchController, { prefix: '/api/workbench' });`,
    `  register${pascal}Controller(app);\n  app.register(workbenchController, { prefix: '/api/workbench' });`
  );
}

// 5. Shared WorkbenchTabId
const wbTypesFile = path.join(root, 'src', 'shared', 'workbenchTypes.ts');
replaceOnce(wbTypesFile, `  | 'toolbox';`, `  | '${kebab}'\n  | 'toolbox';`);

// 6. Client Tool UI
fs.mkdirSync(clientToolDir, { recursive: true });
const panelFile = path.join(clientToolDir, `${pascal}Panel.tsx`);
fs.writeFileSync(
  panelFile,
  `import { Plus, Sparkles } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useContextProvider } from '../../components/ContextMenuProvider';
import { useToast } from '../../components/ToastProvider';
import { SavedItemsSidebar } from '../../components/shared/SavedItemsSidebar';
import { ToolHeader } from '../../components/shared/ToolHeader';
import { Button, Input, TextArea } from '../../components/shared/ui';
import { useClipboard } from '../../hooks';

interface ${pascal}Item {
  id: string;
  name: string;
  payload: string;
  createdAt: string;
}

export function ${pascal}Panel() {
  const { notify } = useToast();
  const { copy } = useClipboard();
  const { getContextMenuProps } = useContextProvider();
  const [items, setItems] = useState<${pascal}Item[]>([]);
  const [loading, setLoading] = useState(${withServer ? 'true' : 'false'});
  const [name, setName] = useState('');
  const [payload, setPayload] = useState('');

  const load = useCallback(async () => {
    ${
      withServer
        ? `try {
      const res = await fetch('/api/${kebab}/items');
      if (res.ok) {
        const data = (await res.json()) as { items?: ${pascal}Item[] };
        setItems(data.items ?? []);
      }
    } catch {
      // ignore initial offline state
    } finally {
      setLoading(false);
    }`
        : `setLoading(false);`
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = useCallback(async () => {
    if (!name.trim()) {
      notify('Name is required', 'error');
      return;
    }
    ${
      withServer
        ? `const res = await fetch('/api/${kebab}/items', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: name.trim(), payload }),
    });
    if (res.ok) {
      const data = (await res.json()) as { item: ${pascal}Item };
      setItems((prev) => [data.item, ...prev]);
      setName('');
      setPayload('');
      notify('Saved item', 'success');
    }`
        : `setItems((prev) => [
      { id: String(Date.now()), name: name.trim(), payload, createdAt: new Date().toISOString() },
      ...prev,
    ]);
    setName('');
    setPayload('');
    notify('Saved item', 'success');`
    }
  }, [name, payload, notify]);

  const handleDelete = async (id: string) => {
    ${
      withServer
        ? `await fetch(\`/api/${kebab}/items/\${encodeURIComponent(id)}\`, { method: 'DELETE' });`
        : ''
    }
    setItems((prev) => prev.filter((i) => i.id !== id));
  };

  useEffect(() => {
    const onSave = (e: Event) => {
      if (name.trim()) {
        e.preventDefault();
        void handleCreate();
      }
    };
    window.addEventListener('devforge:save', onSave);
    return () => window.removeEventListener('devforge:save', onSave);
  }, [name, handleCreate]);

  return (
    <div className="flex flex-1 min-h-0 overflow-hidden bg-zinc-950 text-zinc-100">
      <SavedItemsSidebar
        title="Saved Items"
        folderScope="${kebab}"
        widthClass="w-64"
        items={items}
        loading={loading}
        nameValue={name}
        onNameChange={setName}
        namePlaceholder="Item name..."
        saveLabel="Save Item"
        emptyText="No saved items yet."
        onSave={() => void handleCreate()}
        onSelect={(item) => {
          setName(item.name);
          setPayload(item.payload);
        }}
        onDelete={handleDelete}
      />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <ToolHeader
          icon={Sparkles}
          title="${label}"
        />

        <div
          className="flex-1 overflow-auto p-4"
          {...getContextMenuProps([
            {
              title: '${label}',
              items: [
                {
                  id: '${kebab}-save',
                  label: 'Save Item',
                  onClick: () => void handleCreate(),
                },
                {
                  id: '${kebab}-copy',
                  label: 'Copy Payload',
                  onClick: () => void copy(payload, { toastMessage: 'Copied payload' }),
                },
                {
                  id: '${kebab}-clear',
                  label: 'Clear Form',
                  onClick: () => {
                    setName('');
                    setPayload('');
                  },
                },
              ],
            },
          ])}
        >
          <div className="max-w-xl space-y-3 text-xs">
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Item name..."
            />
            <TextArea
              rows={6}
              value={payload}
              onChange={(e) => setPayload(e.target.value)}
              placeholder="Input or configuration..."
              className="font-mono text-xs"
            />
            <Button size="sm" onClick={() => void handleCreate()}>
              <Plus className="h-3.5 w-3.5" />
              Save Item
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
`,
  'utf8'
);
created.push(panelFile);

const barrelFile = path.join(clientToolDir, 'index.ts');
fs.writeFileSync(barrelFile, `export { ${pascal}Panel } from './${pascal}Panel';\n`, 'utf8');
created.push(barrelFile);

// 7. Register in toolRegistry.ts (powers Tools Hub + Ctrl+K Global Search)
const registryFile = path.join(root, 'src', 'client', 'toolRegistry.ts');
const autoKeywords = Array.from(
  new Set([
    kebab,
    label.toLowerCase(),
    ...kebab.split('-').filter((w) => w.length > 1),
    ...label.toLowerCase().split(/\s+/).filter((w) => w.length > 1),
    ...cliKeywords,
  ])
);
const keywordsLiteral = autoKeywords.map((k) => `'${k.replace(/'/g, "\\'")}'`).join(', ');
replaceOnce(
  registryFile,
  `  // Patterns & Security`,
  `  {
    id: '${kebab}',
    label: '${label}',
    railLabel: '${railLabel}',
    desc: '${label} developer tool',
    category: '${category}',
    route: 'tools/${kebab}',
    icon: Sparkles,
    keywords: [${keywordsLiteral}],
  },

  // Patterns & Security`
);

// 8. Register in ToolsPage.tsx (lazy load + category section + render)
const toolsPageFile = path.join(root, 'src', 'client', 'pages', 'ToolsPage.tsx');
replaceOnce(
  toolsPageFile,
  `const QrStudioPanel = lazy(() =>`,
  `const ${pascal}Panel = lazy(() =>
  import('../tools/${kebab}').then((m) => ({
    default: m.${pascal}Panel,
  }))
);
const QrStudioPanel = lazy(() =>`
);
const categoryAnchor = `title: '${category}',\n    items: [`;
const toolsPageContent = fs.readFileSync(toolsPageFile, 'utf8');
if (toolsPageContent.includes(categoryAnchor)) {
  replaceOnce(
    toolsPageFile,
    categoryAnchor,
    `${categoryAnchor}\n      {\n        id: '${kebab}',\n        label: '${label}',\n        desc: '${label} developer tool',\n        icon: Sparkles,\n      },`
  );
} else {
  replaceOnce(
    toolsPageFile,
    `        id: 'qr-studio',`,
    `        id: '${kebab}',\n        label: '${label}',\n        desc: '${label} developer tool',\n        icon: Sparkles,\n      },\n      {\n        id: 'qr-studio',`
  );
}
replaceOnce(
  toolsPageFile,
  `        {visitedTools.has('qr-studio') && (`,
  `        {visitedTools.has('${kebab}') && (
          <div className={selected === '${kebab}' ? 'flex flex-1 min-h-0 flex-col overflow-hidden' : 'hidden'}>
            <${pascal}Panel />
          </div>
        )}
        {visitedTools.has('qr-studio') && (`
);

// 9. Update README.md
const readmeFile = path.join(root, 'README.md');
if (fs.existsSync(readmeFile)) {
  const readmeText = fs.readFileSync(readmeFile, 'utf8');
  const readmeAnchor = '<!-- add-tool:readme -->';
  if (readmeText.includes(readmeAnchor)) {
    replaceOnce(
      readmeFile,
      readmeAnchor,
      `- **${label}** (\`#/tools/${kebab}\`): ${label} developer tool (${category}).\n  ${readmeAnchor}`
    );
  }
}

// 10. Update HomePage tool count assertion in tests/ui/homeAndAbout.test.tsx
const homeTestFile = path.join(root, 'tests', 'ui', 'homeAndAbout.test.tsx');
if (fs.existsSync(homeTestFile)) {
  const homeTestText = fs.readFileSync(homeTestFile, 'utf8');
  const countMatch = homeTestText.match(/Explore All (\d+) Tools/);
  if (countMatch) {
    const nextCount = Number(countMatch[1]) + 1;
    fs.writeFileSync(
      homeTestFile,
      homeTestText.replace(`Explore All ${countMatch[1]} Tools`, `Explore All ${nextCount} Tools`),
      'utf8'
    );
  }
}

// 9. Starter UI test
const testFile = path.join(root, 'tests', 'ui', `${camel}.test.tsx`);
fs.writeFileSync(
  testFile,
  `import assert from 'node:assert/strict';
import test, { after, afterEach, beforeEach } from 'node:test';
import React from 'react';
import { createTestHarness, setupDomEnvironment } from './uiTestHelper.js';

const env = setupDomEnvironment();
const h = createTestHarness(env);

const { ToastProvider } = await import('../../src/client/components/ToastProvider.js');
const { ContextMenuProvider } = await import('../../src/client/components/ContextMenuProvider.js');
const { ${pascal}Panel } = await import('../../src/client/tools/${kebab}/index.js');
const { realtimeClient } = await import('../../src/client/realtime.js');

const mount = h.createMount(ToastProvider, ContextMenuProvider);

beforeEach(() => h.resetDom());
afterEach(() => h.teardownDom());
after(() => {
  realtimeClient.destroy();
  env.clearAllTestIntervals();
});

test('UI: ${pascal}Panel renders without crashing', async () => {
  await mount(<${pascal}Panel />);
  assert.ok(h.getContainer().textContent?.includes('${label}'));
});
`,
  'utf8'
);
created.push(testFile);

console.log(`Scaffolded tool "${kebab}" (${label}):`);
for (const f of created) {
  console.log(`  + ${path.relative(root, f)}`);
}
console.log('Updated: src/shared/workbenchTypes.ts, src/client/toolRegistry.ts, src/client/pages/ToolsPage.tsx, README.md, tests/ui/homeAndAbout.test.tsx');
if (withServer) {
  console.log('Updated: src/server/Entities/index.ts, src/server/repository/index.ts, src/server/controllers/index.ts');
}
if (withMcp && withServer) {
  const mcpFile = path.join(root, 'src', 'server', 'devForgeMcpServer.ts');
  const mcpMarker = '  // add-tool:mcp';
  if (fs.existsSync(mcpFile) && fs.readFileSync(mcpFile, 'utf8').includes(mcpMarker)) {
    replaceOnce(
      mcpFile,
      mcpMarker,
      `  server.registerTool(
    'list_${snake}_items',
    {
      description: 'List saved items in ${label}.',
      inputSchema: {},
    },
    async () => {
      const { ${camel}Service } = await import('./services/${pascal}Service.js');
      return okText({ items: await ${camel}Service.list() });
    }
  );

  server.registerTool(
    'save_${snake}_item',
    {
      description: 'Create or save an item in ${label}.',
      inputSchema: {
        name: z.string(),
        payload: z.string().optional(),
      },
    },
    async ({ name, payload }) => {
      const { ${camel}Service } = await import('./services/${pascal}Service.js');
      const item = await ${camel}Service.save({ name, payload: payload ?? '' });
      return okText({ saved: true, item });
    }
  );

  server.registerTool(
    'delete_${snake}_item',
    {
      description: 'Delete a saved item from ${label} by id.',
      inputSchema: { id: z.string() },
    },
    async ({ id }) => {
      const { ${camel}Service } = await import('./services/${pascal}Service.js');
      const deleted = await ${camel}Service.delete(id);
      return okText({ deleted });
    }
  );

${mcpMarker}`
    );
    console.log('Updated: src/server/devForgeMcpServer.ts (registered list/save/delete MCP tools)');
  }
} else if (withMcp && !withServer) {
  console.log('Skipped MCP tool registration because --no-server was specified.');
}
console.log('\nNext steps: run \`npx tsc --noEmit && npx tsc -p tsconfig.server.json --noEmit\` to verify.');
