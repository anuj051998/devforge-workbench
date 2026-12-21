import fs from 'node:fs/promises';
import path from 'node:path';
import esbuild from 'esbuild';

const serverOutDir = path.resolve('dist/server');
await fs.rm(serverOutDir, { recursive: true, force: true });

await esbuild.build({
  entryPoints: ['src/server/index.ts'],
  bundle: true,
  splitting: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  outdir: 'dist/server',
  minify: true,
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
  },
  define: {
    __LOCALPOST_EMBEDDED_HTML__: '""',
  },
});

const launcherPath = path.resolve('dist/devforge.cjs');
await fs.writeFile(
  launcherPath,
  `#!/usr/bin/env node
const path = require('node:path');
const { pathToFileURL } = require('node:url');
process.env.DEVFORGE_PACKAGED = '1';
const entry = path.join(__dirname, 'server', 'index.js');
import(pathToFileURL(entry).href).catch((err) => {
  console.error(err);
  process.exit(1);
});
`,
  'utf8'
);

const serverFiles = await fs.readdir(serverOutDir);
let totalServerBytes = 0;
for (const file of serverFiles) {
  const st = await fs.stat(path.join(serverOutDir, file));
  totalServerBytes += st.size;
}
const entryStat = await fs.stat(path.join(serverOutDir, 'index.js'));
console.log(
  `Built code-split server: dist/server/ (${serverFiles.length} files, entry ${(entryStat.size / 1024).toFixed(1)} KB, total ${(totalServerBytes / (1024 * 1024)).toFixed(2)} MB) + dist/devforge.cjs`
);
