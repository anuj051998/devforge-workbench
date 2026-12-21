import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  checkoutGitBranch,
  commitGitChanges,
  compareGitRefs,
  draftGitArtifacts,
  getCommitDiff,
  listSavedGitRepos,
  mergeGitBranch,
  openGitRepo,
  parseUnifiedDiff,
  readWorkspaceGitDiff,
  removeSavedGitRepo,
  stageGitFiles,
  unstageGitFiles,
} from '../../src/server/controllers/gitHelperService.js';

const SAMPLE_DIFF = `diff --git a/src/client/tools/git-helper/GitHelperTool.tsx b/src/client/tools/git-helper/GitHelperTool.tsx
new file mode 100644
index 0000000..1111111
--- /dev/null
+++ b/src/client/tools/git-helper/GitHelperTool.tsx
@@ -0,0 +1,4 @@
+export function GitHelperTool() {
+  return null;
+}
diff --git a/src/server/httpRunner.ts b/src/server/httpRunner.ts
index 1111111..2222222 100644
--- a/src/server/httpRunner.ts
+++ b/src/server/httpRunner.ts
@@ -10,1 +10,2 @@
-const x = 1;
+const x = 2;
+const y = 3;
`;

test('parseUnifiedDiff extracts file statuses, areas, and line counts', () => {
  const files = parseUnifiedDiff(SAMPLE_DIFF);
  assert.equal(files.length, 2);
  assert.equal(files[0]?.status, 'added');
  assert.equal(files[0]?.area, 'tool:git-helper');
  assert.equal(files[0]?.insertions, 3);
  assert.equal(files[1]?.status, 'modified');
  assert.equal(files[1]?.insertions, 2);
  assert.equal(files[1]?.deletions, 1);
});

test('draftGitArtifacts generates commit message, PR description, and release notes', () => {
  const draft = draftGitArtifacts({ diffText: SAMPLE_DIFF, style: 'conventional' });
  assert.ok(draft.commitMessage.startsWith('feat(git-helper):'));
  assert.ok(draft.prDescription.includes('## Summary'));
  assert.ok(draft.prDescription.includes('tool:git-helper'));
  assert.ok(draft.releaseNotes.includes('### Added'));
  assert.equal(draft.stats.filesChanged, 2);

  assert.throws(() => draftGitArtifacts({ diffText: '   ' }), /empty/i);
});

test('readWorkspaceGitDiff reads current git repo metadata cleanly', () => {
  const res = readWorkspaceGitDiff({ scope: 'all' });
  assert.ok(res.branch.length > 0);
  assert.ok(res.repoRoot.length > 0);
});

test('openGitRepo, stage, unstage, commit, history, branch, compare, and merge work on a real git repo', async () => {
  const tmpRepo = await fs.mkdtemp(path.join(os.tmpdir(), 'devforge-git-'));
  const git = (args: string[]) => {
    const r = spawnSync('git', args, { cwd: tmpRepo, encoding: 'utf8' });
    if (r.status !== 0) throw new Error(r.stderr || r.stdout);
    return r.stdout.trim();
  };

  try {
    git(['init', '-b', 'main']);
    git(['config', 'user.email', 'test@devforge.local']);
    git(['config', 'user.name', 'DevForge Test']);
    await fs.writeFile(path.join(tmpRepo, 'README.md'), '# Init\n', 'utf8');
    git(['add', '.']);
    git(['commit', '-m', 'chore: initial commit']);

    const snap1 = openGitRepo(tmpRepo);
    assert.equal(snap1.branch, 'main');
    assert.equal(snap1.history.length, 1);
    assert.ok(listSavedGitRepos().includes(snap1.repoRoot));

    await fs.writeFile(path.join(tmpRepo, 'feature.txt'), 'hello\n', 'utf8');
    const staged = stageGitFiles(snap1.repoRoot, ['feature.txt']);
    assert.ok(staged.statusFiles.some((f) => f.path === 'feature.txt' && f.staged === 'A'));

    const unstaged = unstageGitFiles(snap1.repoRoot, ['feature.txt']);
    assert.ok(unstaged.statusFiles.some((f) => f.path === 'feature.txt' && f.untracked));

    checkoutGitBranch(snap1.repoRoot, 'feat/demo', true);
    stageGitFiles(snap1.repoRoot, ['feature.txt']);
    const committed = commitGitChanges(snap1.repoRoot, 'feat: add feature.txt');
    assert.equal(committed.snapshot.branch, 'feat/demo');
    assert.equal(committed.snapshot.history.length, 2);

    const diffShow = getCommitDiff(snap1.repoRoot, committed.snapshot.history[0]!.hash);
    assert.ok(diffShow.includes('feature.txt'));

    const cmp = compareGitRefs(snap1.repoRoot, 'main', 'feat/demo');
    assert.ok(cmp.diffText.includes('feature.txt'));

    checkoutGitBranch(snap1.repoRoot, 'main', false);
    const merged = mergeGitBranch(snap1.repoRoot, 'feat/demo');
    assert.equal(merged.snapshot.history.length, 2);

    removeSavedGitRepo(snap1.repoRoot);
  } finally {
    await fs.rm(tmpRepo, { recursive: true, force: true });
  }
});
