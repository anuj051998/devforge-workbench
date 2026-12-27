#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const args = process.argv.slice(2);
const filter = args.find((a) => !a.startsWith('-'));

let patterns = ['tests/*/*.test.ts', 'tests/*/*.test.tsx', 'tests/e2e/*/*.test.ts', 'tests/e2e/*/*.test.tsx'];
if (filter) {
  const dir = `tests/${filter}`;
  if (existsSync(dir)) {
    patterns = [`tests/${filter}/*.test.ts`, `tests/${filter}/*.test.tsx`, `tests/${filter}/*/*.test.ts`, `tests/${filter}/*/*.test.tsx`];
  } else {
    patterns = [filter];
  }
}

const started = Date.now();
const res = spawnSync('npx', ['tsx', '--test', ...patterns], {
  shell: process.platform === 'win32',
  encoding: 'utf8',
  maxBuffer: 20 * 1024 * 1024,
});

const elapsed = ((Date.now() - started) / 1000).toFixed(2);
const output = `${res.stdout || ''}\n${res.stderr || ''}`;
const lines = output.split(/\r?\n/);

const stats = {};
const failures = [];
let currentFail = null;

for (const line of lines) {
  const statMatch = line.match(/^#\s+(tests|suites|pass|fail|cancelled|skipped|todo|duration_ms)\s+(.+)$/);
  if (statMatch) {
    stats[statMatch[1]] = statMatch[2].trim();
    continue;
  }

  if (/^\s*not ok \d+ - /.test(line)) {
    if (currentFail) failures.push(currentFail.join('\n'));
    currentFail = [line];
    continue;
  }

  if (currentFail) {
    if (/^\s*(ok \d+ - |1\.\.\d+|#\s+tests\s+)/.test(line)) {
      failures.push(currentFail.join('\n'));
      currentFail = null;
    } else {
      currentFail.push(line);
    }
  }
}
if (currentFail) failures.push(currentFail.join('\n'));

const status = res.status === 0 ? 'PASS' : 'FAIL';
const total = stats.tests ?? '?';
const pass = stats.pass ?? '?';
const fail = stats.fail ?? '0';
const skipped = stats.skipped ?? '0';
const suites = stats.suites ?? '?';

console.log(`[test-summary] ${status} | tests: ${pass}/${total} | suites: ${suites} | fail: ${fail} | skipped: ${skipped} | time: ${elapsed}s`);

if (failures.length > 0) {
  console.error('\n--- Failures ---');
  for (const block of failures) {
    console.error(block.trimEnd());
    console.error('');
  }
} else if (res.status !== 0) {
  console.error(output.trim());
}

process.exit(res.status ?? 1);
