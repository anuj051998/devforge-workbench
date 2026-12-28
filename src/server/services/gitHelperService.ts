import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export type GitDiffScope = 'all' | 'staged' | 'unstaged' | 'branch';
export type GitCommitStyle = 'conventional' | 'simple' | 'detailed';

export interface DiffFileSummary {
  path: string;
  status: 'added' | 'modified' | 'deleted' | 'renamed';
  insertions: number;
  deletions: number;
  area: string;
}

export interface GitDraftResult {
  commitMessage: string;
  prDescription: string;
  releaseNotes: string;
  stats: {
    filesChanged: number;
    insertions: number;
    deletions: number;
    inferredType: string;
    inferredScope: string;
    areas: string[];
    files: DiffFileSummary[];
  };
}

export interface GitStatusFile {
  path: string;
  staged: string;
  unstaged: string;
  untracked: boolean;
  conflicted?: boolean;
}

export interface GitCommitInfo {
  hash: string;
  shortHash: string;
  author: string;
  date: string;
  subject: string;
}

export interface GitStashItem {
  index: number;
  ref: string;
  message: string;
}

export interface GitRepoSnapshot {
  repoRoot: string;
  branch: string;
  upstream: string;
  ahead: number;
  behind: number;
  branches: string[];
  remoteBranches: string[];
  tags: string[];
  stashes: GitStashItem[];
  statusFiles: GitStatusFile[];
  history: GitCommitInfo[];
  unstagedDiff: string;
  stagedDiff: string;
}

const DATA_DIR = path.resolve(process.cwd(), 'devforge-data');
const REPOS_FILE = path.join(DATA_DIR, 'git-helper-repos.json');

function runGit(cwd: string, args: string[], allowFail = false): { ok: boolean; stdout: string; stderr: string } {
  const res = spawnSync('git', args, {
    cwd,
    encoding: 'utf8',
    maxBuffer: 15 * 1024 * 1024,
  });
  const ok = res.status === 0;
  if (!ok && !allowFail) {
    throw new Error((res.stderr || res.stdout || `git ${args[0]} failed`).trim());
  }
  return { ok, stdout: res.stdout || '', stderr: res.stderr || '' };
}

export function listSavedGitRepos(): string[] {
  try {
    if (!existsSync(REPOS_FILE)) return [];
    const parsed = JSON.parse(readFileSync(REPOS_FILE, 'utf8'));
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function saveGitRepoToHistory(repoPath: string): string[] {
  const existing = listSavedGitRepos();
  const next = [repoPath, ...existing.filter((p) => p !== repoPath)].slice(0, 15);
  mkdirSync(DATA_DIR, { recursive: true });
  writeFileSync(REPOS_FILE, JSON.stringify(next, null, 2), 'utf8');
  return next;
}

export function removeSavedGitRepo(repoPath: string): string[] {
  const next = listSavedGitRepos().filter((p) => p !== repoPath);
  mkdirSync(DATA_DIR, { recursive: true });
  writeFileSync(REPOS_FILE, JSON.stringify(next, null, 2), 'utf8');
  return next;
}

function resolveGitRoot(repoPath?: string): string {
  const cwd = repoPath?.trim() || process.cwd();
  if (!existsSync(cwd)) {
    throw new Error(`Directory does not exist: ${cwd}`);
  }
  return runGit(cwd, ['rev-parse', '--show-toplevel']).stdout.trim();
}

function resolveSafeRepoFile(repoRoot: string, filePath: string): string {
  if (!filePath.trim()) throw new Error('filePath is required');
  const absRoot = path.resolve(repoRoot);
  const absFile = path.resolve(absRoot, filePath);
  const rel = path.relative(absRoot, absFile);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`Access denied: filePath escapes repository root (${filePath})`);
  }
  return absFile;
}

export function openGitRepo(repoPath?: string): GitRepoSnapshot & { savedRepos: string[] } {
  const repoRoot = resolveGitRoot(repoPath);
  const savedRepos = saveGitRepoToHistory(repoRoot);

  const branch = runGit(repoRoot, ['rev-parse', '--abbrev-ref', 'HEAD'], true).stdout.trim() || 'HEAD';
  const upstream = runGit(repoRoot, ['rev-parse', '--abbrev-ref', '@{u}'], true).stdout.trim();
  let ahead = 0;
  let behind = 0;
  if (upstream) {
    const counts = runGit(repoRoot, ['rev-list', '--left-right', '--count', `${upstream}...HEAD`], true).stdout.trim();
    const parts = counts.split(/\s+/);
    behind = Number(parts[0] || 0);
    ahead = Number(parts[1] || 0);
  }

  const localOut = runGit(repoRoot, ['branch', '--format=%(refname:short)'], true).stdout;
  const branches = localOut.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);

  const remoteOut = runGit(repoRoot, ['branch', '-r', '--format=%(refname:short)'], true).stdout;
  const remoteBranches = remoteOut
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter((s) => s && !s.endsWith('/HEAD'));

  const tagsOut = runGit(repoRoot, ['tag', '--sort=-creatordate'], true).stdout;
  const tags = tagsOut.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).slice(0, 20);

  const stashOut = runGit(repoRoot, ['stash', 'list', '--pretty=format:%gd%x1f%gs'], true).stdout;
  const stashes: GitStashItem[] = stashOut
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line, index) => {
      const [ref = `stash@{${index}}`, message = line] = line.split('\x1f');
      return { index, ref, message };
    });

  const statusOut = runGit(repoRoot, ['status', '--porcelain=v1'], true).stdout;
  const statusFiles: GitStatusFile[] = statusOut
    .split(/\r?\n/)
    .filter((line) => line.length >= 4)
    .map((line) => {
      const x = line[0] ?? ' ';
      const y = line[1] ?? ' ';
      const filePath = line.slice(3).trim();
      const conflicted =
        (x === 'U' || y === 'U') ||
        (x === 'A' && y === 'A') ||
        (x === 'D' && y === 'D');
      return {
        path: filePath,
        staged: x === ' ' || x === '?' ? '' : x,
        unstaged: y === ' ' || y === '?' ? '' : y,
        untracked: x === '?' && y === '?',
        conflicted,
      };
    });

  const logOut = runGit(
    repoRoot,
    ['log', '-n', '50', '--pretty=format:%H%x1f%h%x1f%an%x1f%ar%x1f%s'],
    true
  ).stdout;
  const history: GitCommitInfo[] = logOut
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const [hash = '', shortHash = '', author = '', date = '', subject = ''] = line.split('\x1f');
      return { hash, shortHash, author, date, subject };
    });

  const unstagedDiff = runGit(repoRoot, ['diff'], true).stdout;
  const stagedDiff = runGit(repoRoot, ['diff', '--cached'], true).stdout;

  return {
    repoRoot,
    branch,
    upstream,
    ahead,
    behind,
    branches,
    remoteBranches,
    tags,
    stashes,
    statusFiles,
    history,
    unstagedDiff,
    stagedDiff,
    savedRepos,
  };
}

export function getFileDiff(repoPath: string, filePath: string, staged = false, untracked = false): string {
  const repoRoot = resolveGitRoot(repoPath);
  if (!filePath.trim()) throw new Error('filePath is required');
  if (untracked) {
    const abs = resolveSafeRepoFile(repoRoot, filePath);
    if (!existsSync(abs)) return '';
    const content = readFileSync(abs, 'utf8');
    const lines = content.split(/\r?\n/).slice(0, 300).map((l) => `+${l}`).join('\n');
    return `diff --git a/${filePath} b/${filePath}\nnew file mode 100644\n--- /dev/null\n+++ b/${filePath}\n@@ -0,0 +1,${content.split(/\r?\n/).length} @@\n${lines}`;
  }
  const args = staged ? ['diff', '--cached', '--', filePath] : ['diff', '--', filePath];
  return runGit(repoRoot, args, true).stdout;
}

export function stageGitFiles(repoPath: string, paths?: string[]) {
  const repoRoot = resolveGitRoot(repoPath);
  const args = paths && paths.length > 0 ? ['add', '--', ...paths] : ['add', '-A'];
  runGit(repoRoot, args);
  return openGitRepo(repoRoot);
}

export function unstageGitFiles(repoPath: string, paths?: string[]) {
  const repoRoot = resolveGitRoot(repoPath);
  const args = paths && paths.length > 0 ? ['reset', 'HEAD', '--', ...paths] : ['reset', 'HEAD'];
  runGit(repoRoot, args);
  return openGitRepo(repoRoot);
}

export function discardGitChanges(repoPath: string, filePath: string, untracked = false) {
  const repoRoot = resolveGitRoot(repoPath);
  if (!filePath.trim()) throw new Error('filePath is required');
  if (untracked) {
    runGit(repoRoot, ['clean', '-fd', '--', filePath]);
  } else {
    runGit(repoRoot, ['checkout', '--', filePath]);
  }
  return openGitRepo(repoRoot);
}

export function commitGitChanges(repoPath: string, message: string) {
  const repoRoot = resolveGitRoot(repoPath);
  if (!message.trim()) throw new Error('Commit message is required');
  const res = runGit(repoRoot, ['commit', '-m', message.trim()]);
  return { output: res.stdout.trim(), snapshot: openGitRepo(repoRoot) };
}

export function getCommitDiff(repoPath: string, hash: string): string {
  const repoRoot = resolveGitRoot(repoPath);
  if (!hash.trim()) throw new Error('Commit hash is required');
  return runGit(repoRoot, ['show', '--patch', hash.trim()]).stdout;
}

export function getCommitDetails(repoPath: string, hash: string): {
  hash: string;
  author: string;
  date: string;
  subject: string;
  body: string;
  files: string[];
  diffText: string;
} {
  const repoRoot = resolveGitRoot(repoPath);
  if (!hash.trim()) throw new Error('Commit hash is required');
  const metaOut = runGit(repoRoot, ['show', '-s', '--format=%H%x1f%an <%ae>%x1f%ad%x1f%s%x1f%b', hash.trim()]).stdout;
  const [fullHash = hash, author = '', date = '', subject = '', body = ''] = metaOut.split('\x1f');
  const filesOut = runGit(repoRoot, ['diff-tree', '--no-commit-id', '--name-status', '-r', hash.trim()], true).stdout;
  const files = filesOut.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const diffText = runGit(repoRoot, ['show', '--format=', '--patch', hash.trim()]).stdout;
  return { hash: fullHash.trim(), author: author.trim(), date: date.trim(), subject: subject.trim(), body: body.trim(), files, diffText };
}

export function compareGitRefs(repoPath: string, baseRef: string, targetRef: string): {
  diffText: string;
  commits: GitCommitInfo[];
  files: DiffFileSummary[];
} {
  const repoRoot = resolveGitRoot(repoPath);
  if (!baseRef.trim() || !targetRef.trim()) {
    throw new Error('Both base and target refs are required');
  }
  const range = `${baseRef.trim()}...${targetRef.trim()}`;
  const diffText = runGit(repoRoot, ['diff', range]).stdout;
  const logOut = runGit(repoRoot, ['log', range, '-n', '30', '--pretty=format:%H%x1f%h%x1f%an%x1f%ar%x1f%s'], true).stdout;
  const commits: GitCommitInfo[] = logOut
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const [hash = '', shortHash = '', author = '', date = '', subject = ''] = line.split('\x1f');
      return { hash, shortHash, author, date, subject };
    });
  return { diffText, commits, files: parseUnifiedDiff(diffText) };
}

export function checkoutGitBranch(repoPath: string, branch: string, createNew = false, startPoint?: string) {
  const repoRoot = resolveGitRoot(repoPath);
  if (!branch.trim()) throw new Error('Branch name is required');
  const args = createNew
    ? startPoint?.trim()
      ? ['checkout', '-b', branch.trim(), startPoint.trim()]
      : ['checkout', '-b', branch.trim()]
    : ['checkout', branch.trim()];
  const res = runGit(repoRoot, args);
  return { output: (res.stdout || res.stderr).trim(), snapshot: openGitRepo(repoRoot) };
}

export function deleteGitBranch(repoPath: string, branch: string, force = false) {
  const repoRoot = resolveGitRoot(repoPath);
  if (!branch.trim()) throw new Error('Branch name is required');
  const res = runGit(repoRoot, ['branch', force ? '-D' : '-d', branch.trim()]);
  return { output: (res.stdout || res.stderr).trim(), snapshot: openGitRepo(repoRoot) };
}

export function mergeGitBranch(repoPath: string, sourceBranch: string) {
  const repoRoot = resolveGitRoot(repoPath);
  if (!sourceBranch.trim()) throw new Error('Source branch is required');
  const res = runGit(repoRoot, ['merge', sourceBranch.trim()]);
  return { output: (res.stdout || res.stderr).trim(), snapshot: openGitRepo(repoRoot) };
}

export function rebaseGitBranch(repoPath: string, ontoBranch: string) {
  const repoRoot = resolveGitRoot(repoPath);
  if (!ontoBranch.trim()) throw new Error('Target branch is required');
  const res = runGit(repoRoot, ['rebase', ontoBranch.trim()]);
  return { output: (res.stdout || res.stderr).trim(), snapshot: openGitRepo(repoRoot) };
}

export function fetchGitRemote(repoPath: string) {
  const repoRoot = resolveGitRoot(repoPath);
  const res = runGit(repoRoot, ['fetch', '--all', '--prune']);
  return { output: (res.stdout || res.stderr || 'Fetched all remotes.').trim(), snapshot: openGitRepo(repoRoot) };
}

export function pullGitBranch(repoPath: string, remote?: string, branch?: string) {
  const repoRoot = resolveGitRoot(repoPath);
  const args = remote?.trim() && branch?.trim() ? ['pull', remote.trim(), branch.trim()] : ['pull'];
  const res = runGit(repoRoot, args);
  return { output: (res.stdout || res.stderr || 'Already up to date.').trim(), snapshot: openGitRepo(repoRoot) };
}

export function pushGitBranch(repoPath: string, remote?: string, branch?: string) {
  const repoRoot = resolveGitRoot(repoPath);
  const args = remote?.trim() && branch?.trim() ? ['push', '-u', remote.trim(), branch.trim()] : ['push'];
  const res = runGit(repoRoot, args);
  return { output: (res.stdout || res.stderr || 'Pushed successfully.').trim(), snapshot: openGitRepo(repoRoot) };
}

export function squashLastCommits(repoPath: string, count: number, message: string) {
  const repoRoot = resolveGitRoot(repoPath);
  if (!Number.isInteger(count) || count < 2) {
    throw new Error('Squash count must be at least 2');
  }
  if (!message.trim()) throw new Error('Squash commit message is required');
  runGit(repoRoot, ['reset', '--soft', `HEAD~${count}`]);
  const res = runGit(repoRoot, ['commit', '-m', message.trim()]);
  return { output: res.stdout.trim(), snapshot: openGitRepo(repoRoot) };
}

export function cherryPickCommit(repoPath: string, hash: string) {
  const repoRoot = resolveGitRoot(repoPath);
  if (!hash.trim()) throw new Error('Commit hash is required');
  const res = runGit(repoRoot, ['cherry-pick', hash.trim()]);
  return { output: (res.stdout || res.stderr).trim(), snapshot: openGitRepo(repoRoot) };
}

export function revertCommit(repoPath: string, hash: string) {
  const repoRoot = resolveGitRoot(repoPath);
  if (!hash.trim()) throw new Error('Commit hash is required');
  const res = runGit(repoRoot, ['revert', '--no-edit', hash.trim()]);
  return { output: (res.stdout || res.stderr).trim(), snapshot: openGitRepo(repoRoot) };
}

export function readConflictFile(repoPath: string, filePath: string): { content: string } {
  const repoRoot = resolveGitRoot(repoPath);
  const abs = resolveSafeRepoFile(repoRoot, filePath);
  if (!existsSync(abs)) throw new Error(`File not found: ${filePath}`);
  return { content: readFileSync(abs, 'utf8') };
}

export function resolveConflictFile(
  repoPath: string,
  filePath: string,
  resolution: 'ours' | 'theirs' | 'both' | 'custom',
  customContent?: string
) {
  const repoRoot = resolveGitRoot(repoPath);
  const abs = resolveSafeRepoFile(repoRoot, filePath);
  if (!existsSync(abs)) throw new Error(`File not found: ${filePath}`);
  if (resolution === 'custom' && typeof customContent === 'string') {
    writeFileSync(abs, customContent, 'utf8');
  } else {
    const raw = readFileSync(abs, 'utf8');
    const resolved = raw.replace(
      /<<<<<<<[^\r\n]*\r?\n([\s\S]*?)=======\r?\n([\s\S]*?)>>>>>>>[^\r\n]*(?:\r?\n)?/g,
      (_m, ours: string, theirs: string) => {
        if (resolution === 'ours') return ours;
        if (resolution === 'theirs') return theirs;
        return `${ours}${theirs}`;
      }
    );
    writeFileSync(abs, resolved, 'utf8');
  }
  runGit(repoRoot, ['add', '--', filePath]);
  return openGitRepo(repoRoot);
}

export function stashGitChanges(repoPath: string, message?: string) {
  const repoRoot = resolveGitRoot(repoPath);
  const args = message?.trim() ? ['stash', 'push', '-u', '-m', message.trim()] : ['stash', 'push', '-u'];
  const res = runGit(repoRoot, args);
  return { output: (res.stdout || res.stderr).trim(), snapshot: openGitRepo(repoRoot) };
}

export function applyGitStash(repoPath: string, index: number, pop = false) {
  const repoRoot = resolveGitRoot(repoPath);
  const res = runGit(repoRoot, ['stash', pop ? 'pop' : 'apply', `stash@{${index}}`]);
  return { output: (res.stdout || res.stderr).trim(), snapshot: openGitRepo(repoRoot) };
}

export function dropGitStash(repoPath: string, index: number) {
  const repoRoot = resolveGitRoot(repoPath);
  const res = runGit(repoRoot, ['stash', 'drop', `stash@{${index}}`]);
  return { output: (res.stdout || res.stderr).trim(), snapshot: openGitRepo(repoRoot) };
}

function classifyArea(filePath: string): string {
  const norm = filePath.replace(/\\/g, '/');
  if (norm.startsWith('src/client/tools/')) {
    const parts = norm.split('/');
    return `tool:${parts[3] ?? 'ui'}`;
  }
  if (norm.startsWith('src/client/')) return 'client';
  if (norm.startsWith('src/server/')) return 'server';
  if (norm.startsWith('src/shared/')) return 'shared';
  if (norm.startsWith('tests/')) return 'tests';
  if (norm.startsWith('.github/') || norm.startsWith('scripts/')) return 'ci-scripts';
  if (norm.endsWith('.md') || norm.startsWith('.agents/')) return 'docs';
  return 'config';
}

export function parseUnifiedDiff(diffText: string): DiffFileSummary[] {
  const files: DiffFileSummary[] = [];
  const lines = diffText.split(/\r?\n/);
  let current: DiffFileSummary | null = null;

  for (const line of lines) {
    if (line.startsWith('diff --git ')) {
      if (current) files.push(current);
      const match = line.match(/^diff --git a\/(.+?) b\/(.+)$/);
      const filePath = (match?.[2] ?? match?.[1] ?? 'unknown').trim();
      current = {
        path: filePath,
        status: 'modified',
        insertions: 0,
        deletions: 0,
        area: classifyArea(filePath),
      };
      continue;
    }
    if (!current) continue;
    if (line.startsWith('new file mode')) {
      current.status = 'added';
    } else if (line.startsWith('deleted file mode')) {
      current.status = 'deleted';
    } else if (line.startsWith('rename from ')) {
      current.status = 'renamed';
    } else if (line.startsWith('+') && !line.startsWith('+++')) {
      current.insertions++;
    } else if (line.startsWith('-') && !line.startsWith('---')) {
      current.deletions++;
    }
  }
  if (current) files.push(current);
  return files;
}

export function readWorkspaceGitDiff(options: {
  repoPath?: string;
  scope?: GitDiffScope;
  baseBranch?: string;
}): { branch: string; repoRoot: string; diffText: string; statusSummary: string } {
  const repoRoot = resolveGitRoot(options.repoPath);
  const branch = runGit(repoRoot, ['rev-parse', '--abbrev-ref', 'HEAD'], true).stdout.trim() || 'HEAD';
  const statusSummary = runGit(repoRoot, ['status', '--short'], true).stdout.trim();

  const scope = options.scope ?? 'all';
  let diffArgs = ['diff', 'HEAD'];
  if (scope === 'staged') diffArgs = ['diff', '--cached'];
  else if (scope === 'unstaged') diffArgs = ['diff'];
  else if (scope === 'branch') {
    const base = options.baseBranch?.trim() || 'main';
    diffArgs = ['diff', `${base}...HEAD`];
  }

  const diffRes = runGit(repoRoot, diffArgs, scope === 'all');
  if (!diffRes.ok && scope === 'all') {
    const unstaged = runGit(repoRoot, ['diff'], true);
    return { branch, repoRoot, diffText: unstaged.stdout, statusSummary };
  }

  return {
    branch,
    repoRoot,
    diffText: diffRes.stdout,
    statusSummary,
  };
}

export function draftGitArtifacts(options: {
  diffText: string;
  style?: GitCommitStyle;
  baseBranch?: string;
}): GitDraftResult {
  const raw = options.diffText ?? '';
  if (!raw.trim()) {
    throw new Error('Diff text is empty. Load a git diff or paste a unified diff first.');
  }

  const files = parseUnifiedDiff(raw);
  if (files.length === 0) {
    throw new Error('No "diff --git" file headers found in the provided diff.');
  }

  const insertions = files.reduce((s, f) => s + f.insertions, 0);
  const deletions = files.reduce((s, f) => s + f.deletions, 0);
  const areas = Array.from(new Set(files.map((f) => f.area)));
  const added = files.filter((f) => f.status === 'added');
  const modified = files.filter((f) => f.status === 'modified');
  const deleted = files.filter((f) => f.status === 'deleted');

  const onlyTests = files.every((f) => f.area === 'tests');
  const onlyDocs = files.every((f) => f.area === 'docs');
  const onlyCi = files.every((f) => f.area === 'ci-scripts' || f.area === 'config');
  const hasFixCue = /\b(fix|bug|error|fallback|retry|timeout|ssl|tls)\b/i.test(raw);

  let inferredType = 'feat';
  if (onlyTests) inferredType = 'test';
  else if (onlyDocs) inferredType = 'docs';
  else if (onlyCi) inferredType = 'chore';
  else if (added.length === 0 && hasFixCue) inferredType = 'fix';
  else if (added.length === 0 && deletions > insertions) inferredType = 'refactor';

  const toolArea = areas.find((a) => a.startsWith('tool:'));
  const inferredScope = toolArea
    ? toolArea.replace('tool:', '')
    : areas[0] ?? 'core';

  const primaryAction =
    added.length > 0
      ? `add ${added.length === 1 ? added[0]!.path.split('/').pop() : `${added.length} new files`}`
      : `update ${modified.length === 1 ? modified[0]!.path.split('/').pop() : `${files.length} files`}`;

  const style = options.style ?? 'conventional';
  const bulletLines = files
    .slice(0, 12)
    .map((f) => `- ${f.status}: \`${f.path}\` (+${f.insertions}/-${f.deletions})`)
    .join('\n');

  let commitMessage = '';
  if (style === 'simple') {
    commitMessage = `${primaryAction.charAt(0).toUpperCase() + primaryAction.slice(1)} across ${areas.join(', ')}`;
  } else if (style === 'detailed') {
    commitMessage = `${inferredType}(${inferredScope}): ${primaryAction}\n\nSummary:\n- Modified ${files.length} file(s) (+${insertions} / -${deletions}) across ${areas.join(', ')}\n\nChanges:\n${bulletLines}`;
  } else {
    commitMessage = `${inferredType}(${inferredScope}): ${primaryAction}\n\n${bulletLines}`;
  }

  const areaSections = areas
    .map((area) => {
      const group = files.filter((f) => f.area === area);
      const list = group.map((f) => `  - \`${f.path}\` (${f.status}, +${f.insertions}/-${f.deletions})`).join('\n');
      return `- **${area}** (${group.length} file${group.length === 1 ? '' : 's'})\n${list}`;
    })
    .join('\n');

  const prDescription = [
    `## Summary`,
    `${inferredType === 'fix' ? 'Fixes' : 'Implements'} updates in **${inferredScope}** touching **${files.length}** file(s) (+${insertions} / -${deletions}).`,
    ``,
    `## Changes by Area`,
    areaSections,
    ``,
    `## Verification`,
    `- [ ] \`npx tsc --noEmit\``,
    `- [ ] \`npm run test:summary\``,
    `- [ ] \`npm run bundle\``,
  ].join('\n');

  const releaseLines: string[] = [
    `## Release Notes`,
    ``,
    `**Scope:** \`${inferredScope}\` · **Files Changed:** ${files.length} (+${insertions} / -${deletions})`,
    ``,
  ];
  if (added.length > 0) {
    releaseLines.push(`### Added`);
    for (const f of added) releaseLines.push(`- \`${f.path}\``);
    releaseLines.push('');
  }
  if (modified.length > 0) {
    releaseLines.push(`### Changed / Fixed`);
    for (const f of modified) releaseLines.push(`- \`${f.path}\` (+${f.insertions}/-${f.deletions})`);
    releaseLines.push('');
  }
  if (deleted.length > 0) {
    releaseLines.push(`### Removed`);
    for (const f of deleted) releaseLines.push(`- \`${f.path}\``);
    releaseLines.push('');
  }

  return {
    commitMessage,
    prDescription,
    releaseNotes: releaseLines.join('\n').trim(),
    stats: {
      filesChanged: files.length,
      insertions,
      deletions,
      inferredType,
      inferredScope,
      areas,
      files,
    },
  };
}
