import fs from 'node:fs/promises';
import path from 'node:path';
import esbuild from 'esbuild';

const htmlPath = path.resolve('dist/single-ui/index.html');
const html = await fs.readFile(htmlPath, 'utf8');

await esbuild.build({
  entryPoints: ['src/server/index.ts'],
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  outfile: 'dist/localpost.cjs',
  minify: true,
  banner: {
    js: '#!/usr/bin/env node',
  },
  define: {
    __LOCALPOST_EMBEDDED_HTML__: JSON.stringify(html),
  },
});

const stat = await fs.stat('dist/localpost.cjs');
console.log(
  `Built single-file bundle: dist/localpost.cjs (${(stat.size / (1024 * 1024)).toFixed(2)} MB)`
);
