#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { statSync, existsSync } from 'node:fs';

const args = process.argv.slice(2);
const skipBundle = args.includes('--skip-bundle');
const filterIdx = args.indexOf('--filter');
const filter = filterIdx !== -1 ? args[filterIdx + 1] : undefined;

function runStep(label, cmd, cmdArgs) {
  const t0 = Date.now();
  const res = spawnSync(cmd, cmdArgs, {
    shell: process.platform === 'win32',
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
  });
  const sec = ((Date.now() - t0) / 1000).toFixed(2);
  return { label, res, sec };
}

// 1. TypeScript check
const tsc = runStep('typecheck', 'npx', ['tsc', '--noEmit']);
if (tsc.res.status !== 0) {
  console.error(`[verify] FAIL typecheck (${tsc.sec}s)`);
  console.error((tsc.res.stdout || tsc.res.stderr || '').trim());
  process.exit(tsc.res.status ?? 1);
}
console.log(`[verify] PASS typecheck (${tsc.sec}s)`);

// 2. Test summary
const testArgs = ['scripts/test-summary.mjs', ...(filter ? [filter] : [])];
const tests = runStep('tests', 'node', testArgs);
if (tests.res.stdout) process.stdout.write(tests.res.stdout);
if (tests.res.status !== 0) {
  if (tests.res.stderr) process.stderr.write(tests.res.stderr);
  process.exit(tests.res.status ?? 1);
}

// 3. Bundle
if (!skipBundle) {
  const bundle = runStep('bundle', 'npm', ['run', 'bundle']);
  const out = `${bundle.res.stdout || ''}\n${bundle.res.stderr || ''}`;
  if (bundle.res.status !== 0) {
    console.error(`[verify] FAIL bundle (${bundle.sec}s)`);
    console.error(out.trim());
    process.exit(bundle.res.status ?? 1);
  }
  const summaryLines = out
    .split(/\r?\n/)
    .filter((l) => l.includes('built in') || l.includes('Built code-split server'));
  const cjsSizeKb = existsSync('dist/devforge.cjs')
    ? `${(statSync('dist/devforge.cjs').size / 1024).toFixed(1)} KB`
    : 'missing';
  console.log(`[verify] PASS bundle (${bundle.sec}s) | devforge.cjs: ${cjsSizeKb}`);
  for (const line of summaryLines) {
    console.log(`  ${line.trim()}`);
  }
}
