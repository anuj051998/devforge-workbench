#!/usr/bin/env node
import { spawnSync } from 'node:child_process';

const args = process.argv.slice(2);

if (args.includes('--help') || args.includes('-h')) {
  console.log(`Usage: node scripts/push-main.mjs [options]

Commit current changes (if any), verify, merge into main, push origin/main,
and switch back to the original feature branch.

Options:
  -m, --message <msg>   Commit message when working tree has changes
  --skip-verify         Skip running scripts/verify.mjs before merging
  --no-push             Commit and merge locally without pushing to origin/main
  --dry-run             Print planned git commands without executing them
  -h, --help            Show this help message`);
  process.exit(0);
}

const skipVerify = args.includes('--skip-verify');
const noPush = args.includes('--no-push');
const dryRun = args.includes('--dry-run');

function getArgValue(flags) {
  for (const flag of flags) {
    const idx = args.indexOf(flag);
    if (idx !== -1 && args[idx + 1] && !args[idx + 1].startsWith('-')) {
      return args[idx + 1];
    }
  }
  return undefined;
}

function runCapture(cmd, cmdArgs) {
  const res = spawnSync(cmd, cmdArgs, {
    shell: process.platform === 'win32',
    encoding: 'utf8',
  });
  return {
    ok: res.status === 0,
    status: res.status ?? 1,
    stdout: (res.stdout || '').trim(),
    stderr: (res.stderr || '').trim(),
  };
}

function runStep(cmd, cmdArgs, label) {
  const printable = `${cmd} ${cmdArgs.map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(' ')}`;
  if (dryRun) {
    console.log(`[dry-run] ${printable}`);
    return;
  }
  console.log(`[push-main] ${label || printable}`);
  const res = spawnSync(cmd, cmdArgs, {
    shell: process.platform === 'win32',
    stdio: 'inherit',
  });
  if (res.status !== 0) {
    throw new Error(`Command failed (${res.status}): ${printable}`);
  }
}

const branchRes = runCapture('git', ['rev-parse', '--abbrev-ref', 'HEAD']);
if (!branchRes.ok || !branchRes.stdout || branchRes.stdout === 'HEAD') {
  console.error('[push-main] Could not determine current git branch (detached HEAD?).');
  process.exit(1);
}
const sourceBranch = branchRes.stdout;
const statusRes = runCapture('git', ['status', '--porcelain']);
const hasChanges = Boolean(statusRes.stdout);

const timestamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
const commitMessage =
  getArgValue(['-m', '--message']) || `chore: sync ${sourceBranch} to main (${timestamp})`;

console.log(
  `[push-main] branch=${sourceBranch} dirty=${hasChanges} verify=${!skipVerify} push=${!noPush}`
);

let switchedToMain = false;
try {
  if (!skipVerify) {
    runStep('node', ['scripts/verify.mjs'], 'Running verification (typecheck + tests + bundle)');
  }

  if (hasChanges) {
    runStep('git', ['add', '-A'], 'Staging all changes');
    runStep('git', ['commit', '-m', commitMessage], `Committing on ${sourceBranch}`);
  } else {
    console.log('[push-main] Working tree clean; skipping commit.');
  }

  if (sourceBranch !== 'main') {
    runStep('git', ['checkout', 'main'], 'Switching to main');
    switchedToMain = true;
    runStep('git', ['pull', 'origin', 'main', '--ff-only'], 'Fast-forwarding main from origin');
    runStep('git', ['merge', sourceBranch, '--no-edit'], `Merging ${sourceBranch} into main`);
  } else {
    runStep('git', ['pull', 'origin', 'main', '--ff-only'], 'Fast-forwarding main from origin');
  }

  if (!noPush) {
    runStep('git', ['push', 'origin', 'main'], 'Pushing main to origin');
  }

  if (switchedToMain) {
    runStep('git', ['checkout', sourceBranch], `Switching back to ${sourceBranch}`);
    switchedToMain = false;
  }

  console.log('[push-main] Done.');
} catch (err) {
  console.error(`[push-main] ERROR: ${err instanceof Error ? err.message : String(err)}`);
  if (switchedToMain && !dryRun) {
    console.log(`[push-main] Restoring branch ${sourceBranch}...`);
    spawnSync('git', ['checkout', sourceBranch], {
      shell: process.platform === 'win32',
      stdio: 'inherit',
    });
  }
  process.exit(1);
}
