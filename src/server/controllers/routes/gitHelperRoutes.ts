import type { FastifyInstance } from 'fastify';
import type { GitCommitStyle, GitDiffScope } from '../gitHelperService.js';
import { registerGuardedRoutes } from './featureGuard.js';

let svcPromise: Promise<typeof import('../gitHelperService.js')> | null = null;
const loadSvc = () => (svcPromise ??= import('../gitHelperService.js'));

export function registerGitHelperRoutes(app: FastifyInstance): void {
  registerGuardedRoutes(app, 'gitHelper', (scoped) => {
    scoped.get('/git-helper/repos', async () => {
      const { listSavedGitRepos } = await loadSvc();
      return { repos: listSavedGitRepos() };
    });

    scoped.post('/git-helper/repos/remove', async (req) => {
      const body = (req.body ?? {}) as { repoPath?: string };
      const { removeSavedGitRepo } = await loadSvc();
      return { repos: removeSavedGitRepo(body.repoPath ?? '') };
    });

    scoped.post('/git-helper/open', async (req, reply) => {
      const body = (req.body ?? {}) as { repoPath?: string };
      try {
        const { openGitRepo } = await loadSvc();
        return openGitRepo(body.repoPath);
      } catch (err) {
        return reply.code(400).send({ error: err instanceof Error ? err.message : 'Failed to open git repo' });
      }
    });

    scoped.post('/git-helper/stage', async (req, reply) => {
      const body = (req.body ?? {}) as { repoPath: string; paths?: string[] };
      try {
        const { stageGitFiles } = await loadSvc();
        return stageGitFiles(body.repoPath, body.paths);
      } catch (err) {
        return reply.code(400).send({ error: err instanceof Error ? err.message : 'Failed to stage files' });
      }
    });

    scoped.post('/git-helper/unstage', async (req, reply) => {
      const body = (req.body ?? {}) as { repoPath: string; paths?: string[] };
      try {
        const { unstageGitFiles } = await loadSvc();
        return unstageGitFiles(body.repoPath, body.paths);
      } catch (err) {
        return reply.code(400).send({ error: err instanceof Error ? err.message : 'Failed to unstage files' });
      }
    });

    scoped.post('/git-helper/file-diff', async (req, reply) => {
      const body = (req.body ?? {}) as { repoPath: string; filePath: string; staged?: boolean; untracked?: boolean };
      try {
        const { getFileDiff } = await loadSvc();
        return { diffText: getFileDiff(body.repoPath, body.filePath, body.staged, body.untracked) };
      } catch (err) {
        return reply.code(400).send({ error: err instanceof Error ? err.message : 'Failed to load file diff' });
      }
    });

    scoped.post('/git-helper/discard', async (req, reply) => {
      const body = (req.body ?? {}) as { repoPath: string; filePath: string; untracked?: boolean };
      try {
        const { discardGitChanges } = await loadSvc();
        return discardGitChanges(body.repoPath, body.filePath, body.untracked);
      } catch (err) {
        return reply.code(400).send({ error: err instanceof Error ? err.message : 'Discard failed' });
      }
    });

    scoped.post('/git-helper/commit-details', async (req, reply) => {
      const body = (req.body ?? {}) as { repoPath: string; hash: string };
      try {
        const { getCommitDetails } = await loadSvc();
        return getCommitDetails(body.repoPath, body.hash);
      } catch (err) {
        return reply.code(400).send({ error: err instanceof Error ? err.message : 'Failed to load commit details' });
      }
    });

    scoped.post('/git-helper/delete-branch', async (req, reply) => {
      const body = (req.body ?? {}) as { repoPath: string; branch: string; force?: boolean };
      try {
        const { deleteGitBranch } = await loadSvc();
        return deleteGitBranch(body.repoPath, body.branch, body.force);
      } catch (err) {
        return reply.code(400).send({ error: err instanceof Error ? err.message : 'Delete branch failed' });
      }
    });

    scoped.post('/git-helper/rebase', async (req, reply) => {
      const body = (req.body ?? {}) as { repoPath: string; ontoBranch: string };
      try {
        const { rebaseGitBranch } = await loadSvc();
        return rebaseGitBranch(body.repoPath, body.ontoBranch);
      } catch (err) {
        return reply.code(400).send({ error: err instanceof Error ? err.message : 'Rebase failed' });
      }
    });

    scoped.post('/git-helper/fetch', async (req, reply) => {
      const body = (req.body ?? {}) as { repoPath: string };
      try {
        const { fetchGitRemote } = await loadSvc();
        return fetchGitRemote(body.repoPath);
      } catch (err) {
        return reply.code(400).send({ error: err instanceof Error ? err.message : 'Fetch failed' });
      }
    });

    scoped.post('/git-helper/stash/create', async (req, reply) => {
      const body = (req.body ?? {}) as { repoPath: string; message?: string };
      try {
        const { stashGitChanges } = await loadSvc();
        return stashGitChanges(body.repoPath, body.message);
      } catch (err) {
        return reply.code(400).send({ error: err instanceof Error ? err.message : 'Stash failed' });
      }
    });

    scoped.post('/git-helper/stash/apply', async (req, reply) => {
      const body = (req.body ?? {}) as { repoPath: string; index: number; pop?: boolean };
      try {
        const { applyGitStash } = await loadSvc();
        return applyGitStash(body.repoPath, body.index, body.pop);
      } catch (err) {
        return reply.code(400).send({ error: err instanceof Error ? err.message : 'Stash apply failed' });
      }
    });

    scoped.post('/git-helper/stash/drop', async (req, reply) => {
      const body = (req.body ?? {}) as { repoPath: string; index: number };
      try {
        const { dropGitStash } = await loadSvc();
        return dropGitStash(body.repoPath, body.index);
      } catch (err) {
        return reply.code(400).send({ error: err instanceof Error ? err.message : 'Stash drop failed' });
      }
    });

    scoped.post('/git-helper/commit', async (req, reply) => {
      const body = (req.body ?? {}) as { repoPath: string; message: string };
      try {
        const { commitGitChanges } = await loadSvc();
        return commitGitChanges(body.repoPath, body.message);
      } catch (err) {
        return reply.code(400).send({ error: err instanceof Error ? err.message : 'Commit failed' });
      }
    });

    scoped.post('/git-helper/commit-diff', async (req, reply) => {
      const body = (req.body ?? {}) as { repoPath: string; hash: string };
      try {
        const { getCommitDiff } = await loadSvc();
        return { diffText: getCommitDiff(body.repoPath, body.hash) };
      } catch (err) {
        return reply.code(400).send({ error: err instanceof Error ? err.message : 'Failed to load commit diff' });
      }
    });

    scoped.post('/git-helper/compare', async (req, reply) => {
      const body = (req.body ?? {}) as { repoPath: string; baseRef: string; targetRef: string };
      try {
        const { compareGitRefs } = await loadSvc();
        return compareGitRefs(body.repoPath, body.baseRef, body.targetRef);
      } catch (err) {
        return reply.code(400).send({ error: err instanceof Error ? err.message : 'Compare failed' });
      }
    });

    scoped.post('/git-helper/checkout', async (req, reply) => {
      const body = (req.body ?? {}) as { repoPath: string; branch: string; createNew?: boolean; startPoint?: string };
      try {
        const { checkoutGitBranch } = await loadSvc();
        return checkoutGitBranch(body.repoPath, body.branch, body.createNew, body.startPoint);
      } catch (err) {
        return reply.code(400).send({ error: err instanceof Error ? err.message : 'Checkout failed' });
      }
    });

    scoped.post('/git-helper/merge', async (req, reply) => {
      const body = (req.body ?? {}) as { repoPath: string; sourceBranch: string };
      try {
        const { mergeGitBranch } = await loadSvc();
        return mergeGitBranch(body.repoPath, body.sourceBranch);
      } catch (err) {
        return reply.code(400).send({ error: err instanceof Error ? err.message : 'Merge failed' });
      }
    });

    scoped.post('/git-helper/pull', async (req, reply) => {
      const body = (req.body ?? {}) as { repoPath: string; remote?: string; branch?: string };
      try {
        const { pullGitBranch } = await loadSvc();
        return pullGitBranch(body.repoPath, body.remote, body.branch);
      } catch (err) {
        return reply.code(400).send({ error: err instanceof Error ? err.message : 'Pull failed' });
      }
    });

    scoped.post('/git-helper/push', async (req, reply) => {
      const body = (req.body ?? {}) as { repoPath: string; remote?: string; branch?: string };
      try {
        const { pushGitBranch } = await loadSvc();
        return pushGitBranch(body.repoPath, body.remote, body.branch);
      } catch (err) {
        return reply.code(400).send({ error: err instanceof Error ? err.message : 'Push failed' });
      }
    });

    scoped.post('/git-helper/squash', async (req, reply) => {
      const body = (req.body ?? {}) as { repoPath: string; count: number; message: string };
      try {
        const { squashLastCommits } = await loadSvc();
        return squashLastCommits(body.repoPath, Number(body.count), body.message);
      } catch (err) {
        return reply.code(400).send({ error: err instanceof Error ? err.message : 'Squash failed' });
      }
    });

    scoped.post('/git-helper/cherry-pick', async (req, reply) => {
      const body = (req.body ?? {}) as { repoPath: string; hash: string };
      try {
        const { cherryPickCommit } = await loadSvc();
        return cherryPickCommit(body.repoPath, body.hash);
      } catch (err) {
        return reply.code(400).send({ error: err instanceof Error ? err.message : 'Cherry-pick failed' });
      }
    });

    scoped.post('/git-helper/revert', async (req, reply) => {
      const body = (req.body ?? {}) as { repoPath: string; hash: string };
      try {
        const { revertCommit } = await loadSvc();
        return revertCommit(body.repoPath, body.hash);
      } catch (err) {
        return reply.code(400).send({ error: err instanceof Error ? err.message : 'Revert failed' });
      }
    });

    scoped.post('/git-helper/conflict/read', async (req, reply) => {
      const body = (req.body ?? {}) as { repoPath: string; filePath: string };
      try {
        const { readConflictFile } = await loadSvc();
        return readConflictFile(body.repoPath, body.filePath);
      } catch (err) {
        return reply.code(400).send({ error: err instanceof Error ? err.message : 'Failed to read conflict file' });
      }
    });

    scoped.post('/git-helper/conflict/resolve', async (req, reply) => {
      const body = (req.body ?? {}) as {
        repoPath: string;
        filePath: string;
        resolution: 'ours' | 'theirs' | 'both' | 'custom';
        customContent?: string;
      };
      try {
        const { resolveConflictFile } = await loadSvc();
        return resolveConflictFile(body.repoPath, body.filePath, body.resolution, body.customContent);
      } catch (err) {
        return reply.code(400).send({ error: err instanceof Error ? err.message : 'Failed to resolve conflict' });
      }
    });

    scoped.post('/git-helper/read-diff', async (req, reply) => {
      const body = (req.body ?? {}) as { repoPath?: string; scope?: GitDiffScope; baseBranch?: string };
      try {
        const { readWorkspaceGitDiff } = await loadSvc();
        return readWorkspaceGitDiff(body);
      } catch (err) {
        return reply.code(400).send({
          error: err instanceof Error ? err.message : 'Failed to read git diff',
        });
      }
    });

    scoped.post('/git-helper/draft', async (req, reply) => {
      const body = (req.body ?? {}) as { diffText?: string; style?: GitCommitStyle; baseBranch?: string };
      try {
        const { draftGitArtifacts } = await loadSvc();
        return draftGitArtifacts({
          diffText: body.diffText ?? '',
          style: body.style,
          baseBranch: body.baseBranch,
        });
      } catch (err) {
        return reply.code(400).send({
          error: err instanceof Error ? err.message : 'Failed to draft git artifacts',
        });
      }
    });
  });
}
