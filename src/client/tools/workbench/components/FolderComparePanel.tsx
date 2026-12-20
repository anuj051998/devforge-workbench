import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  Edit3,
  Eye,
  FileCode2,
  FileDiff,
  Folder,
  FolderOpen,
  FolderSearch,
  GitBranch,
  GitCompare,
  History,
  Image as ImageIcon,
  List,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Trash2,
  TreePine,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  FolderCompareEntry,
  FolderCompareMode,
  FolderCompareResponse,
  FolderCompareStatus,
  FolderFileDiffResponse,
  FolderSyncDirection,
  FolderSyncPlanResponse,
} from '../../../../shared/workbenchTypes';
import { api } from '../../../api';
import { CodeEditor } from '../../../components/CodeEditor';
import { useAppContextMenu } from '../../../components/ContextMenuProvider';
import {
  EditorFindReplaceBar,
  useEditorFindShortcut,
} from '../../../components/EditorFindReplaceBar';
import { ResizableSplit } from '../../../components/ResizableSplit';
import { useToast } from '../../../components/ToastProvider';
import { workbenchApi } from '../workbenchApi';

interface RecentPair {
  leftPath: string;
  rightPath: string;
  lastUsed: string;
}

interface DiffLineRow {
  type: 'same' | 'add' | 'del' | 'replace';
  leftLine: string | null;
  rightLine: string | null;
  leftNo?: number;
  rightNo?: number;
  hunkId?: number;
}

interface DiffHunk {
  id: number;
  startRow: number;
  endRow: number;
  leftStart: number; // 0-indexed line in leftText
  leftCount: number;
  rightStart: number; // 0-indexed line in rightText
  rightCount: number;
}

const RECENT_STORAGE_KEY = 'localpost.folderCompare.recent';
const DEFAULT_IGNORE_LIST = ['.git', 'node_modules', 'dist', 'bin', 'obj', '.DS_Store'];

function formatBytes(bytes?: number): string {
  if (bytes === undefined) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDate(iso?: string): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

function detectLanguage(
  relPath: string
): 'json' | 'javascript' | 'xml' | 'html' | 'sql' | 'markdown' | 'text' {
  const lower = relPath.toLowerCase();
  if (lower.endsWith('.json')) return 'json';
  if (/\.(js|jsx|ts|tsx|mjs|cjs)$/.test(lower)) return 'javascript';
  if (/\.(xml|svg|csproj|config)$/.test(lower)) return 'xml';
  if (/\.(html|htm)$/.test(lower)) return 'html';
  if (lower.endsWith('.sql')) return 'sql';
  if (/\.(md|markdown)$/.test(lower)) return 'markdown';
  return 'text';
}

function computeSideBySideDiff(
  leftText: string,
  rightText: string,
  ignoreWhitespace: boolean
): { rows: DiffLineRow[]; hunks: DiffHunk[] } {
  const a = leftText.split(/\r?\n/);
  const b = rightText.split(/\r?\n/);
  const norm = (s: string) => (ignoreWhitespace ? s.replace(/\s+/g, ' ').trim() : s);

  const n = a.length;
  const m = b.length;

  type Op = { type: 'same' | 'del' | 'add'; aIdx?: number; bIdx?: number };
  const ops: Op[] = [];

  if (n * m <= 200_000) {
    const dp = new Int32Array((n + 1) * (m + 1));
    const cols = m + 1;
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        if (norm(a[i]) === norm(b[j])) {
          dp[i * cols + j] = dp[(i + 1) * cols + (j + 1)] + 1;
        } else {
          const down = dp[(i + 1) * cols + j];
          const right = dp[i * cols + (j + 1)];
          dp[i * cols + j] = down >= right ? down : right;
        }
      }
    }
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (norm(a[i]) === norm(b[j])) {
        ops.push({ type: 'same', aIdx: i, bIdx: j });
        i++;
        j++;
      } else if (dp[(i + 1) * cols + j] >= dp[i * cols + (j + 1)]) {
        ops.push({ type: 'del', aIdx: i });
        i++;
      } else {
        ops.push({ type: 'add', bIdx: j });
        j++;
      }
    }
    while (i < n) {
      ops.push({ type: 'del', aIdx: i });
      i++;
    }
    while (j < m) {
      ops.push({ type: 'add', bIdx: j });
      j++;
    }
  } else {
    const maxLen = Math.max(n, m);
    for (let k = 0; k < maxLen; k++) {
      if (k < n && k < m) {
        if (norm(a[k]) === norm(b[k])) {
          ops.push({ type: 'same', aIdx: k, bIdx: k });
        } else {
          ops.push({ type: 'del', aIdx: k });
          ops.push({ type: 'add', bIdx: k });
        }
      } else if (k < n) {
        ops.push({ type: 'del', aIdx: k });
      } else if (k < m) {
        ops.push({ type: 'add', bIdx: k });
      }
    }
  }

  // Group contiguous del+add blocks into paired rows + hunks
  const rows: DiffLineRow[] = [];
  const hunks: DiffHunk[] = [];
  let idx = 0;

  while (idx < ops.length) {
    if (ops[idx].type === 'same') {
      const aIdx = ops[idx].aIdx!;
      const bIdx = ops[idx].bIdx!;
      rows.push({
        type: 'same',
        leftLine: a[aIdx],
        rightLine: b[bIdx],
        leftNo: aIdx + 1,
        rightNo: bIdx + 1,
      });
      idx++;
      continue;
    }

    const hunkId = hunks.length;
    const startRow = rows.length;
    const dels: number[] = [];
    const adds: number[] = [];
    while (idx < ops.length && ops[idx].type !== 'same') {
      if (ops[idx].type === 'del') dels.push(ops[idx].aIdx!);
      else adds.push(ops[idx].bIdx!);
      idx++;
    }

    const pairCount = Math.max(dels.length, adds.length);
    for (let k = 0; k < pairCount; k++) {
      const lIdx = dels[k];
      const rIdx = adds[k];
      rows.push({
        type: lIdx !== undefined && rIdx !== undefined ? 'replace' : lIdx !== undefined ? 'del' : 'add',
        leftLine: lIdx !== undefined ? a[lIdx] : null,
        rightLine: rIdx !== undefined ? b[rIdx] : null,
        leftNo: lIdx !== undefined ? lIdx + 1 : undefined,
        rightNo: rIdx !== undefined ? rIdx + 1 : undefined,
        hunkId,
      });
    }

    const leftStart =
      dels.length > 0
        ? dels[0]
        : rows[startRow - 1]?.leftNo ?? 0;
    const rightStart =
      adds.length > 0
        ? adds[0]
        : rows[startRow - 1]?.rightNo ?? 0;

    hunks.push({
      id: hunkId,
      startRow,
      endRow: rows.length - 1,
      leftStart,
      leftCount: dels.length,
      rightStart,
      rightCount: adds.length,
    });
  }

  return { rows, hunks };
}

function statusBadgeClass(status: FolderCompareStatus): string {
  switch (status) {
    case 'modified':
      return 'bg-amber-500/15 text-amber-400 [html.light_&]:text-amber-700 border-amber-500/30';
    case 'left-only':
      return 'bg-sky-500/15 text-sky-400 [html.light_&]:text-sky-700 border-sky-500/30';
    case 'right-only':
      return 'bg-emerald-500/15 text-emerald-400 [html.light_&]:text-emerald-700 border-emerald-500/30';
    case 'type-mismatch':
      return 'bg-rose-500/15 text-rose-400 [html.light_&]:text-rose-700 border-rose-500/30';
    default:
      return 'bg-zinc-800 text-zinc-400 border-zinc-700';
  }
}

function statusLabel(status: FolderCompareStatus): string {
  switch (status) {
    case 'modified':
      return 'Modified';
    case 'left-only':
      return 'Left Only';
    case 'right-only':
      return 'Right Only';
    case 'type-mismatch':
      return 'Mismatch';
    default:
      return 'Identical';
  }
}

export function FolderComparePanel({
  defaultLeftPath = '',
  onOpenDeepDiff,
}: {
  defaultLeftPath?: string;
  onOpenDeepDiff?: (leftText: string, rightText: string) => void;
}) {
  const { notify: showToast } = useToast();
  const { openCustomMenu } = useAppContextMenu();

  const [leftPath, setLeftPath] = useState(defaultLeftPath);
  const [rightPath, setRightPath] = useState('');
  const [useGitRef, setUseGitRef] = useState(false);
  const [gitRef, setGitRef] = useState('HEAD');
  const [gitRepoInfo, setGitRepoInfo] = useState<{
    isGitRepo: boolean;
    currentBranch?: string;
    refs: string[];
  }>({ isGitRepo: false, refs: [] });
  const [mode, setMode] = useState<FolderCompareMode>('content');
  const [ignoreText, setIgnoreText] = useState(DEFAULT_IGNORE_LIST.join(', '));
  const [includeText, setIncludeText] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  const [recentPairs, setRecentPairs] = useState<RecentPair[]>(() => {
    try {
      const raw = localStorage.getItem(RECENT_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as RecentPair[]) : [];
    } catch {
      return [];
    }
  });
  const [showRecent, setShowRecent] = useState(false);

  const [scanning, setScanning] = useState(false);
  const [scanResult, setScanResult] = useState<FolderCompareResponse | null>(null);

  const [statusFilter, setStatusFilter] = useState<'all' | FolderCompareStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'tree' | 'flat'>('tree');
  const [collapsedDirs, setCollapsedDirs] = useState<Set<string>>(new Set());
  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(new Set());
  const [activeFile, setActiveFile] = useState<string | null>(null);

  const [fileLoading, setFileLoading] = useState(false);
  const [fileDiff, setFileDiff] = useState<FolderFileDiffResponse | null>(null);
  const [leftDraft, setLeftDraft] = useState('');
  const [rightDraft, setRightDraft] = useState('');
  const leftDirty = useMemo(
    () =>
      Boolean(
        fileDiff &&
          leftDraft.replace(/\r\n/g, '\n') !== fileDiff.leftText.replace(/\r\n/g, '\n')
      ),
    [fileDiff, leftDraft]
  );
  const rightDirty = useMemo(
    () =>
      Boolean(
        fileDiff &&
          rightDraft.replace(/\r\n/g, '\n') !== fileDiff.rightText.replace(/\r\n/g, '\n')
      ),
    [fileDiff, rightDraft]
  );

  const [diffViewMode, setDiffViewMode] = useState<'split' | 'unified'>('split');
  const [editMode, setEditMode] = useState(false);
  const [ignoreWhitespace, setIgnoreWhitespace] = useState(false);
  const [activeHunkIndex, setActiveHunkIndex] = useState(0);

  const [showSyncMenu, setShowSyncMenu] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [syncModal, setSyncModal] = useState<{
    direction: FolderSyncDirection;
    deleteExtra: boolean;
    plan: FolderSyncPlanResponse;
    applying: boolean;
  } | null>(null);

  const [activeEditSide, setActiveEditSide] = useState<'left' | 'right'>('right');
  const diffContainerRef = useRef<HTMLDivElement>(null);
  const findTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const rowRefs = useRef<Record<number, HTMLDivElement | null>>({});

  const {
    findOpen,
    showReplace,
    seedQuery,
    toggleReplace,
    closeFind,
    onFindKeyDown,
  } = useEditorFindShortcut(findTextareaRef);

  const parsedIgnorePatterns = useMemo(
    () => ignoreText.split(',').map((s) => s.trim()).filter(Boolean),
    [ignoreText]
  );
  const parsedIncludePatterns = useMemo(
    () => includeText.split(',').map((s) => s.trim()).filter(Boolean),
    [includeText]
  );

  const saveRecentPair = useCallback((l: string, r: string) => {
    setRecentPairs((prev) => {
      const filtered = prev.filter(
        (p) => !(p.leftPath === l && p.rightPath === r)
      );
      const next = [
        { leftPath: l, rightPath: r, lastUsed: new Date().toISOString() },
        ...filtered,
      ].slice(0, 8);
      try {
        localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  useEffect(() => {
    const trimmed = leftPath.trim();
    if (!trimmed) {
      setGitRepoInfo({ isGitRepo: false, refs: [] });
      setUseGitRef(false);
      return;
    }
    let cancelled = false;
    workbenchApi
      .listGitRefs(trimmed)
      .then((info) => {
        if (!cancelled) {
          setGitRepoInfo(info);
          if (!info.isGitRepo) setUseGitRef(false);
        }
      })
      .catch(() => {
        if (!cancelled) setGitRepoInfo({ isGitRepo: false, refs: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [leftPath]);

  const handleScan = useCallback(async (overrideLeft?: string, overrideRight?: string) => {
    const l = (overrideLeft ?? leftPath).trim();
    const r = (overrideRight ?? rightPath).trim();
    const activeGitRef = useGitRef ? gitRef.trim() || 'HEAD' : undefined;
    if (!l || (!r && !activeGitRef)) {
      showToast('Select both Left and Right folders (or a Git ref) first', 'error');
      return;
    }
    setScanning(true);
    try {
      const res = await workbenchApi.scanFolders({
        leftPath: l,
        rightPath: r || l,
        rightGitRef: activeGitRef,
        mode,
        ignorePatterns: parsedIgnorePatterns,
        includePatterns: parsedIncludePatterns,
      });
      setScanResult(res);
      if (!activeGitRef) saveRecentPair(res.leftPath, res.rightPath);
      setSelectedPaths(new Set());
      if (activeFile) {
        const stillThere = res.entries.find((e) => e.relativePath === activeFile && !e.isDir);
        if (!stillThere) {
          setActiveFile(null);
          setFileDiff(null);
        }
      }
      showToast(
        `Compared ${res.stats.totalFiles} files in ${res.durationMs}ms`,
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Folder scan failed', 'error');
    } finally {
      setScanning(false);
    }
  }, [leftPath, rightPath, useGitRef, gitRef, mode, parsedIgnorePatterns, parsedIncludePatterns, saveRecentPair, activeFile, showToast]);

  const loadFileDiff = useCallback(
    async (relPath: string) => {
      if (!scanResult) return;
      setActiveFile(relPath);
      setFileLoading(true);
      setActiveHunkIndex(0);
      try {
        const res = await workbenchApi.readFolderFileDiff({
          leftPath: scanResult.leftPath,
          rightPath: scanResult.rightPath,
          rightGitRef: scanResult.rightGitRef,
          relativePath: relPath,
        });
        setFileDiff(res);
        setLeftDraft(res.leftText);
        setRightDraft(res.rightText);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to load file', 'error');
      } finally {
        setFileLoading(false);
      }
    },
    [scanResult, showToast]
  );

  const handleSaveSide = useCallback(
    async (side: 'left' | 'right', overrideContent?: string) => {
      if (!scanResult || !activeFile) return;
      const rootPath = side === 'left' ? scanResult.leftPath : scanResult.rightPath;
      const content = overrideContent ?? (side === 'left' ? leftDraft : rightDraft);
      try {
        await workbenchApi.saveFolderFile({
          rootPath,
          relativePath: activeFile,
          content,
        });
        showToast(`Saved ${side} file: ${activeFile}`, 'success');
        await handleScan(scanResult.leftPath, scanResult.rightPath);
        await loadFileDiff(activeFile);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Save failed', 'error');
      }
    },
    [scanResult, activeFile, leftDraft, rightDraft, showToast, handleScan, loadFileDiff]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        if (activeFile && (leftDirty || rightDirty)) {
          e.preventDefault();
          if (leftDirty) void handleSaveSide('left');
          if (rightDirty) void handleSaveSide('right');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeFile, leftDirty, rightDirty, handleSaveSide]);

  const { rows: diffRows, hunks: diffHunks } = useMemo(() => {
    if (!fileDiff || fileDiff.isBinary) return { rows: [], hunks: [] };
    return computeSideBySideDiff(leftDraft, rightDraft, ignoreWhitespace);
  }, [fileDiff, leftDraft, rightDraft, ignoreWhitespace]);

  const jumpToHunk = useCallback(
    (index: number) => {
      if (diffHunks.length === 0) return;
      const clamped = ((index % diffHunks.length) + diffHunks.length) % diffHunks.length;
      setActiveHunkIndex(clamped);
      const targetRow = diffHunks[clamped].startRow;
      rowRefs.current[targetRow]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    },
    [diffHunks]
  );

  const applyHunkMerge = useCallback(
    async (hunk: DiffHunk, direction: 'left-to-right' | 'right-to-left') => {
      const leftLines = leftDraft.split(/\r?\n/);
      const rightLines = rightDraft.split(/\r?\n/);

      if (direction === 'left-to-right') {
        const replacement = leftLines.slice(hunk.leftStart, hunk.leftStart + hunk.leftCount);
        const nextRight = [
          ...rightLines.slice(0, hunk.rightStart),
          ...replacement,
          ...rightLines.slice(hunk.rightStart + hunk.rightCount),
        ].join('\n');
        setRightDraft(nextRight);
        await handleSaveSide('right', nextRight);
      } else {
        const replacement = rightLines.slice(hunk.rightStart, hunk.rightStart + hunk.rightCount);
        const nextLeft = [
          ...leftLines.slice(0, hunk.leftStart),
          ...replacement,
          ...leftLines.slice(hunk.leftStart + hunk.leftCount),
        ].join('\n');
        setLeftDraft(nextLeft);
        await handleSaveSide('left', nextLeft);
      }
    },
    [leftDraft, rightDraft, handleSaveSide]
  );

  const handleCopyItems = useCallback(
    async (paths: string[], direction: 'left-to-right' | 'right-to-left') => {
      if (!scanResult || paths.length === 0) return;
      try {
        const sourceRoot =
          direction === 'left-to-right' ? scanResult.leftPath : scanResult.rightPath;
        const targetRoot =
          direction === 'left-to-right' ? scanResult.rightPath : scanResult.leftPath;
        const res = await workbenchApi.copyFolderItems({
          sourceRoot,
          targetRoot,
          relativePaths: paths,
        });
        showToast(`Copied ${res.copied} item(s) ${direction === 'left-to-right' ? 'L → R' : 'R → L'}`, 'success');
        await handleScan(scanResult.leftPath, scanResult.rightPath);
        if (activeFile && paths.includes(activeFile)) {
          await loadFileDiff(activeFile);
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Copy failed', 'error');
      }
    },
    [scanResult, showToast, handleScan, activeFile, loadFileDiff]
  );

  const handleDeleteItems = useCallback(
    async (paths: string[], target: 'left' | 'right' | 'both') => {
      if (!scanResult || paths.length === 0) return;
      if (
        !window.confirm(
          `Delete ${paths.length} item(s) from ${target.toUpperCase()}? This cannot be undone.`
        )
      ) {
        return;
      }
      try {
        const res = await workbenchApi.deleteFolderItems({
          leftPath: scanResult.leftPath,
          rightPath: scanResult.rightPath,
          target,
          relativePaths: paths,
        });
        showToast(`Deleted ${res.deleted} item(s)`, 'success');
        await handleScan(scanResult.leftPath, scanResult.rightPath);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Delete failed', 'error');
      }
    },
    [scanResult, showToast, handleScan]
  );

  const openSyncModal = useCallback(
    async (direction: FolderSyncDirection, deleteExtra = false) => {
      if (!scanResult) return;
      setShowSyncMenu(false);
      try {
        const plan = await workbenchApi.buildSyncPlan({
          leftPath: scanResult.leftPath,
          rightPath: scanResult.rightPath,
          direction,
          deleteExtra,
          mode,
          ignorePatterns: parsedIgnorePatterns,
          includePatterns: parsedIncludePatterns,
        });
        setSyncModal({ direction, deleteExtra, plan, applying: false });
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to build sync plan', 'error');
      }
    },
    [scanResult, mode, parsedIgnorePatterns, parsedIncludePatterns, showToast]
  );

  const handleExportReport = useCallback(
    async (format: 'markdown' | 'csv' | 'html' | 'patch') => {
      if (!scanResult) return;
      setShowExportMenu(false);
      const download = (filename: string, content: string, mime: string) => {
        const blob = new Blob([content], { type: mime });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
      };

      const fileEntries = scanResult.entries.filter((e) => !e.isDir);
      if (format === 'patch') {
        try {
          const modifiedPaths = fileEntries
            .filter((e) => e.status === 'modified' || e.status === 'left-only' || e.status === 'right-only')
            .map((e) => e.relativePath);
          const { patch } = await workbenchApi.generateFolderPatch({
            leftPath: scanResult.leftPath,
            rightPath: scanResult.rightPath,
            relativePaths: modifiedPaths,
          });
          download('folder-compare.patch', patch, 'text/plain');
          showToast('Exported unified .patch file', 'success');
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Patch export failed', 'error');
        }
        return;
      }

      if (format === 'csv') {
        const lines = ['RelativePath,Status,LeftSize,RightSize,AddedLines,RemovedLines'];
        for (const e of fileEntries) {
          lines.push(
            `"${e.relativePath.replace(/"/g, '""')}",${e.status},${e.leftSize ?? ''},${e.rightSize ?? ''},${e.addedLines ?? ''},${e.removedLines ?? ''}`
          );
        }
        download('folder-compare-report.csv', lines.join('\n'), 'text/csv');
        showToast('Exported CSV report', 'success');
        return;
      }

      if (format === 'markdown') {
        const rows = fileEntries
          .map(
            (e) =>
              `| \`${e.relativePath}\` | ${e.status} | ${formatBytes(e.leftSize)} | ${formatBytes(e.rightSize)} | ${e.addedLines !== undefined ? `+${e.addedLines}/-${e.removedLines ?? 0}` : '—'} |`
          )
          .join('\n');
        const md = `# Folder Compare Report\n\n- **Left:** \`${scanResult.leftPath}\`\n- **Right:** \`${scanResult.rightPath}\`\n- **Mode:** ${scanResult.mode}\n- **Summary:** ${scanResult.stats.totalFiles} files (${scanResult.stats.modified} modified, ${scanResult.stats.leftOnly} left-only, ${scanResult.stats.rightOnly} right-only, ${scanResult.stats.identical} identical)\n\n| Path | Status | Left Size | Right Size | Diff |\n|---|---|---|---|---|\n${rows}\n`;
        download('folder-compare-report.md', md, 'text/markdown');
        showToast('Exported Markdown report', 'success');
        return;
      }

      const htmlRows = fileEntries
        .map(
          (e) =>
            `<tr><td><code>${e.relativePath}</code></td><td>${e.status}</td><td>${formatBytes(e.leftSize)}</td><td>${formatBytes(e.rightSize)}</td><td>${e.addedLines !== undefined ? `+${e.addedLines}/-${e.removedLines ?? 0}` : '—'}</td></tr>`
        )
        .join('');
      const html = `<!doctype html><html><head><meta charset="utf-8"><title>Folder Compare Report</title><style>body{font-family:system-ui,sans-serif;padding:24px;color:#0f172a}table{border-collapse:collapse;width:100%;margin-top:16px}th,td{border:1px solid #cbd5e1;padding:8px;text-align:left;font-size:13px}th{background:#f1f5f9}</style></head><body><h1>Folder Compare Report</h1><p><b>Left:</b> ${scanResult.leftPath}<br><b>Right:</b> ${scanResult.rightPath}</p><table><thead><tr><th>Path</th><th>Status</th><th>Left Size</th><th>Right Size</th><th>Diff</th></tr></thead><tbody>${htmlRows}</tbody></table></body></html>`;
      download('folder-compare-report.html', html, 'text/html');
      showToast('Exported HTML report', 'success');
    },
    [scanResult, showToast]
  );

  const visibleEntries = useMemo(() => {
    if (!scanResult) return [];
    const q = searchQuery.trim().toLowerCase();
    const matchingFiles = scanResult.entries.filter((e) => {
      if (viewMode === 'flat' && e.isDir) return false;
      if (statusFilter !== 'all' && !e.isDir && e.status !== statusFilter) return false;
      if (q && !e.relativePath.toLowerCase().includes(q)) return false;
      return true;
    });

    if (viewMode === 'flat') return matchingFiles;

    // In tree mode, keep directories that have at least one visible descendant (or match query/filter)
    const keepSet = new Set<string>();
    for (const e of matchingFiles) {
      if (!e.isDir) {
        keepSet.add(e.relativePath);
        const parts = e.relativePath.split('/');
        for (let i = 1; i < parts.length; i++) {
          keepSet.add(parts.slice(0, i).join('/'));
        }
      } else if (statusFilter === 'all' && !q) {
        keepSet.add(e.relativePath);
      }
    }

    return scanResult.entries.filter((e) => {
      if (!keepSet.has(e.relativePath)) return false;
      const parts = e.relativePath.split('/');
      for (let i = 1; i < parts.length; i++) {
        if (collapsedDirs.has(parts.slice(0, i).join('/'))) return false;
      }
      return true;
    });
  }, [scanResult, searchQuery, statusFilter, viewMode, collapsedDirs]);

  const toggleSelect = (relPath: string) => {
    setSelectedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(relPath)) next.delete(relPath);
      else next.add(relPath);
      return next;
    });
  };

  const handleRowContextMenu = (e: React.MouseEvent, entry: FolderCompareEntry) => {
    if (!scanResult) return;
    const targets = selectedPaths.has(entry.relativePath)
      ? Array.from(selectedPaths)
      : [entry.relativePath];

    openCustomMenu(e, [
      {
        title: targets.length > 1 ? `${targets.length} selected items` : entry.name,
        items: [
          {
            id: 'copy-lr',
            label: 'Copy Left → Right',
            icon: ArrowRight,
            disabled: !entry.leftExists && targets.length === 1,
            onClick: () => void handleCopyItems(targets, 'left-to-right'),
          },
          {
            id: 'copy-rl',
            label: 'Copy Right → Left',
            icon: ArrowLeft,
            disabled: !entry.rightExists && targets.length === 1,
            onClick: () => void handleCopyItems(targets, 'right-to-left'),
          },
          ...(onOpenDeepDiff && !entry.isDir && targets.length === 1
            ? [
                {
                  id: 'deep-diff',
                  label: 'Open in Deep Diff',
                  icon: GitCompare,
                  onClick: async () => {
                    const diff = await workbenchApi.readFolderFileDiff({
                      leftPath: scanResult.leftPath,
                      rightPath: scanResult.rightPath,
                      relativePath: entry.relativePath,
                    });
                    onOpenDeepDiff(diff.leftText, diff.rightText);
                  },
                },
              ]
            : []),
        ],
      },
      {
        title: 'File System',
        items: [
          {
            id: 'reveal-left',
            label: 'Reveal Left in Explorer',
            icon: FolderOpen,
            disabled: !entry.leftExists,
            onClick: () =>
              void workbenchApi.revealFolderItem({
                rootPath: scanResult.leftPath,
                relativePath: entry.relativePath,
              }),
          },
          {
            id: 'reveal-right',
            label: 'Reveal Right in Explorer',
            icon: FolderOpen,
            disabled: !entry.rightExists,
            onClick: () =>
              void workbenchApi.revealFolderItem({
                rootPath: scanResult.rightPath,
                relativePath: entry.relativePath,
              }),
          },
          {
            id: 'copy-rel',
            label: 'Copy Relative Path',
            icon: Copy,
            onClick: () => {
              void navigator.clipboard.writeText(entry.relativePath);
              showToast('Copied relative path', 'success');
            },
          },
        ],
      },
      {
        title: 'Danger',
        items: [
          {
            id: 'del-left',
            label: 'Delete from Left',
            icon: Trash2,
            danger: true,
            disabled: !entry.leftExists && targets.length === 1,
            onClick: () => void handleDeleteItems(targets, 'left'),
          },
          {
            id: 'del-right',
            label: 'Delete from Right',
            icon: Trash2,
            danger: true,
            disabled: !entry.rightExists && targets.length === 1,
            onClick: () => void handleDeleteItems(targets, 'right'),
          },
        ],
      },
    ]);
  };

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-zinc-950 text-zinc-100">
      {/* Top Folder Selection & Action Bar */}
      <div className="border-b border-zinc-800 bg-zinc-900/60 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2">
            <FolderSearch className="h-4 w-4 text-indigo-400" />
            <span className="text-xs font-semibold text-zinc-100">
              Folder Compare
            </span>
          </div>

          {/* Left Folder */}
          <div className="flex min-w-[220px] flex-1 items-center gap-1">
            <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-400">
              L
            </span>
            <input
              type="text"
              value={leftPath}
              onChange={(e) => setLeftPath(e.target.value)}
              placeholder="Left folder path..."
              className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 font-mono text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={async () => {
                const picked = await api.pickFolder();
                if (picked.folderPath) setLeftPath(picked.folderPath);
              }}
              data-tooltip="Browse Left Folder"
              className="rounded-md border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-300 hover:bg-zinc-800 hover:text-white"
            >
              <FolderOpen className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              const prevL = leftPath;
              setLeftPath(rightPath);
              setRightPath(prevL);
            }}
            data-tooltip="Swap Left & Right Folders"
            className="rounded-md border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-300 hover:bg-zinc-800 hover:text-white"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
          </button>

          {/* Right Folder or Git Ref */}
          {gitRepoInfo.isGitRepo && (
            <button
              type="button"
              onClick={() => setUseGitRef((v) => !v)}
              data-tooltip="Compare Working Tree against a Git branch/commit"
              className={`flex items-center gap-1 rounded-md border px-2 py-1.5 text-xs transition ${
                useGitRef
                  ? 'border-indigo-500/60 bg-indigo-500/20 text-indigo-300'
                  : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <GitBranch className="h-3.5 w-3.5" />
              <span>Git Ref</span>
            </button>
          )}

          {useGitRef && gitRepoInfo.isGitRepo ? (
            <div className="flex min-w-[220px] flex-1 items-center gap-1">
              <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-400">
                GIT
              </span>
              <select
                value={gitRef}
                onChange={(e) => setGitRef(e.target.value)}
                className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 font-mono text-xs text-zinc-100 focus:border-indigo-500 focus:outline-none"
              >
                {gitRepoInfo.refs.map((ref) => (
                  <option key={ref} value={ref}>
                    {ref}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="flex min-w-[220px] flex-1 items-center gap-1">
              <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-400">
                R
              </span>
              <input
                type="text"
                value={rightPath}
                onChange={(e) => setRightPath(e.target.value)}
                placeholder="Right folder path..."
                className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 font-mono text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={async () => {
                  const picked = await api.pickFolder();
                  if (picked.folderPath) setRightPath(picked.folderPath);
                }}
                data-tooltip="Browse Right Folder"
                className="rounded-md border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-300 hover:bg-zinc-800 hover:text-white"
              >
                <FolderOpen className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Mode */}
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value as FolderCompareMode)}
            className="rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200 focus:border-indigo-500 focus:outline-none"
          >
            <option value="content">Exact Content (SHA-256)</option>
            <option value="text-normalized">Text Normalized (Ignore CRLF/Spaces)</option>
            <option value="metadata">Fast Metadata (Size & Time)</option>
          </select>

          {/* Recent Pairs */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowRecent((v) => !v)}
              data-tooltip="Recent Folder Pairs"
              className="flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800"
            >
              <History className="h-3.5 w-3.5" />
            </button>
            {showRecent && (
              <div className="absolute right-0 z-30 mt-1 w-80 rounded-lg border border-zinc-800 bg-zinc-900 p-1.5 shadow-xl">
                <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  Recent Folder Pairs
                </div>
                {recentPairs.length === 0 ? (
                  <div className="px-2 py-2 text-xs text-zinc-500">No recent pairs yet</div>
                ) : (
                  recentPairs.map((pair, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setLeftPath(pair.leftPath);
                        setRightPath(pair.rightPath);
                        setShowRecent(false);
                        void handleScan(pair.leftPath, pair.rightPath);
                      }}
                      className="flex w-full flex-col rounded px-2 py-1.5 text-left text-xs hover:bg-zinc-800"
                    >
                      <span className="truncate font-mono text-[11px] text-sky-400">
                        L: {pair.leftPath}
                      </span>
                      <span className="truncate font-mono text-[11px] text-emerald-400">
                        R: {pair.rightPath}
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            data-tooltip="Ignore & Include Filters"
            className={`flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs ${
              showFilters
                ? 'border-indigo-500/50 bg-indigo-500/20 text-indigo-300'
                : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Filters
          </button>

          <button
            type="button"
            onClick={() => void handleScan()}
            disabled={scanning}
            className="flex items-center gap-1.5 rounded-md bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${scanning ? 'animate-spin' : ''}`} />
            {scanning ? 'Scanning...' : 'Compare'}
          </button>

          {/* Sync Menu */}
          <div className="relative">
            <button
              type="button"
              disabled={!scanResult}
              onClick={() => {
                setShowSyncMenu((v) => !v);
                setShowExportMenu(false);
              }}
              className="flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
            >
              Sync
              <ChevronDown className="h-3 w-3" />
            </button>
            {showSyncMenu && (
              <div className="absolute right-0 z-30 mt-1 w-52 rounded-lg border border-zinc-800 bg-zinc-900 p-1 shadow-xl">
                <button
                  type="button"
                  onClick={() => void openSyncModal('left-to-right', false)}
                  className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs text-zinc-200 hover:bg-zinc-800"
                >
                  <ArrowRight className="h-3.5 w-3.5 text-sky-400" />
                  Mirror Left → Right
                </button>
                <button
                  type="button"
                  onClick={() => void openSyncModal('right-to-left', false)}
                  className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs text-zinc-200 hover:bg-zinc-800"
                >
                  <ArrowLeft className="h-3.5 w-3.5 text-emerald-400" />
                  Mirror Right → Left
                </button>
                <button
                  type="button"
                  onClick={() => void openSyncModal('newer-wins', false)}
                  className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs text-zinc-200 hover:bg-zinc-800"
                >
                  <ArrowLeftRight className="h-3.5 w-3.5 text-amber-400" />
                  Two-Way (Newer Wins)
                </button>
              </div>
            )}
          </div>

          {/* Export Menu */}
          <div className="relative">
            <button
              type="button"
              disabled={!scanResult}
              onClick={() => {
                setShowExportMenu((v) => !v);
                setShowSyncMenu(false);
              }}
              className="flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              Export
            </button>
            {showExportMenu && (
              <div className="absolute right-0 z-30 mt-1 w-48 rounded-lg border border-zinc-800 bg-zinc-900 p-1 shadow-xl">
                <button
                  type="button"
                  onClick={() => void handleExportReport('markdown')}
                  className="w-full rounded px-2.5 py-1.5 text-left text-xs text-zinc-200 hover:bg-zinc-800"
                >
                  Markdown Report (.md)
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportReport('csv')}
                  className="w-full rounded px-2.5 py-1.5 text-left text-xs text-zinc-200 hover:bg-zinc-800"
                >
                  CSV Report (.csv)
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportReport('html')}
                  className="w-full rounded px-2.5 py-1.5 text-left text-xs text-zinc-200 hover:bg-zinc-800"
                >
                  HTML Report (.html)
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportReport('patch')}
                  className="w-full rounded px-2.5 py-1.5 text-left text-xs text-zinc-200 hover:bg-zinc-800"
                >
                  Unified Patch (.patch)
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Collapsible Filter Rules Bar */}
        {showFilters && (
          <div className="mt-2.5 grid grid-cols-1 gap-2 border-t border-zinc-800 pt-2.5 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                Ignore Patterns (comma-separated)
              </label>
              <input
                type="text"
                value={ignoreText}
                onChange={(e) => setIgnoreText(e.target.value)}
                placeholder=".git, node_modules, dist, *.log"
                className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1 font-mono text-xs text-zinc-200 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                Include Patterns (optional, e.g. *.ts, *.json, !*.test.ts)
              </label>
              <input
                type="text"
                value={includeText}
                onChange={(e) => setIncludeText(e.target.value)}
                placeholder="Leave blank to include all non-ignored files"
                className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1 font-mono text-xs text-zinc-200 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>
        )}
      </div>

      {/* Stats & Explorer Filter Bar */}
      {scanResult && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-950 px-4 py-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['all', `All (${scanResult.stats.totalFiles})`],
                ['modified', `Modified (${scanResult.stats.modified})`],
                ['left-only', `Left Only (${scanResult.stats.leftOnly})`],
                ['right-only', `Right Only (${scanResult.stats.rightOnly})`],
                ['identical', `Identical (${scanResult.stats.identical})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setStatusFilter(key)}
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
                  statusFilter === key
                    ? 'border-indigo-500 bg-indigo-500/20 text-indigo-300'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {label}
              </button>
            ))}

            {selectedPaths.size > 0 && (
              <div className="ml-2 flex items-center gap-1 rounded-md border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5">
                <span className="text-[11px] text-indigo-300">
                  {selectedPaths.size} selected
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyItems(Array.from(selectedPaths), 'left-to-right')}
                  className="rounded px-1.5 py-0.5 text-[11px] text-sky-300 hover:bg-sky-500/20"
                >
                  Copy L→R
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyItems(Array.from(selectedPaths), 'right-to-left')}
                  className="rounded px-1.5 py-0.5 text-[11px] text-emerald-300 hover:bg-emerald-500/20"
                >
                  Copy R→L
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedPaths(new Set())}
                  className="rounded px-1.5 py-0.5 text-[11px] text-zinc-400 hover:text-white"
                >
                  Clear
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter files..."
                className="w-44 rounded-md border border-zinc-800 bg-zinc-900 py-1 pl-7 pr-2 text-xs text-zinc-200 placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div className="flex overflow-hidden rounded-md border border-zinc-800 bg-zinc-900">
              <button
                type="button"
                onClick={() => setViewMode('tree')}
                data-tooltip="Tree View"
                className={`px-2 py-1 text-xs ${
                  viewMode === 'tree'
                    ? 'bg-indigo-600 text-white'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <TreePine className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('flat')}
                data-tooltip="Flat List View"
                className={`px-2 py-1 text-xs ${
                  viewMode === 'flat'
                    ? 'bg-indigo-600 text-white'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <List className="h-3.5 w-3.5" />
              </button>
            </div>

            {viewMode === 'tree' && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setCollapsedDirs(new Set())}
                  className="rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800"
                >
                  Expand All
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setCollapsedDirs(
                      new Set(scanResult.entries.filter((e) => e.isDir).map((e) => e.relativePath))
                    )
                  }
                  className="rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800"
                >
                  Collapse All
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Main Workspace */}
      {!scanResult ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
          <FolderSearch className="h-12 w-12 text-indigo-400/70" />
          <div className="text-sm font-semibold text-zinc-200">
            Compare Two Folders Side-by-Side
          </div>
          <p className="max-w-md text-xs text-zinc-400">
            Pick a Left and Right folder above and click <strong>Compare</strong> to
            inspect modified, missing, and identical files, merge hunks inline, or sync
            directories with a dry-run preview.
          </p>
        </div>
      ) : (
        <ResizableSplit
          defaultRatio={38}
          minLeftPct={22}
          maxLeftPct={70}
          storageKey="localpost.folderCompare.split"
          left={
            <div className="flex h-full flex-col overflow-hidden bg-zinc-950">
              <div className="grid grid-cols-[24px_1fr_84px_72px_72px_72px] items-center gap-2 border-b border-zinc-800 bg-zinc-900/50 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                <span />
                <span>Name / Path</span>
                <span>Status</span>
                <span className="text-right">Left</span>
                <span className="text-right">Right</span>
                <span className="text-right">Diff</span>
              </div>

              <div className="flex-1 overflow-y-auto">
                {visibleEntries.length === 0 ? (
                  <div className="p-6 text-center text-xs text-zinc-500">
                    No matching files or folders.
                  </div>
                ) : (
                  visibleEntries.map((entry) => {
                    const depth =
                      viewMode === 'tree' ? entry.relativePath.split('/').length - 1 : 0;
                    const isCollapsed = collapsedDirs.has(entry.relativePath);
                    const isActive = activeFile === entry.relativePath;
                    const isChecked = selectedPaths.has(entry.relativePath);

                    return (
                      <div
                        key={entry.relativePath}
                        onContextMenu={(e) => handleRowContextMenu(e, entry)}
                        onClick={() => {
                          if (entry.isDir) {
                            setCollapsedDirs((prev) => {
                              const next = new Set(prev);
                              if (next.has(entry.relativePath)) next.delete(entry.relativePath);
                              else next.add(entry.relativePath);
                              return next;
                            });
                          } else {
                            void loadFileDiff(entry.relativePath);
                          }
                        }}
                        className={`grid cursor-pointer grid-cols-[24px_1fr_84px_72px_72px_72px] items-center gap-2 border-b border-zinc-900 px-3 py-1.5 text-xs transition ${
                          isActive
                            ? 'bg-indigo-500/20 text-indigo-200'
                            : 'hover:bg-zinc-900/70'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) => {
                            e.stopPropagation();
                            toggleSelect(entry.relativePath);
                          }}
                          onClick={(e) => e.stopPropagation()}
                          className="h-3.5 w-3.5 accent-indigo-500"
                        />

                        <div
                          className="flex min-w-0 items-center gap-1.5"
                          style={{ paddingLeft: `${depth * 14}px` }}
                        >
                          {entry.isDir ? (
                            <>
                              {isCollapsed ? (
                                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                              ) : (
                                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                              )}
                              <Folder className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                            </>
                          ) : (
                            <FileCode2 className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                          )}
                          <span className="truncate font-mono text-[11px]">
                            {viewMode === 'tree' ? entry.name : entry.relativePath}
                          </span>
                        </div>

                        <span
                          className={`inline-flex w-fit items-center rounded border px-1.5 py-0.5 text-[10px] font-medium ${statusBadgeClass(
                            entry.status
                          )}`}
                        >
                          {statusLabel(entry.status)}
                        </span>

                        <span className="truncate text-right font-mono text-[10px] text-zinc-400">
                          {entry.isDir ? '—' : formatBytes(entry.leftSize)}
                        </span>
                        <span className="truncate text-right font-mono text-[10px] text-zinc-400">
                          {entry.isDir ? '—' : formatBytes(entry.rightSize)}
                        </span>
                        <span className="truncate text-right font-mono text-[10px]">
                          {entry.addedLines !== undefined ? (
                            <>
                              <span className="text-emerald-400">+{entry.addedLines}</span>{' '}
                              <span className="text-rose-400">-{entry.removedLines ?? 0}</span>
                            </>
                          ) : entry.isBinary ? (
                            <span className="text-zinc-500">bin</span>
                          ) : (
                            <span className="text-zinc-600">—</span>
                          )}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          }
          right={
            <div
              ref={diffContainerRef}
              onKeyDown={onFindKeyDown}
              className="flex h-full flex-col overflow-hidden bg-zinc-950"
            >
              {!activeFile ? (
                <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-zinc-500">
                  <FileDiff className="h-8 w-8 opacity-50" />
                  <p className="text-xs">
                    Select any file on the left to view side-by-side diff, merge hunks,
                    or edit & save.
                  </p>
                </div>
              ) : fileLoading || !fileDiff ? (
                <div className="flex flex-1 items-center justify-center text-xs text-zinc-400">
                  Loading file diff...
                </div>
              ) : (
                <>
                  {/* Diff Viewer Header */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900/60 px-3 py-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="truncate font-mono text-xs font-semibold text-zinc-100">
                        {fileDiff.relativePath}
                      </span>
                      {fileDiff.truncated && (
                        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-300">
                          Truncated (2MB)
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {!fileDiff.isBinary && (
                        <>
                          {/* Hunk Navigation */}
                          <div className="flex items-center gap-1 rounded border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 text-[11px]">
                            <button
                              type="button"
                              disabled={diffHunks.length === 0}
                              onClick={() => jumpToHunk(activeHunkIndex - 1)}
                              className="px-1 text-zinc-300 hover:text-white disabled:opacity-40"
                            >
                              ↑ Prev
                            </button>
                            <span className="text-zinc-500">
                              {diffHunks.length > 0
                                ? `${activeHunkIndex + 1}/${diffHunks.length}`
                                : '0 hunks'}
                            </span>
                            <button
                              type="button"
                              disabled={diffHunks.length === 0}
                              onClick={() => jumpToHunk(activeHunkIndex + 1)}
                              className="px-1 text-zinc-300 hover:text-white disabled:opacity-40"
                            >
                              ↓ Next
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() => setIgnoreWhitespace((v) => !v)}
                            className={`rounded border px-2 py-1 text-[11px] ${
                              ignoreWhitespace
                                ? 'border-indigo-500/50 bg-indigo-500/20 text-indigo-300'
                                : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                            }`}
                          >
                            Ignore Spaces
                          </button>

                          <div className="flex overflow-hidden rounded border border-zinc-800 bg-zinc-900">
                            <button
                              type="button"
                              onClick={() => {
                                setEditMode(false);
                                setDiffViewMode('split');
                              }}
                              className={`px-2 py-1 text-[11px] ${
                                !editMode && diffViewMode === 'split'
                                  ? 'bg-indigo-600 text-white'
                                  : 'text-zinc-300'
                              }`}
                            >
                              Split
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditMode(false);
                                setDiffViewMode('unified');
                              }}
                              className={`px-2 py-1 text-[11px] ${
                                !editMode && diffViewMode === 'unified'
                                  ? 'bg-indigo-600 text-white'
                                  : 'text-zinc-300'
                              }`}
                            >
                              Unified
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditMode(true)}
                              className={`flex items-center gap-1 px-2 py-1 text-[11px] ${
                                editMode
                                  ? 'bg-indigo-600 text-white'
                                  : 'text-zinc-300'
                              }`}
                            >
                              <Edit3 className="h-3 w-3" />
                              Edit
                            </button>
                          </div>

                          {onOpenDeepDiff && (
                            <button
                              type="button"
                              onClick={() => onOpenDeepDiff(leftDraft, rightDraft)}
                              className="flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800"
                            >
                              <GitCompare className="h-3 w-3" />
                              Deep Diff
                            </button>
                          )}
                        </>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyItems([fileDiff.relativePath], 'left-to-right')
                        }
                        disabled={!fileDiff.leftExists}
                        className="rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-sky-300 hover:bg-zinc-800 disabled:opacity-40"
                      >
                        Copy L→R
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyItems([fileDiff.relativePath], 'right-to-left')
                        }
                        disabled={!fileDiff.rightExists}
                        className="rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-emerald-300 hover:bg-zinc-800 disabled:opacity-40"
                      >
                        Copy R→L
                      </button>
                    </div>
                  </div>

                  {findOpen && editMode && (
                    <EditorFindReplaceBar
                      open={findOpen}
                      showReplace={showReplace}
                      onToggleReplace={toggleReplace}
                      onClose={closeFind}
                      text={activeEditSide === 'left' ? leftDraft : rightDraft}
                      onChangeText={(next) => {
                        if (activeEditSide === 'left') setLeftDraft(next);
                        else setRightDraft(next);
                      }}
                      textareaRef={findTextareaRef}
                      initialQuery={seedQuery}
                    />
                  )}

                  {/* Binary / Image View */}
                  {fileDiff.isBinary ? (
                    <div className="grid flex-1 grid-cols-1 gap-4 overflow-y-auto p-4 md:grid-cols-2">
                      {(['left', 'right'] as const).map((side) => {
                        const exists =
                          side === 'left' ? fileDiff.leftExists : fileDiff.rightExists;
                        const size =
                          side === 'left' ? fileDiff.leftSize : fileDiff.rightSize;
                        const hash =
                          side === 'left' ? fileDiff.leftHash : fileDiff.rightHash;
                        const imgUrl =
                          side === 'left'
                            ? fileDiff.leftImageDataUrl
                            : fileDiff.rightImageDataUrl;
                        return (
                          <div
                            key={side}
                            className="flex flex-col gap-2 rounded-lg border border-zinc-800 bg-zinc-900/40 p-4"
                          >
                            <div className="text-xs font-semibold uppercase text-zinc-300">
                              {side === 'left' ? 'Left File' : 'Right File'}
                            </div>
                            {!exists ? (
                              <div className="text-xs text-zinc-500">
                                Does not exist on this side
                              </div>
                            ) : (
                              <>
                                <div className="text-xs text-zinc-400">
                                  Size: <span className="font-mono text-zinc-200">{formatBytes(size)}</span>
                                </div>
                                {hash && (
                                  <div className="break-all text-[11px] text-zinc-400">
                                    SHA-256:{' '}
                                    <span className="font-mono text-zinc-300">{hash}</span>
                                  </div>
                                )}
                                {imgUrl ? (
                                  <div className="mt-2 flex items-center justify-center rounded border border-zinc-800 bg-zinc-950 p-2">
                                    <img
                                      src={imgUrl}
                                      alt={`${side} preview`}
                                      className="max-h-72 object-contain"
                                    />
                                  </div>
                                ) : (
                                  <div className="mt-2 flex items-center gap-2 rounded border border-zinc-800 bg-zinc-950 p-3 text-xs text-zinc-500">
                                    <ImageIcon className="h-4 w-4" />
                                    Binary file (no text preview available)
                                  </div>
                                )}
                              </>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : editMode ? (
                    <div className="grid flex-1 grid-cols-2 divide-x divide-zinc-800 overflow-hidden">
                      <div
                        onFocus={() => setActiveEditSide('left')}
                        className="flex flex-col overflow-hidden"
                      >
                        <div className="flex items-center justify-between border-b border-zinc-800 bg-zinc-900/40 px-3 py-1.5 text-xs">
                          <span className="font-medium text-sky-400">
                            Left {leftDirty ? '(unsaved)' : ''}
                          </span>
                          <button
                            type="button"
                            disabled={!leftDirty}
                            onClick={() => void handleSaveSide('left')}
                            className="rounded bg-indigo-600 px-2 py-0.5 text-[11px] text-white disabled:opacity-40"
                          >
                            Save Left (Ctrl+S)
                          </button>
                        </div>
                        <div className="flex-1 overflow-auto p-2">
                          <CodeEditor
                            value={leftDraft}
                            onChange={setLeftDraft}
                            language={detectLanguage(fileDiff.relativePath)}
                            className="h-full min-h-[280px]"
                          />
                        </div>
                      </div>

                      <div
                        onFocus={() => setActiveEditSide('right')}
                        className="flex flex-col overflow-hidden"
                      >
                        <div className="flex items-center justify-between border-b border-zinc-800 bg-zinc-900/40 px-3 py-1.5 text-xs">
                          <span className="font-medium text-emerald-400">
                            Right {rightDirty ? '(unsaved)' : ''}
                          </span>
                          <button
                            type="button"
                            disabled={!rightDirty}
                            onClick={() => void handleSaveSide('right')}
                            className="rounded bg-indigo-600 px-2 py-0.5 text-[11px] text-white disabled:opacity-40"
                          >
                            Save Right (Ctrl+S)
                          </button>
                        </div>
                        <div className="flex-1 overflow-auto p-2">
                          <CodeEditor
                            value={rightDraft}
                            onChange={setRightDraft}
                            language={detectLanguage(fileDiff.relativePath)}
                            className="h-full min-h-[280px]"
                          />
                        </div>
                      </div>
                    </div>
                  ) : diffViewMode === 'split' ? (
                    <div className="flex-1 overflow-auto font-mono text-[11px]">
                      <div className="sticky top-0 z-10 grid grid-cols-2 border-b border-zinc-800 bg-zinc-900 text-[10px] font-semibold uppercase text-zinc-400">
                        <div className="border-r border-zinc-800 px-3 py-1 text-sky-400">
                          Left ({formatBytes(fileDiff.leftSize)})
                        </div>
                        <div className="px-3 py-1 text-emerald-400">
                          Right ({formatBytes(fileDiff.rightSize)})
                        </div>
                      </div>

                      {diffRows.map((row, idx) => {
                        const hunk =
                          row.hunkId !== undefined ? diffHunks[row.hunkId] : undefined;
                        const isHunkStart = hunk && hunk.startRow === idx;

                        return (
                          <div key={idx} ref={(el) => { rowRefs.current[idx] = el; }}>
                            {isHunkStart && hunk && (
                              <div className="flex items-center justify-between border-y border-indigo-500/20 bg-indigo-500/10 px-3 py-0.5 text-[10px] text-indigo-300 [html.light_&]:text-indigo-700">
                                <span>
                                  Hunk #{hunk.id + 1} (L:{hunk.leftStart + 1} / R:
                                  {hunk.rightStart + 1})
                                </span>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => void applyHunkMerge(hunk, 'left-to-right')}
                                    className="rounded bg-sky-500/20 px-1.5 py-0.5 text-sky-300 [html.light_&]:text-sky-700 hover:bg-sky-500/30"
                                  >
                                    Apply L → R
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void applyHunkMerge(hunk, 'right-to-left')}
                                    className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-emerald-300 [html.light_&]:text-emerald-700 hover:bg-emerald-500/30"
                                  >
                                    Apply R → L
                                  </button>
                                </div>
                              </div>
                            )}

                            <div className="grid grid-cols-2 border-b border-zinc-900/60">
                              <div
                                className={`flex border-r border-zinc-800 px-2 py-0.5 ${
                                  row.type === 'del' || row.type === 'replace'
                                    ? 'bg-rose-500/15 text-rose-200 [html.light_&]:text-rose-900'
                                    : 'text-zinc-200'
                                }`}
                              >
                                <span className="w-9 shrink-0 select-none text-right pr-2 text-zinc-600">
                                  {row.leftNo ?? ''}
                                </span>
                                <span className="whitespace-pre-wrap break-all">
                                  {row.leftLine ?? ''}
                                </span>
                              </div>
                              <div
                                className={`flex px-2 py-0.5 ${
                                  row.type === 'add' || row.type === 'replace'
                                    ? 'bg-emerald-500/15 text-emerald-200 [html.light_&]:text-emerald-900'
                                    : 'text-zinc-200'
                                }`}
                              >
                                <span className="w-9 shrink-0 select-none text-right pr-2 text-zinc-600">
                                  {row.rightNo ?? ''}
                                </span>
                                <span className="whitespace-pre-wrap break-all">
                                  {row.rightLine ?? ''}
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="flex-1 overflow-auto font-mono text-[11px]">
                      {diffRows.map((row, idx) => (
                        <div key={idx} ref={(el) => { rowRefs.current[idx] = el; }}>
                          {row.type === 'same' && (
                            <div className="flex border-b border-zinc-900/60 px-2 py-0.5 text-zinc-300">
                              <span className="w-9 shrink-0 select-none text-right pr-2 text-zinc-600">
                                {row.leftNo}
                              </span>
                              <span className="w-9 shrink-0 select-none text-right pr-2 text-zinc-600">
                                {row.rightNo}
                              </span>
                              <span className="w-4 shrink-0 text-zinc-500"> </span>
                              <span className="whitespace-pre-wrap break-all">{row.leftLine}</span>
                            </div>
                          )}
                          {(row.type === 'del' || row.type === 'replace') && row.leftLine !== null && (
                            <div className="flex border-b border-zinc-900/60 bg-rose-500/15 px-2 py-0.5 text-rose-200 [html.light_&]:text-rose-900">
                              <span className="w-9 shrink-0 select-none text-right pr-2 text-zinc-500">
                                {row.leftNo}
                              </span>
                              <span className="w-9 shrink-0 select-none text-right pr-2 text-zinc-600">
                                {' '}
                              </span>
                              <span className="w-4 shrink-0 text-rose-400 [html.light_&]:text-rose-700">-</span>
                              <span className="whitespace-pre-wrap break-all">{row.leftLine}</span>
                            </div>
                          )}
                          {(row.type === 'add' || row.type === 'replace') && row.rightLine !== null && (
                            <div className="flex border-b border-zinc-900/60 bg-emerald-500/15 px-2 py-0.5 text-emerald-200 [html.light_&]:text-emerald-900">
                              <span className="w-9 shrink-0 select-none text-right pr-2 text-zinc-600">
                                {' '}
                              </span>
                              <span className="w-9 shrink-0 select-none text-right pr-2 text-zinc-500">
                                {row.rightNo}
                              </span>
                              <span className="w-4 shrink-0 text-emerald-400 [html.light_&]:text-emerald-700">+</span>
                              <span className="whitespace-pre-wrap break-all">{row.rightLine}</span>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          }
        />
      )}

      {/* Sync Dry-Run Preview Modal */}
      {syncModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="flex max-h-[80vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950 shadow-2xl">
            <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
              <div>
                <h3 className="text-sm font-semibold text-zinc-100">
                  Sync Preview ({syncModal.direction})
                </h3>
                <p className="text-xs text-zinc-400">
                  Create: {syncModal.plan.summary.create} • Overwrite:{' '}
                  {syncModal.plan.summary.overwrite} • Delete: {syncModal.plan.summary.delete}
                </p>
              </div>
              {syncModal.direction !== 'newer-wins' && (
                <label className="flex items-center gap-2 text-xs text-zinc-300">
                  <input
                    type="checkbox"
                    checked={syncModal.deleteExtra}
                    onChange={(e) =>
                      void openSyncModal(syncModal.direction, e.target.checked)
                    }
                    className="accent-indigo-500"
                  />
                  Delete extra files in target
                </label>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-3">
              {syncModal.plan.items.length === 0 ? (
                <div className="py-8 text-center text-xs text-zinc-400">
                  Folders are already in sync for this direction.
                </div>
              ) : (
                <div className="space-y-1">
                  {syncModal.plan.items.map((item, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between rounded border border-zinc-800/80 bg-zinc-900/50 px-2.5 py-1.5 text-xs"
                    >
                      <span className="truncate font-mono text-[11px] text-zinc-200">
                        {item.relativePath}
                      </span>
                      <span className="shrink-0 text-[11px]">
                        <span
                          className={
                            item.action === 'delete'
                              ? 'text-rose-400'
                              : item.action === 'overwrite'
                              ? 'text-amber-400'
                              : 'text-emerald-400'
                          }
                        >
                          {item.action.toUpperCase()}
                        </span>{' '}
                        <span className="text-zinc-500">on {item.targetSide}</span>
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-zinc-800 px-4 py-3">
              <button
                type="button"
                onClick={() => setSyncModal(null)}
                className="rounded-md border border-zinc-800 px-3 py-1.5 text-xs text-zinc-300 hover:bg-zinc-900"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={syncModal.applying || syncModal.plan.items.length === 0 || !scanResult}
                onClick={async () => {
                  if (!scanResult) return;
                  setSyncModal((prev) => (prev ? { ...prev, applying: true } : null));
                  try {
                    const res = await workbenchApi.applySyncPlan({
                      leftPath: scanResult.leftPath,
                      rightPath: scanResult.rightPath,
                      direction: syncModal.direction,
                      deleteExtra: syncModal.deleteExtra,
                      mode,
                      ignorePatterns: parsedIgnorePatterns,
                      includePatterns: parsedIncludePatterns,
                    });
                    showToast(`Sync complete (${res.applied} operations)`, 'success');
                    setSyncModal(null);
                    await handleScan(scanResult.leftPath, scanResult.rightPath);
                  } catch (err) {
                    showToast(err instanceof Error ? err.message : 'Sync failed', 'error');
                    setSyncModal((prev) => (prev ? { ...prev, applying: false } : null));
                  }
                }}
                className="rounded-md bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-40"
              >
                {syncModal.applying ? 'Applying...' : 'Apply Sync'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
