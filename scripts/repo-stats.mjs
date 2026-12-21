#!/usr/bin/env node
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const strict = process.argv.includes('--strict');

const toolDirs = readdirSync('src/client/tools', { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name);

const missingBarrels = toolDirs.filter(
  (dir) => !existsSync(join('src/client/tools', dir, 'index.ts')) && !existsSync(join('src/client/tools', dir, 'index.tsx'))
);

const sharedComponents = readdirSync('src/client/components/shared', { withFileTypes: true })
  .filter((f) => f.isFile() && /\.(ts|tsx)$/.test(f.name))
  .map((f) => f.name);

const registrySrc = readFileSync('src/client/toolRegistry.ts', 'utf8');
const registryIds = [...registrySrc.matchAll(/id:\s*'([^']+)'/g)].map((m) => m[1]);

const testGroups = readdirSync('tests', { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => {
    const files = readdirSync(join('tests', d.name)).filter((f) => /\.test\.(ts|tsx)$/.test(f));
    return { group: d.name, files: files.length };
  });

console.log('=== DevForge Workbench Repo Stats ===');
console.log(`Tool folders (src/client/tools): ${toolDirs.length}`);
console.log(`Registered tools (toolRegistry.ts): ${registryIds.length}`);
console.log(`Shared components (src/client/components/shared): ${sharedComponents.length}`);
console.log('Test groups:');
for (const g of testGroups) {
  console.log(`  - tests/${g.group}: ${g.files} test file(s)`);
}
if (existsSync('dist/devforge.cjs')) {
  const kb = (statSync('dist/devforge.cjs').size / 1024).toFixed(1);
  console.log(`Bundle: dist/devforge.cjs (${kb} KB)`);
}
if (missingBarrels.length > 0) {
  console.error(`Missing index.ts barrel in tool folders: ${missingBarrels.join(', ')}`);
  if (strict) process.exit(1);
} else {
  console.log('Parity check: all tool folders have index.ts barrels.');
}
