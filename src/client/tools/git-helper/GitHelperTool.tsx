import {
  Archive,
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpFromLine,
  Check,
  Copy,
  FolderOpen,
  GitBranch,
  GitCompare,
  GitMerge,
  History,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { api } from '../../api';
import { useContextProvider } from '../../components/ContextMenuProvider';
import { DiffViewer } from '../../components/shared/DiffViewer';
import { LoadingSpinner } from '../../components/shared/LoadingSpinner';
import { useClipboard, useDebouncedValue } from '../../hooks';
import {
  AppSelect,
  Badge,
  Button,
  Callout,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ScrollArea,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  TextArea,
  TextField,
} from '../../components/shared/ui';
import { useToast } from '../../components/ToastProvider';

type CommitStyle = 'conventional' | 'simple' | 'detailed';
type RepoSnapshot = Awaited<ReturnType<typeof api.openGitRepo>>;
type DraftState = Awaited<ReturnType<typeof api.draftGitArtifacts>>;
type CommitDetails = Awaited<ReturnType<typeof api.getGitCommitDetails>>;
type CompareResult = Awaited<ReturnType<typeof api.compareGitRefs>>;

/** Git Helper: full local Git workbench (repo history, grouped changes + discard/stash/commit, history inspector, branch compare, merge/rebase/pull/push, and diff drafting). */
export function GitHelperTool() {
  const [savedRepos, setSavedRepos] = useState<string[]>([]);
  const [repoInput, setRepoInput] = useState('');
  const [repo, setRepo] = useState<RepoSnapshot | null>(null);
  const [mainTab, setMainTab] = useState('changes');
  const [busyLabel, setBusyLabel] = useState('');
  const [error, setError] = useState('');
  const [cmdOutput, setCmdOutput] = useState('');

  // Changes & Commit state
  const [selectedFile, setSelectedFile] = useState<{ path: string; staged: boolean; untracked: boolean } | null>(null);
  const [diffText, setDiffText] = useState('');
  const [manualCommitMsg, setManualCommitMsg] = useState('');
  const [style, setStyle] = useState<CommitStyle>('conventional');
  const [changesDraft, setChangesDraft] = useState<DraftState | null>(null);
  const [changesDraftTab, setChangesDraftTab] = useState('commit');

  // History state
  const [historyFilter, setHistoryFilter] = useState('');
  const [commitDetails, setCommitDetails] = useState<CommitDetails | null>(null);
  const [squashCount, setSquashCount] = useState(2);
  const [squashMessage, setSquashMessage] = useState('');
  const [branchFromCommitName, setBranchFromCommitName] = useState('');

  // Conflict state
  const [conflictTarget, setConflictTarget] = useState<{ path: string; content: string } | null>(null);

  // Remote Pull/Push state
  const [remoteName, setRemoteName] = useState('origin');

  // Compare state
  const [compareBase, setCompareBase] = useState('main');
  const [compareTarget, setCompareTarget] = useState('HEAD');
  const [compareResult, setCompareResult] = useState<CompareResult | null>(null);
  const [compareDraft, setCompareDraft] = useState<DraftState | null>(null);
  const [compareDraftTab, setCompareDraftTab] = useState('pr');

  // Branches & Stash state
  const [newBranchName, setNewBranchName] = useState('');
  const [mergeSource, setMergeSource] = useState('');
  const [stashMessage, setStashMessage] = useState('');
  const { notify } = useToast();
  const { getContextMenuProps } = useContextProvider();
  const { copy: copyToClipboard } = useClipboard();
  const debouncedHistoryFilter = useDebouncedValue(historyFilter, 150);

  useEffect(() => {
    api.getGitRepos().then((res) => {
      setSavedRepos(res.repos ?? []);
      if (res.repos?.[0] && !repoInput) setRepoInput(res.repos[0]);
    }).catch(() => {});
  }, []);

  const applySnapshot = (snap: RepoSnapshot) => {
    setRepo(snap);
    setSavedRepos(snap.savedRepos);
    setRepoInput(snap.repoRoot);
    setSelectedFile(null);
    setDiffText([snap.stagedDiff, snap.unstagedDiff].filter(Boolean).join('\n'));
    if (snap.branches.includes('main')) setCompareBase('main');
    else if (snap.branches[0]) setCompareBase(snap.branches[0]);
    setCompareTarget(snap.branch);
    const otherBranch = snap.branches.find((b) => b !== snap.branch) ?? '';
    setMergeSource(otherBranch);
  };

  const handleOpenRepo = async (target?: string) => {
    const pathToOpen = (target ?? repoInput).trim() || undefined;
    setBusyLabel('Opening git repository...');
    setError('');
    try {
      const snap = await api.openGitRepo(pathToOpen);
      applySnapshot(snap);
      notify(`Opened ${snap.repoRoot} (${snap.branch})`, 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to open repository');
    } finally {
      setBusyLabel('');
    }
  };

  const handleBrowse = async () => {
    const res = await api.pickFolder();
    if (res.folderPath) {
      setRepoInput(res.folderPath);
      await handleOpenRepo(res.folderPath);
    }
  };

  const handleInspectFile = async (filePath: string, staged: boolean, untracked: boolean) => {
    if (!repo) return;
    setSelectedFile({ path: filePath, staged, untracked });
    setBusyLabel(`Loading diff for ${filePath}...`);
    try {
      const res = await api.getGitFileDiff(repo.repoRoot, filePath, staged, untracked);
      setDiffText(res.diffText);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load file diff');
    } finally {
      setBusyLabel('');
    }
  };

  const handleGenerate = async (sourceDiff = diffText) => {
    setBusyLabel('Drafting commit, PR & release notes...');
    setError('');
    try {
      const res = await api.draftGitArtifacts({ diffText: sourceDiff, style });
      setChangesDraft(res);
      setManualCommitMsg(res.commitMessage);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to draft git artifacts');
    } finally {
      setBusyLabel('');
    }
  };

  const runRepoAction = async (label: string, fn: () => Promise<RepoSnapshot>) => {
    setBusyLabel(label);
    setError('');
    try {
      const snap = await fn();
      applySnapshot(snap);
    } catch (err) {
      setError(err instanceof Error ? err.message : `${label} failed`);
    } finally {
      setBusyLabel('');
    }
  };

  const runOutputAction = async (
    label: string,
    fn: () => Promise<{ output: string; snapshot: RepoSnapshot }>
  ) => {
    setBusyLabel(label);
    setError('');
    try {
      const res = await fn();
      setCmdOutput(res.output || 'Done.');
      applySnapshot(res.snapshot);
      notify(`${label.replace('...', '')} complete`, 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : `${label} failed`);
    } finally {
      setBusyLabel('');
    }
  };

  const handleCommit = async (andPush = false) => {
    if (!repo || !manualCommitMsg.trim()) return;
    setBusyLabel(andPush ? 'Committing & pushing...' : 'Creating commit...');
    setError('');
    try {
      const res = await api.commitGitChanges(repo.repoRoot, manualCommitMsg);
      let out = res.output || 'Committed cleanly.';
      let latestSnap = res.snapshot;
      if (andPush) {
        const pushRes = await api.pushGitBranch(repo.repoRoot);
        out = `${out}\n${pushRes.output}`;
        latestSnap = pushRes.snapshot;
      }
      setCmdOutput(out);
      setManualCommitMsg('');
      setChangesDraft(null);
      applySnapshot(latestSnap);
      notify(andPush ? 'Committed & pushed' : 'Committed changes', 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Commit failed');
    } finally {
      setBusyLabel('');
    }
  };

  const handleSelectCommit = async (hash: string) => {
    if (!repo) return;
    setBusyLabel('Loading commit details...');
    try {
      const details = await api.getGitCommitDetails(repo.repoRoot, hash);
      setCommitDetails(details);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load commit details');
    } finally {
      setBusyLabel('');
    }
  };

  const handleCompare = async () => {
    if (!repo) return;
    setBusyLabel(`Comparing ${compareBase} vs ${compareTarget}...`);
    setError('');
    try {
      const res = await api.compareGitRefs(repo.repoRoot, compareBase, compareTarget);
      setCompareResult(res);
      if (res.diffText.trim()) {
        const d = await api.draftGitArtifacts({ diffText: res.diffText, style });
        setCompareDraft(d);
        setCompareDraftTab('pr');
      } else {
        setCompareDraft(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Compare failed');
    } finally {
      setBusyLabel('');
    }
  };

  const copyText = (text: string, label: string) => {
    void copyToClipboard(text, { toastMessage: `Copied ${label} to clipboard` });
  };

  const conflictedFiles = useMemo(
    () => (repo?.statusFiles ?? []).filter((f) => Boolean(f.conflicted)),
    [repo?.statusFiles]
  );
  const stagedFiles = useMemo(
    () => (repo?.statusFiles ?? []).filter((f) => Boolean(f.staged) && !f.conflicted),
    [repo?.statusFiles]
  );
  const unstagedFiles = useMemo(
    () => (repo?.statusFiles ?? []).filter((f) => Boolean(f.unstaged) && !f.untracked && !f.conflicted),
    [repo?.statusFiles]
  );
  const untrackedFiles = useMemo(
    () => (repo?.statusFiles ?? []).filter((f) => f.untracked),
    [repo?.statusFiles]
  );
  const filteredHistory = useMemo(() => {
    const q = debouncedHistoryFilter.trim().toLowerCase();
    if (!q) return repo?.history ?? [];
    return (repo?.history ?? []).filter(
      (c) =>
        c.subject.toLowerCase().includes(q) ||
        c.author.toLowerCase().includes(q) ||
        c.shortHash.toLowerCase().includes(q)
    );
  }, [repo?.history, debouncedHistoryFilter]);

  return (
    <div className="flex h-full flex-col gap-3 overflow-y-auto p-4 text-xs">
      {/* Repo Selection & History Bar */}
      <Card>
        <CardContent className="flex flex-wrap items-center gap-2 p-3">
          <div className="flex items-center gap-2 pr-2">
            <GitBranch className="h-4 w-4 text-indigo-400" />
            <span className="text-sm font-semibold text-zinc-100">Git Helper</span>
            {repo && <Badge variant="primary">{repo.branch}</Badge>}
            {repo && repo.upstream && (
              <Badge variant="neutral">
                ↑{repo.ahead} ↓{repo.behind}
              </Badge>
            )}
          </div>

          {savedRepos.length > 0 && (
            <AppSelect
              ariaLabel="Historical git repositories"
              value={savedRepos.includes(repoInput) ? repoInput : '__pick__'}
              onValueChange={(val) => {
                if (val !== '__pick__') {
                  setRepoInput(val);
                  void handleOpenRepo(val);
                }
              }}
              options={[
                { value: '__pick__', label: 'Recent Repos...', disabled: true },
                ...savedRepos.map((r) => ({ value: r, label: r })),
              ]}
              className="max-w-[260px]"
            />
          )}

          <TextField
            mono
            id="git-repo-path"
            name="gitRepoPath"
            value={repoInput}
            onChange={(e) => setRepoInput(e.target.value)}
            placeholder="Select or paste local git repository path..."
            className="min-w-[220px] flex-1"
            aria-label="Repository path"
          />

          <Button variant="outline" onClick={handleBrowse}>
            <FolderOpen className="h-3.5 w-3.5" /> Browse
          </Button>
          <Button variant="primary" loading={Boolean(busyLabel)} onClick={() => handleOpenRepo()}>
            <RefreshCw className="h-3.5 w-3.5" /> {repo ? 'Refresh Repo' : 'Open Repo'}
          </Button>
          {repo && (
            <>
              <Button
                variant="outline"
                onClick={() => runOutputAction('Fetching remotes...', () => api.fetchGitRemote(repo.repoRoot))}
              >
                <RefreshCw className="h-3.5 w-3.5" /> Fetch
              </Button>
              <Button
                variant="outline"
                onClick={() =>
                  runOutputAction(`Pulling ${remoteName}/${repo.branch}...`, () =>
                    api.pullGitBranch(repo.repoRoot, remoteName, repo.branch)
                  )
                }
              >
                <ArrowDownToLine className="h-3.5 w-3.5" /> Pull {remoteName}
              </Button>
              <Button
                variant="secondary"
                onClick={() =>
                  runOutputAction(`Pushing ${remoteName}/${repo.branch}...`, () =>
                    api.pushGitBranch(repo.repoRoot, remoteName, repo.branch)
                  )
                }
              >
                <ArrowUpFromLine className="h-3.5 w-3.5" /> Push
              </Button>
            </>
          )}
        </CardContent>
      </Card>

      {busyLabel && <LoadingSpinner showTimer label={busyLabel} />}

      {error && (
        <Callout variant="danger" title="Git Error">
          {error}
        </Callout>
      )}
      {cmdOutput && (
        <Callout variant="success" title="Git Output">
          <pre className="whitespace-pre-wrap font-mono text-[11px]">{cmdOutput}</pre>
        </Callout>
      )}

      {repo && (
        <Tabs value={mainTab} onValueChange={setMainTab} className="flex flex-col gap-3">
          <TabsList>
            <TabsTrigger value="changes">
              Changes &amp; Commit ({repo.statusFiles.length})
            </TabsTrigger>
            <TabsTrigger value="history">
              <History className="h-3.5 w-3.5" /> History ({repo.history.length})
            </TabsTrigger>
            <TabsTrigger value="compare">
              <GitCompare className="h-3.5 w-3.5" /> Compare
            </TabsTrigger>
            <TabsTrigger value="branches">
              <GitMerge className="h-3.5 w-3.5" /> Branches, Merge, Pull, Push &amp; Stash
            </TabsTrigger>
          </TabsList>

          {/* TAB 1: Changes, Commit & Drafts */}
          <TabsContent value="changes" className="mt-0 flex flex-col gap-3">
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
              {/* Left Column: Grouped Working Tree + Commit Box */}
              <div className="flex flex-col gap-3">
                <Card>
                  <CardHeader className="flex-row items-center justify-between py-2">
                    <CardTitle>Working Tree ({repo.statusFiles.length})</CardTitle>
                    <div className="flex gap-1">
                      <Button
                        size="xs"
                        variant="secondary"
                        onClick={() => runRepoAction('Staging all...', () => api.stageGitFiles(repo.repoRoot))}
                      >
                        Stage All
                      </Button>
                      <Button
                        size="xs"
                        variant="outline"
                        onClick={() => runRepoAction('Unstaging all...', () => api.unstageGitFiles(repo.repoRoot))}
                      >
                        Unstage All
                      </Button>
                    </div>
                  </CardHeader>
                  <CardContent className="p-2">
                    <ScrollArea className="h-72 pr-3">
                      {repo.statusFiles.length === 0 ? (
                        <div className="p-4 text-center text-zinc-500">Working tree clean.</div>
                      ) : (
                        <div className="space-y-3">
                          {conflictedFiles.length > 0 && (
                            <div className="space-y-1">
                              <div className="px-1 text-[10px] font-semibold uppercase tracking-wider text-rose-400">
                                Merge Conflicts ({conflictedFiles.length})
                              </div>
                              {conflictedFiles.map((f) => (
                                <div
                                  key={`c-${f.path}`}
                                  className="flex items-center justify-between gap-1 rounded border border-rose-500/40 bg-rose-500/10 px-2 py-1 font-mono text-[11px]"
                                >
                                  <span className="min-w-0 flex-1 truncate text-rose-200">{f.path}</span>
                                  <Button
                                    size="xs"
                                    variant="danger"
                                    onClick={async () => {
                                      const res = await api.readGitConflict(repo.repoRoot, f.path);
                                      setConflictTarget({ path: f.path, content: res.content });
                                    }}
                                  >
                                    Resolve
                                  </Button>
                                </div>
                              ))}
                            </div>
                          )}

                          {stagedFiles.length > 0 && (
                            <div className="space-y-1">
                              <div className="px-1 text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
                                Staged Changes ({stagedFiles.length})
                              </div>
                              {stagedFiles.map((f) => (
                                <div
                                  key={`s-${f.path}`}
                                  {...getContextMenuProps([
                                    {
                                      title: f.path,
                                      items: [
                                        { id: 'git-diff-s', label: 'Inspect Diff', onClick: () => handleInspectFile(f.path, true, false) },
                                        { id: 'git-unstage', label: 'Unstage File', onClick: () => runRepoAction('Unstaging...', () => api.unstageGitFiles(repo.repoRoot, [f.path])) },
                                      ],
                                    },
                                  ])}
                                  className={`flex items-center justify-between gap-1 overflow-hidden rounded border px-2 py-1 font-mono text-[11px] ${
                                    selectedFile?.path === f.path && selectedFile.staged
                                      ? 'border-indigo-500/60 bg-indigo-500/10'
                                      : 'border-zinc-800/70'
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={() => handleInspectFile(f.path, true, false)}
                                    className="min-w-0 flex-1 truncate text-left text-zinc-200 hover:text-indigo-300"
                                  >
                                    {f.path}
                                  </button>
                                  <div className="flex shrink-0 items-center gap-1">
                                    <Badge variant="success">{f.staged}</Badge>
                                    <Button
                                      size="xs"
                                      variant="ghost"
                                      onClick={() =>
                                        runRepoAction('Unstaging...', () => api.unstageGitFiles(repo.repoRoot, [f.path]))
                                      }
                                    >
                                      Unstage
                                    </Button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}

                          {unstagedFiles.length > 0 && (
                            <div className="space-y-1">
                              <div className="px-1 text-[10px] font-semibold uppercase tracking-wider text-amber-400">
                                Unstaged Changes ({unstagedFiles.length})
                              </div>
                              {unstagedFiles.map((f) => (
                                <div
                                  key={`u-${f.path}`}
                                  {...getContextMenuProps([
                                    {
                                      title: f.path,
                                      items: [
                                        { id: 'git-diff-u', label: 'Inspect Diff', onClick: () => handleInspectFile(f.path, false, false) },
                                        { id: 'git-stage-u', label: 'Stage File', onClick: () => runRepoAction('Staging...', () => api.stageGitFiles(repo.repoRoot, [f.path])) },
                                        { id: 'git-disc-u', label: 'Discard Changes', danger: true, onClick: () => runRepoAction(`Discarding ${f.path}...`, () => api.discardGitChanges(repo.repoRoot, f.path, false)) },
                                      ],
                                    },
                                  ])}
                                  className={`flex items-center justify-between gap-1 overflow-hidden rounded border px-2 py-1 font-mono text-[11px] ${
                                    selectedFile?.path === f.path && !selectedFile.staged
                                      ? 'border-indigo-500/60 bg-indigo-500/10'
                                      : 'border-zinc-800/70'
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={() => handleInspectFile(f.path, false, false)}
                                    className="min-w-0 flex-1 truncate text-left text-zinc-200 hover:text-indigo-300"
                                  >
                                    {f.path}
                                  </button>
                                  <div className="flex shrink-0 items-center gap-1">
                                    <Badge variant="warning">{f.unstaged}</Badge>
                                    <Button
                                      size="xs"
                                      variant="ghost"
                                      title="Discard changes"
                                      onClick={() =>
                                        runRepoAction(`Discarding ${f.path}...`, () =>
                                          api.discardGitChanges(repo.repoRoot, f.path, false)
                                        )
                                      }
                                    >
                                      <RotateCcw className="h-3 w-3" />
                                    </Button>
                                    <Button
                                      size="xs"
                                      variant="ghost"
                                      onClick={() =>
                                        runRepoAction('Staging...', () => api.stageGitFiles(repo.repoRoot, [f.path]))
                                      }
                                    >
                                      Stage
                                    </Button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}

                          {untrackedFiles.length > 0 && (
                            <div className="space-y-1">
                              <div className="px-1 text-[10px] font-semibold uppercase tracking-wider text-sky-400">
                                Untracked Files ({untrackedFiles.length})
                              </div>
                              {untrackedFiles.map((f) => (
                                <div
                                  key={`n-${f.path}`}
                                  {...getContextMenuProps([
                                    {
                                      title: f.path,
                                      items: [
                                        { id: 'git-diff-n', label: 'Preview File', onClick: () => handleInspectFile(f.path, false, true) },
                                        { id: 'git-stage-n', label: 'Stage File', onClick: () => runRepoAction('Staging...', () => api.stageGitFiles(repo.repoRoot, [f.path])) },
                                        { id: 'git-del-n', label: 'Delete Untracked', danger: true, onClick: () => runRepoAction(`Removing ${f.path}...`, () => api.discardGitChanges(repo.repoRoot, f.path, true)) },
                                      ],
                                    },
                                  ])}
                                  className={`flex items-center justify-between gap-1 overflow-hidden rounded border px-2 py-1 font-mono text-[11px] ${
                                    selectedFile?.path === f.path && selectedFile.untracked
                                      ? 'border-indigo-500/60 bg-indigo-500/10'
                                      : 'border-zinc-800/70'
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={() => handleInspectFile(f.path, false, true)}
                                    className="min-w-0 flex-1 truncate text-left text-zinc-200 hover:text-indigo-300"
                                  >
                                    {f.path}
                                  </button>
                                  <div className="flex shrink-0 items-center gap-1">
                                    <Badge variant="neutral">?</Badge>
                                    <Button
                                      size="xs"
                                      variant="ghost"
                                      title="Delete untracked file"
                                      onClick={() =>
                                        runRepoAction(`Removing ${f.path}...`, () =>
                                          api.discardGitChanges(repo.repoRoot, f.path, true)
                                        )
                                      }
                                    >
                                      <Trash2 className="h-3 w-3" />
                                    </Button>
                                    <Button
                                      size="xs"
                                      variant="ghost"
                                      onClick={() =>
                                        runRepoAction('Staging...', () => api.stageGitFiles(repo.repoRoot, [f.path]))
                                      }
                                    >
                                      Stage
                                    </Button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </ScrollArea>
                  </CardContent>
                </Card>

                {/* Always-visible Commit Box */}
                <Card>
                  <CardHeader className="flex-row items-center justify-between py-2">
                    <CardTitle>Commit</CardTitle>
                    <div className="flex items-center gap-1.5">
                      <AppSelect
                        ariaLabel="Commit style"
                        value={style}
                        onValueChange={(v) => setStyle(v as CommitStyle)}
                        options={[
                          { value: 'conventional', label: 'Conventional' },
                          { value: 'simple', label: 'Simple' },
                          { value: 'detailed', label: 'Detailed' },
                        ]}
                        className="h-6 min-w-[110px] text-[11px]"
                      />
                      <Button
                        size="xs"
                        variant="secondary"
                        disabled={!diffText.trim()}
                        onClick={() => handleGenerate()}
                      >
                        <Sparkles className="h-3 w-3" /> Draft
                      </Button>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-2 p-3">
                    <TextArea
                      mono
                      id="git-commit-msg"
                      name="gitCommitMsg"
                      value={manualCommitMsg}
                      onChange={(e) => setManualCommitMsg(e.target.value)}
                      placeholder="Write commit message (or click Draft)..."
                      className="h-24 resize-none"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        variant="primary"
                        size="sm"
                        className="flex-1"
                        disabled={!manualCommitMsg.trim() || stagedFiles.length === 0}
                        onClick={() => handleCommit(false)}
                      >
                        <Check className="h-3.5 w-3.5" /> Commit ({stagedFiles.length})
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={!manualCommitMsg.trim() || stagedFiles.length === 0}
                        onClick={() => handleCommit(true)}
                      >
                        <ArrowUpFromLine className="h-3.5 w-3.5" /> Commit &amp; Push
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              </div>

              {/* Right Column: Conflict Resolver + Highlighted DiffViewer + Drafted PR/Release Notes */}
              <div className="flex flex-col gap-3 lg:col-span-2">
                {conflictTarget && (
                  <Card className="border-rose-500/40">
                    <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 py-2">
                      <CardTitle>Resolve Conflict: {conflictTarget.path}</CardTitle>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          size="xs"
                          variant="outline"
                          onClick={() =>
                            runRepoAction('Accepting current (ours)...', async () => {
                              const snap = await api.resolveGitConflict(repo.repoRoot, conflictTarget.path, 'ours');
                              setConflictTarget(null);
                              return snap;
                            })
                          }
                        >
                          Accept Ours
                        </Button>
                        <Button
                          size="xs"
                          variant="outline"
                          onClick={() =>
                            runRepoAction('Accepting incoming (theirs)...', async () => {
                              const snap = await api.resolveGitConflict(repo.repoRoot, conflictTarget.path, 'theirs');
                              setConflictTarget(null);
                              return snap;
                            })
                          }
                        >
                          Accept Theirs
                        </Button>
                        <Button
                          size="xs"
                          variant="secondary"
                          onClick={() =>
                            runRepoAction('Accepting both...', async () => {
                              const snap = await api.resolveGitConflict(repo.repoRoot, conflictTarget.path, 'both');
                              setConflictTarget(null);
                              return snap;
                            })
                          }
                        >
                          Accept Both
                        </Button>
                        <Button
                          size="xs"
                          variant="primary"
                          onClick={() =>
                            runRepoAction('Saving resolved file...', async () => {
                              const snap = await api.resolveGitConflict(
                                repo.repoRoot,
                                conflictTarget.path,
                                'custom',
                                conflictTarget.content
                              );
                              setConflictTarget(null);
                              return snap;
                            })
                          }
                        >
                          Save &amp; Mark Resolved
                        </Button>
                      </div>
                    </CardHeader>
                    <CardContent className="p-3">
                      <TextArea
                        mono
                        value={conflictTarget.content}
                        onChange={(e) => setConflictTarget({ ...conflictTarget, content: e.target.value })}
                        className="h-52 resize-none"
                      />
                    </CardContent>
                  </Card>
                )}

                <Card>
                  <CardHeader className="flex-row items-center justify-between py-2">
                    <CardTitle>
                      {selectedFile
                        ? `${selectedFile.path} (${selectedFile.staged ? 'Staged' : selectedFile.untracked ? 'Untracked' : 'Unstaged'})`
                        : 'All Uncommitted Diff'}
                    </CardTitle>
                    {selectedFile && (
                      <Button
                        size="xs"
                        variant="ghost"
                        onClick={() => {
                          setSelectedFile(null);
                          setDiffText([repo.stagedDiff, repo.unstagedDiff].filter(Boolean).join('\n'));
                        }}
                      >
                        Show All Diff
                      </Button>
                    )}
                  </CardHeader>
                  <CardContent className="p-3">
                    <DiffViewer
                      diffText={diffText}
                      emptyMessage="No diff for selection. Click a file on the left or stage/edit files."
                    />
                  </CardContent>
                </Card>

                {changesDraft && (
                  <Card>
                    <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 py-2">
                      <CardTitle>Drafted Commit, PR &amp; Release Notes</CardTitle>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="neutral">{changesDraft.stats.filesChanged} files</Badge>
                        <Badge variant="success">+{changesDraft.stats.insertions}</Badge>
                        <Badge variant="danger">-{changesDraft.stats.deletions}</Badge>
                        <Badge variant="primary">
                          {changesDraft.stats.inferredType}({changesDraft.stats.inferredScope})
                        </Badge>
                      </div>
                    </CardHeader>
                    <CardContent className="p-3">
                      <Tabs value={changesDraftTab} onValueChange={setChangesDraftTab}>
                        <div className="flex items-center justify-between gap-2">
                          <TabsList>
                            <TabsTrigger value="commit">Commit Message</TabsTrigger>
                            <TabsTrigger value="pr">PR Description</TabsTrigger>
                            <TabsTrigger value="release">Release Notes</TabsTrigger>
                          </TabsList>
                          <Button
                            variant="outline"
                            size="xs"
                            onClick={() =>
                              copyText(
                                changesDraftTab === 'commit'
                                  ? changesDraft.commitMessage
                                  : changesDraftTab === 'pr'
                                    ? changesDraft.prDescription
                                    : changesDraft.releaseNotes,
                                changesDraftTab === 'commit'
                                  ? 'Commit Message'
                                  : changesDraftTab === 'pr'
                                    ? 'PR Description'
                                    : 'Release Notes'
                              )
                            }
                          >
                            <Copy className="h-3 w-3" /> Copy
                          </Button>
                        </div>
                        <TabsContent value="commit">
                          <TextArea
                            mono
                            value={changesDraft.commitMessage}
                            onChange={(e) => {
                              setChangesDraft({ ...changesDraft, commitMessage: e.target.value });
                              setManualCommitMsg(e.target.value);
                            }}
                            className="h-36 resize-none"
                          />
                        </TabsContent>
                        <TabsContent value="pr">
                          <TextArea
                            mono
                            value={changesDraft.prDescription}
                            onChange={(e) => setChangesDraft({ ...changesDraft, prDescription: e.target.value })}
                            className="h-36 resize-none"
                          />
                        </TabsContent>
                        <TabsContent value="release">
                          <TextArea
                            mono
                            value={changesDraft.releaseNotes}
                            onChange={(e) => setChangesDraft({ ...changesDraft, releaseNotes: e.target.value })}
                            className="h-36 resize-none"
                          />
                        </TabsContent>
                      </Tabs>
                    </CardContent>
                  </Card>
                )}
              </div>
            </div>
          </TabsContent>

          {/* TAB 2: History */}
          <TabsContent value="history" className="mt-0 grid grid-cols-1 gap-3 lg:grid-cols-3">
            <Card>
              <CardHeader className="space-y-2 py-2.5">
                <CardTitle>Commit History ({filteredHistory.length})</CardTitle>
                <TextField
                  id="git-history-filter"
                  name="gitHistoryFilter"
                  value={historyFilter}
                  onChange={(e) => setHistoryFilter(e.target.value)}
                  placeholder="Filter by message, author, or hash..."
                />
                <div className="flex flex-wrap items-center gap-1.5 border-t border-zinc-800 pt-2">
                  <TextField
                    type="number"
                    min={2}
                    max={20}
                    value={squashCount}
                    onChange={(e) => setSquashCount(Math.max(2, Number(e.target.value) || 2))}
                    className="w-14 font-mono"
                    aria-label="Squash commit count"
                  />
                  <TextField
                    value={squashMessage}
                    onChange={(e) => setSquashMessage(e.target.value)}
                    placeholder="Squash commit message..."
                    className="min-w-[120px] flex-1"
                  />
                  <Button
                    size="xs"
                    variant="secondary"
                    disabled={!squashMessage.trim() || repo.history.length < squashCount}
                    onClick={() =>
                      runOutputAction(`Squashing last ${squashCount} commits...`, () =>
                        api.squashGitCommits(repo.repoRoot, squashCount, squashMessage)
                      )
                    }
                  >
                    Squash Last {squashCount}
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="p-2">
                <ScrollArea className="h-[460px] pr-3">
                  <div className="space-y-1">
                    {filteredHistory.map((c) => (
                      <button
                        key={c.hash}
                        type="button"
                        onClick={() => handleSelectCommit(c.hash)}
                        {...getContextMenuProps([
                          {
                            title: `Commit ${c.shortHash}`,
                            items: [
                              { id: 'cm-inspect', label: 'Inspect Commit', onClick: () => handleSelectCommit(c.hash) },
                              { id: 'cm-chk', label: 'Checkout Commit', onClick: () => runOutputAction(`Checking out ${c.shortHash}...`, () => api.checkoutGitBranch(repo.repoRoot, c.hash, false)) },
                              { id: 'cm-cp', label: 'Cherry-Pick', onClick: () => runOutputAction(`Cherry-picking ${c.shortHash}...`, () => api.cherryPickGitCommit(repo.repoRoot, c.hash)) },
                              { id: 'cm-rev', label: 'Revert Commit', onClick: () => runOutputAction(`Reverting ${c.shortHash}...`, () => api.revertGitCommit(repo.repoRoot, c.hash)) },
                              { id: 'cm-sha', label: 'Copy Full SHA', onClick: () => copyText(c.hash, 'Commit SHA') },
                            ],
                          },
                        ])}
                        className={`flex w-full items-start justify-between gap-2 rounded border px-2.5 py-2 text-left transition ${
                          commitDetails?.hash === c.hash
                            ? 'border-indigo-500/60 bg-indigo-500/10'
                            : 'border-zinc-800/70 hover:bg-zinc-900'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium text-zinc-100">{c.subject}</div>
                          <div className="text-[10px] text-zinc-400">
                            {c.author} · {c.date}
                          </div>
                        </div>
                        <Badge variant="neutral" className="shrink-0 font-mono">
                          {c.shortHash}
                        </Badge>
                      </button>
                    ))}
                  </div>
                </ScrollArea>
              </CardContent>
            </Card>

            <Card className="lg:col-span-2">
              <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 py-2.5">
                <CardTitle>
                  {commitDetails ? `Commit ${commitDetails.hash.slice(0, 8)}` : 'Commit Details'}
                </CardTitle>
                {commitDetails && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() =>
                        runOutputAction(`Checking out ${commitDetails.hash.slice(0, 8)}...`, () =>
                          api.checkoutGitBranch(repo.repoRoot, commitDetails.hash, false)
                        )
                      }
                    >
                      Checkout Commit
                    </Button>
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() =>
                        runOutputAction(`Cherry-picking ${commitDetails.hash.slice(0, 8)}...`, () =>
                          api.cherryPickGitCommit(repo.repoRoot, commitDetails.hash)
                        )
                      }
                    >
                      Cherry-Pick
                    </Button>
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() =>
                        runOutputAction(`Reverting ${commitDetails.hash.slice(0, 8)}...`, () =>
                          api.revertGitCommit(repo.repoRoot, commitDetails.hash)
                        )
                      }
                    >
                      Revert
                    </Button>
                    <Button size="xs" variant="outline" onClick={() => copyText(commitDetails.hash, 'Commit SHA')}>
                      <Copy className="h-3 w-3" /> Copy SHA
                    </Button>
                  </div>
                )}
              </CardHeader>
              <CardContent className="space-y-3 p-3">
                {!commitDetails ? (
                  <div className="flex h-64 items-center justify-center text-zinc-500">
                    Select a commit on the left to inspect its metadata, files, and diff.
                  </div>
                ) : (
                  <>
                    <div className="space-y-2 rounded border border-zinc-800 bg-zinc-900/40 p-2.5">
                      <div className="font-semibold text-zinc-100">{commitDetails.subject}</div>
                      {commitDetails.body && (
                        <pre className="whitespace-pre-wrap text-[11px] text-zinc-300">{commitDetails.body}</pre>
                      )}
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-zinc-400">
                        <span>
                          {commitDetails.author} · {commitDetails.date} · {commitDetails.files.length} file(s)
                        </span>
                        <div className="flex items-center gap-1.5">
                          <TextField
                            mono
                            value={branchFromCommitName}
                            onChange={(e) => setBranchFromCommitName(e.target.value)}
                            placeholder="feat/from-commit"
                            className="h-6 w-36 text-[11px]"
                          />
                          <Button
                            size="xs"
                            variant="secondary"
                            disabled={!branchFromCommitName.trim()}
                            onClick={() =>
                              runOutputAction(`Creating branch ${branchFromCommitName}...`, () =>
                                api.checkoutGitBranch(
                                  repo.repoRoot,
                                  branchFromCommitName.trim(),
                                  true,
                                  commitDetails.hash
                                )
                              )
                            }
                          >
                            Branch from Commit
                          </Button>
                        </div>
                      </div>
                    </div>
                    <DiffViewer diffText={commitDetails.diffText} emptyMessage="Empty commit diff." />
                  </>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 3: Compare */}
          <TabsContent value="compare" className="mt-0 flex flex-col gap-3">
            <Card>
              <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 py-2.5">
                <CardTitle>Compare Branches / Refs</CardTitle>
                <div className="flex flex-wrap items-center gap-2">
                  <AppSelect
                    ariaLabel="Compare base branch"
                    value={compareBase}
                    onValueChange={setCompareBase}
                    options={[...repo.branches, ...repo.remoteBranches, ...repo.tags].map((b) => ({
                      value: b,
                      label: b,
                    }))}
                    className="min-w-[140px]"
                  />
                  <Button
                    size="icon"
                    variant="ghost"
                    title="Swap base and target"
                    onClick={() => {
                      const prevBase = compareBase;
                      setCompareBase(compareTarget);
                      setCompareTarget(prevBase);
                    }}
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5" />
                  </Button>
                  <AppSelect
                    ariaLabel="Compare target branch"
                    value={compareTarget}
                    onValueChange={setCompareTarget}
                    options={[
                      { value: 'HEAD', label: `HEAD (${repo.branch})` },
                      ...repo.branches.map((b) => ({ value: b, label: b })),
                    ]}
                    className="min-w-[140px]"
                  />
                  <Button variant="primary" size="sm" onClick={handleCompare}>
                    <GitCompare className="h-3.5 w-3.5" /> Compare &amp; Draft PR
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-3 p-3">
                {compareResult && (
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="neutral">{compareResult.commits.length} commits</Badge>
                    <Badge variant="neutral">{compareResult.files.length} files changed</Badge>
                  </div>
                )}
                <DiffViewer
                  diffText={compareResult?.diffText ?? ''}
                  emptyMessage="Click Compare & Draft PR to inspect branch differences."
                />
              </CardContent>
            </Card>

            {compareDraft && (
              <Card>
                <CardHeader className="flex-row items-center justify-between py-2">
                  <CardTitle>PR Description &amp; Release Notes</CardTitle>
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() =>
                      copyText(
                        compareDraftTab === 'pr' ? compareDraft.prDescription : compareDraft.releaseNotes,
                        compareDraftTab === 'pr' ? 'PR Description' : 'Release Notes'
                      )
                    }
                  >
                    <Copy className="h-3 w-3" /> Copy
                  </Button>
                </CardHeader>
                <CardContent className="p-3">
                  <Tabs value={compareDraftTab} onValueChange={setCompareDraftTab}>
                    <TabsList>
                      <TabsTrigger value="pr">PR Description</TabsTrigger>
                      <TabsTrigger value="release">Release Notes</TabsTrigger>
                    </TabsList>
                    <TabsContent value="pr">
                      <TextArea
                        mono
                        value={compareDraft.prDescription}
                        onChange={(e) => setCompareDraft({ ...compareDraft, prDescription: e.target.value })}
                        className="h-40 resize-none"
                      />
                    </TabsContent>
                    <TabsContent value="release">
                      <TextArea
                        mono
                        value={compareDraft.releaseNotes}
                        onChange={(e) => setCompareDraft({ ...compareDraft, releaseNotes: e.target.value })}
                        className="h-40 resize-none"
                      />
                    </TabsContent>
                  </Tabs>
                </CardContent>
              </Card>
            )}
          </TabsContent>

          {/* TAB 4: Branches, Merge, Pull, Push & Stash */}
          <TabsContent value="branches" className="mt-0 grid grid-cols-1 gap-3 lg:grid-cols-2">
            <Card>
              <CardHeader className="py-2.5">
                <CardTitle>Branches ({repo.branches.length})</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 p-3">
                <div className="flex items-center gap-2">
                  <TextField
                    mono
                    id="git-new-branch"
                    name="gitNewBranch"
                    value={newBranchName}
                    onChange={(e) => setNewBranchName(e.target.value)}
                    placeholder="feat/new-branch"
                    className="flex-1"
                  />
                  <Button
                    variant="primary"
                    className="shrink-0 whitespace-nowrap"
                    disabled={!newBranchName.trim()}
                    onClick={() =>
                      runOutputAction(`Creating branch ${newBranchName}...`, () =>
                        api.checkoutGitBranch(repo.repoRoot, newBranchName, true)
                      )
                    }
                  >
                    <Plus className="h-3.5 w-3.5" /> Create &amp; Checkout
                  </Button>
                </div>
                <ScrollArea className="h-60 pr-3">
                  <div className="space-y-1">
                    {repo.branches.map((b) => (
                      <div
                        key={b}
                        className="flex items-center justify-between gap-2 rounded border border-zinc-800/70 px-2.5 py-1.5"
                      >
                        <span className="truncate font-mono text-zinc-200">{b}</span>
                        <div className="flex shrink-0 items-center gap-1">
                          {b === repo.branch ? (
                            <Badge variant="success">Current</Badge>
                          ) : (
                            <>
                              <Button
                                size="xs"
                                variant="outline"
                                onClick={() =>
                                  runOutputAction(`Checking out ${b}...`, () =>
                                    api.checkoutGitBranch(repo.repoRoot, b, false)
                                  )
                                }
                              >
                                Checkout
                              </Button>
                              <Button
                                size="xs"
                                variant="ghost"
                                title={`Delete branch ${b}`}
                                onClick={() =>
                                  runOutputAction(`Deleting branch ${b}...`, () =>
                                    api.deleteGitBranch(repo.repoRoot, b, false)
                                  )
                                }
                              >
                                <Trash2 className="h-3 w-3 text-rose-400" />
                              </Button>
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </ScrollArea>
              </CardContent>
            </Card>

            <div className="flex flex-col gap-3">
              <Card>
                <CardHeader className="py-2.5">
                  <CardTitle>Merge, Rebase, Fetch, Pull &amp; Push</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <AppSelect
                      ariaLabel="Merge or rebase branch"
                      value={mergeSource || '__none__'}
                      onValueChange={(v) => setMergeSource(v === '__none__' ? '' : v)}
                      options={[
                        { value: '__none__', label: 'Select branch...', disabled: true },
                        ...repo.branches
                          .filter((b) => b !== repo.branch)
                          .map((b) => ({ value: b, label: b })),
                      ]}
                      className="min-w-[160px] flex-1"
                    />
                    <Button
                      variant="secondary"
                      className="shrink-0 whitespace-nowrap"
                      disabled={!mergeSource}
                      onClick={() =>
                        runOutputAction(`Merging ${mergeSource}...`, () =>
                          api.mergeGitBranch(repo.repoRoot, mergeSource)
                        )
                      }
                    >
                      <GitMerge className="h-3.5 w-3.5" /> Merge into {repo.branch}
                    </Button>
                    <Button
                      variant="outline"
                      className="shrink-0 whitespace-nowrap"
                      disabled={!mergeSource}
                      onClick={() =>
                        runOutputAction(`Rebasing onto ${mergeSource}...`, () =>
                          api.rebaseGitBranch(repo.repoRoot, mergeSource)
                        )
                      }
                    >
                      Rebase onto {mergeSource || '...'}
                    </Button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 border-t border-zinc-800 pt-3">
                    <TextField
                      mono
                      value={remoteName}
                      onChange={(e) => setRemoteName(e.target.value)}
                      placeholder="origin"
                      className="w-24"
                      aria-label="Remote name"
                    />
                    <Button
                      variant="outline"
                      onClick={() => runOutputAction('Fetching remotes...', () => api.fetchGitRemote(repo.repoRoot))}
                    >
                      <RefreshCw className="h-3.5 w-3.5" /> Fetch
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() =>
                        runOutputAction(`Pulling ${remoteName}/${repo.branch}...`, () =>
                          api.pullGitBranch(repo.repoRoot, remoteName, repo.branch)
                        )
                      }
                    >
                      <ArrowDownToLine className="h-3.5 w-3.5" /> Pull {remoteName}/{repo.branch}
                    </Button>
                    <Button
                      variant="primary"
                      onClick={() =>
                        runOutputAction(`Pushing ${remoteName}/${repo.branch}...`, () =>
                          api.pushGitBranch(repo.repoRoot, remoteName, repo.branch)
                        )
                      }
                    >
                      <ArrowUpFromLine className="h-3.5 w-3.5" /> Push {remoteName}/{repo.branch}
                    </Button>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="py-2.5">
                  <CardTitle>Stashes ({repo.stashes.length})</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 p-3">
                  <div className="flex items-center gap-2">
                    <TextField
                      id="git-stash-msg"
                      name="gitStashMsg"
                      value={stashMessage}
                      onChange={(e) => setStashMessage(e.target.value)}
                      placeholder="Optional stash message..."
                      className="flex-1"
                    />
                    <Button
                      variant="secondary"
                      className="shrink-0 whitespace-nowrap"
                      onClick={() =>
                        runOutputAction('Stashing changes...', () =>
                          api.stashGitChanges(repo.repoRoot, stashMessage)
                        )
                      }
                    >
                      <Archive className="h-3.5 w-3.5" /> Stash
                    </Button>
                  </div>
                  {repo.stashes.length > 0 && (
                    <ScrollArea className="max-h-36 pr-3">
                      <div className="space-y-1">
                        {repo.stashes.map((s) => (
                          <div
                            key={s.ref}
                            className="flex items-center justify-between gap-2 rounded border border-zinc-800/70 px-2 py-1 text-[11px]"
                          >
                            <span className="truncate font-mono text-zinc-300">
                              {s.ref}: {s.message}
                            </span>
                            <div className="flex shrink-0 gap-1">
                              <Button
                                size="xs"
                                variant="outline"
                                onClick={() =>
                                  runOutputAction(`Popping ${s.ref}...`, () =>
                                    api.applyGitStash(repo.repoRoot, s.index, true)
                                  )
                                }
                              >
                                Pop
                              </Button>
                              <Button
                                size="xs"
                                variant="ghost"
                                onClick={() =>
                                  runOutputAction(`Dropping ${s.ref}...`, () =>
                                    api.dropGitStash(repo.repoRoot, s.index)
                                  )
                                }
                              >
                                Drop
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </ScrollArea>
                  )}
                </CardContent>
              </Card>
            </div>
          </TabsContent>
        </Tabs>
      )}

      {/* Standalone Paste Diff Mode (when no repo opened yet) */}
      {!repo && (
        <>
          <Card>
            <CardHeader className="flex-row items-center justify-between py-2.5">
              <CardTitle>Paste Diff (or Open a Repo above)</CardTitle>
              <Button variant="primary" disabled={!diffText.trim()} onClick={() => handleGenerate()}>
                <Sparkles className="h-3.5 w-3.5" /> Generate Drafts
              </Button>
            </CardHeader>
            <CardContent className="p-3">
              <TextArea
                mono
                value={diffText}
                onChange={(e) => setDiffText(e.target.value)}
                placeholder="diff --git a/src/file.ts b/src/file.ts&#10;..."
                className="h-44 resize-none"
              />
            </CardContent>
          </Card>

          {changesDraft && (
            <Card>
              <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 py-2.5">
                <CardTitle>Drafted Commit, PR &amp; Release Notes</CardTitle>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="neutral">{changesDraft.stats.filesChanged} files</Badge>
                  <Badge variant="success">+{changesDraft.stats.insertions}</Badge>
                  <Badge variant="danger">-{changesDraft.stats.deletions}</Badge>
                  <Badge variant="primary">
                    {changesDraft.stats.inferredType}({changesDraft.stats.inferredScope})
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="p-3">
                <Tabs value={changesDraftTab} onValueChange={setChangesDraftTab}>
                  <div className="flex items-center justify-between gap-2">
                    <TabsList>
                      <TabsTrigger value="commit">Commit Message</TabsTrigger>
                      <TabsTrigger value="pr">PR Description</TabsTrigger>
                      <TabsTrigger value="release">Release Notes</TabsTrigger>
                    </TabsList>
                    <Button
                      variant="outline"
                      size="xs"
                      onClick={() =>
                        copyText(
                          changesDraftTab === 'commit'
                            ? changesDraft.commitMessage
                            : changesDraftTab === 'pr'
                              ? changesDraft.prDescription
                              : changesDraft.releaseNotes,
                          changesDraftTab === 'commit'
                            ? 'Commit Message'
                            : changesDraftTab === 'pr'
                              ? 'PR Description'
                              : 'Release Notes'
                        )
                      }
                    >
                      <Copy className="h-3 w-3" /> Copy
                    </Button>
                  </div>
                  <TabsContent value="commit">
                    <TextArea
                      mono
                      value={changesDraft.commitMessage}
                      onChange={(e) => setChangesDraft({ ...changesDraft, commitMessage: e.target.value })}
                      className="h-40 resize-none"
                    />
                  </TabsContent>
                  <TabsContent value="pr">
                    <TextArea
                      mono
                      value={changesDraft.prDescription}
                      onChange={(e) => setChangesDraft({ ...changesDraft, prDescription: e.target.value })}
                      className="h-40 resize-none"
                    />
                  </TabsContent>
                  <TabsContent value="release">
                    <TextArea
                      mono
                      value={changesDraft.releaseNotes}
                      onChange={(e) => setChangesDraft({ ...changesDraft, releaseNotes: e.target.value })}
                      className="h-40 resize-none"
                    />
                  </TabsContent>
                </Tabs>
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
