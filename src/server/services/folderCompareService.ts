import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

async function runGitBuffer(cwd: string, args: string[]): Promise<Buffer> {
  const { stdout } = await execFileAsync('git', args, {
    cwd,
    encoding: 'buffer',
    maxBuffer: 25 * 1024 * 1024,
  });
  return stdout;
}

export async function listGitRefs(repoPath: string): Promise<{
  isGitRepo: boolean;
  repoRoot?: string;
  currentBranch?: string;
  refs: string[];
}> {
  try {
    const abs = path.resolve(repoPath);
    const rootBuf = await runGitBuffer(abs, ['rev-parse', '--show-toplevel']);
    const repoRoot = rootBuf.toString('utf8').trim();
    const branchBuf = await runGitBuffer(repoRoot, ['rev-parse', '--abbrev-ref', 'HEAD']).catch(
      () => Buffer.from('HEAD')
    );
    const currentBranch = branchBuf.toString('utf8').trim();
    const refsOut = await runGitBuffer(repoRoot, [
      'for-each-ref',
      '--format=%(refname:short)',
      'refs/heads',
      'refs/remotes',
      'refs/tags',
    ]).catch(() => Buffer.alloc(0));
    const refs = Array.from(
      new Set([
        'HEAD',
        'HEAD~1',
        ...refsOut
          .toString('utf8')
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean),
      ])
    );
    return { isGitRepo: true, repoRoot, currentBranch, refs };
  } catch {
    return { isGitRepo: false, refs: [] };
  }
}

async function walkGitTree(
  repoRoot: string,
  gitRef: string,
  ignorePatterns: string[],
  includePatterns: string[]
): Promise<Map<string, ScannedNode>> {
  const map = new Map<string, ScannedNode>();
  const buf = await runGitBuffer(repoRoot, ['ls-tree', '-r', '-l', '-z', gitRef]);
  const records = buf.toString('utf8').split('\0').filter(Boolean);
  const dirsAdded = new Set<string>();

  for (const rec of records) {
    const tabIdx = rec.indexOf('\t');
    if (tabIdx === -1) continue;
    const meta = rec.slice(0, tabIdx).trim().split(/\s+/);
    const relPath = rec.slice(tabIdx + 1);
    const size = Number(meta[3]) || 0;
    const name = path.posix.basename(relPath);
    if (shouldIgnore(relPath, name, false, ignorePatterns, includePatterns)) continue;

    const parts = relPath.split('/');
    for (let i = 1; i < parts.length; i++) {
      const dirRel = parts.slice(0, i).join('/');
      const dirName = parts[i - 1];
      if (shouldIgnore(dirRel, dirName, true, ignorePatterns, includePatterns)) {
        break;
      }
      if (!dirsAdded.has(dirRel)) {
        dirsAdded.add(dirRel);
        map.set(dirRel, {
          relativePath: dirRel,
          name: dirName,
          isDir: true,
          size: 0,
          mtimeMs: 0,
          mtimeIso: '',
        });
      }
    }

    map.set(relPath, {
      relativePath: relPath,
      name,
      isDir: false,
      size,
      mtimeMs: 0,
      mtimeIso: '',
    });
  }
  return map;
}

async function readGitBlob(repoRoot: string, gitRef: string, relPath: string): Promise<Buffer | null> {
  try {
    return await runGitBuffer(repoRoot, ['show', `${gitRef}:${relPath}`]);
  } catch {
    return null;
  }
}
import type {
  FolderCompareEntry,
  FolderCompareMode,
  FolderCompareResponse,
  FolderCompareStats,
  FolderFileDiffResponse,
  FolderSyncDirection,
  FolderSyncPlanItem,
  FolderSyncPlanResponse,
} from '../../shared/workbenchTypes.js';

const DEFAULT_IGNORES = ['.git', 'node_modules', 'dist', 'bin', 'obj', '.DS_Store'];

const BINARY_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.bmp', '.tiff',
  '.pdf', '.zip', '.tar', '.gz', '.7z', '.rar',
  '.exe', '.dll', '.so', '.dylib', '.bin', '.obj', '.pdb',
  '.woff', '.woff2', '.ttf', '.eot', '.otf',
  '.mp3', '.mp4', '.wav', '.avi', '.mov', '.webm',
  '.sqlite', '.db', '.pyc', '.class', '.jar',
]);

const IMAGE_MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.bmp': 'image/bmp',
  '.ico': 'image/x-icon',
};

const MAX_TEXT_DIFF_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_LINE_COUNT_BYTES = 512 * 1024; // 512 KB for scan-time +/- line counts
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

export function resolveSafePath(rootDir: string, relativePath: string): string {
  const absRoot = path.resolve(rootDir);
  const cleanRel = relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
  const resolved = path.resolve(absRoot, cleanRel);
  const rel = path.relative(absRoot, resolved);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`Path escapes root directory: ${relativePath}`);
  }
  return resolved;
}

function globToRegex(pattern: string): RegExp {
  const escaped = pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '<<GLOBSTAR>>')
    .replace(/\*/g, '[^/]*')
    .replace(/\?/g, '[^/]')
    .replace(/<<GLOBSTAR>>/g, '.*');
  return new RegExp(`^${escaped}$`, 'i');
}

function matchesPattern(relPath: string, name: string, pattern: string): boolean {
  const p = pattern.trim();
  if (!p) return false;
  const rx = globToRegex(p);
  return rx.test(name) || rx.test(relPath) || relPath.split('/').some((seg) => rx.test(seg));
}

function shouldIgnore(
  relPath: string,
  name: string,
  isDir: boolean,
  ignorePatterns: string[],
  includePatterns: string[]
): boolean {
  for (const pat of ignorePatterns) {
    if (matchesPattern(relPath, name, pat)) return true;
  }
  if (!isDir && includePatterns.length > 0) {
    const positives = includePatterns.filter((p) => !p.startsWith('!'));
    const negatives = includePatterns.filter((p) => p.startsWith('!')).map((p) => p.slice(1));
    for (const neg of negatives) {
      if (matchesPattern(relPath, name, neg)) return true;
    }
    if (positives.length > 0) {
      const ok = positives.some((pos) => matchesPattern(relPath, name, pos));
      if (!ok) return true;
    }
  }
  return false;
}

function isBinaryBuffer(buf: Buffer, filePath: string): boolean {
  const ext = path.extname(filePath).toLowerCase();
  if (BINARY_EXTENSIONS.has(ext)) return true;
  const checkLen = Math.min(buf.length, 8192);
  for (let i = 0; i < checkLen; i++) {
    if (buf[i] === 0) return true;
  }
  return false;
}

function normalizeText(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n');
}

function sha256(buf: Buffer): string {
  return createHash('sha256').update(buf).digest('hex');
}

function countLineDiff(leftText: string, rightText: string): { added: number; removed: number } {
  const a = leftText.split(/\r?\n/);
  const b = rightText.split(/\r?\n/);
  const n = a.length;
  const m = b.length;

  if (n * m > 200_000) {
    const aSet = new Set(a);
    const bSet = new Set(b);
    let removed = 0;
    let added = 0;
    for (const line of a) if (!bSet.has(line)) removed++;
    for (const line of b) if (!aSet.has(line)) added++;
    return { added, removed };
  }

  const dp = new Int32Array((n + 1) * (m + 1));
  const cols = m + 1;
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        dp[i * cols + j] = dp[(i + 1) * cols + (j + 1)] + 1;
      } else {
        const down = dp[(i + 1) * cols + j];
        const right = dp[i * cols + (j + 1)];
        dp[i * cols + j] = down >= right ? down : right;
      }
    }
  }
  const lcs = dp[0];
  return {
    removed: n - lcs,
    added: m - lcs,
  };
}

interface ScannedNode {
  relativePath: string;
  name: string;
  isDir: boolean;
  size: number;
  mtimeMs: number;
  mtimeIso: string;
}

async function walkFolder(
  rootDir: string,
  ignorePatterns: string[],
  includePatterns: string[]
): Promise<Map<string, ScannedNode>> {
  const map = new Map<string, ScannedNode>();
  const absRoot = path.resolve(rootDir);

  async function walk(currentDir: string, relPrefix: string): Promise<void> {
    const dirents = await fs.readdir(currentDir, { withFileTypes: true });
    for (const d of dirents) {
      const relPath = relPrefix ? `${relPrefix}/${d.name}` : d.name;
      const isDir = d.isDirectory();
      if (shouldIgnore(relPath, d.name, isDir, ignorePatterns, includePatterns)) {
        continue;
      }
      const fullPath = path.join(currentDir, d.name);
      try {
        const stat = await fs.stat(fullPath);
        map.set(relPath, {
          relativePath: relPath,
          name: d.name,
          isDir: stat.isDirectory(),
          size: stat.isDirectory() ? 0 : stat.size,
          mtimeMs: stat.mtimeMs,
          mtimeIso: stat.mtime.toISOString(),
        });
        if (stat.isDirectory()) {
          await walk(fullPath, relPath);
        }
      } catch {
        // Skip unreadable entries (e.g., locked OS files or broken symlinks)
      }
    }
  }

  await walk(absRoot, '');
  return map;
}

export async function scanFolders(opts: {
  leftPath: string;
  rightPath: string;
  rightGitRef?: string;
  mode?: FolderCompareMode;
  ignorePatterns?: string[];
  includePatterns?: string[];
}): Promise<FolderCompareResponse> {
  const start = Date.now();
  const mode: FolderCompareMode = opts.mode ?? 'content';
  const leftRoot = path.resolve(opts.leftPath);
  const rightGitRef = opts.rightGitRef?.trim() || undefined;
  const rightRoot = rightGitRef ? leftRoot : path.resolve(opts.rightPath);

  const [leftStat, rightStat] = await Promise.all([
    fs.stat(leftRoot).catch(() => null),
    rightGitRef ? Promise.resolve(null) : fs.stat(rightRoot).catch(() => null),
  ]);
  if (!leftStat || !leftStat.isDirectory()) {
    throw new Error(`Left path is not an accessible directory: ${leftRoot}`);
  }
  if (!rightGitRef && (!rightStat || !rightStat.isDirectory())) {
    throw new Error(`Right path is not an accessible directory: ${rightRoot}`);
  }

  const ignorePatterns = opts.ignorePatterns ?? DEFAULT_IGNORES;
  const includePatterns = (opts.includePatterns ?? []).filter((p) => p.trim().length > 0);

  const [leftMap, rightMap] = await Promise.all([
    walkFolder(leftRoot, ignorePatterns, includePatterns),
    rightGitRef
      ? walkGitTree(leftRoot, rightGitRef, ignorePatterns, includePatterns)
      : walkFolder(rightRoot, ignorePatterns, includePatterns),
  ]);

  const allPaths = Array.from(new Set([...leftMap.keys(), ...rightMap.keys()])).sort((a, b) =>
    a.localeCompare(b)
  );

  const stats: FolderCompareStats = {
    totalFiles: 0,
    identical: 0,
    modified: 0,
    leftOnly: 0,
    rightOnly: 0,
    typeMismatch: 0,
    dirs: 0,
  };

  const entries: FolderCompareEntry[] = [];

  for (const relPath of allPaths) {
    const l = leftMap.get(relPath);
    const r = rightMap.get(relPath);
    const name = l?.name ?? r?.name ?? path.posix.basename(relPath);

    if (l && !r) {
      if (l.isDir) stats.dirs++;
      else {
        stats.totalFiles++;
        stats.leftOnly++;
      }
      entries.push({
        relativePath: relPath,
        name,
        isDir: l.isDir,
        status: 'left-only',
        leftExists: true,
        rightExists: false,
        leftSize: l.size,
        leftMtime: l.mtimeIso,
      });
      continue;
    }

    if (!l && r) {
      if (r.isDir) stats.dirs++;
      else {
        stats.totalFiles++;
        stats.rightOnly++;
      }
      entries.push({
        relativePath: relPath,
        name,
        isDir: r.isDir,
        status: 'right-only',
        leftExists: false,
        rightExists: true,
        rightSize: r.size,
        rightMtime: r.mtimeIso,
      });
      continue;
    }

    if (!l || !r) continue;

    if (l.isDir !== r.isDir) {
      stats.totalFiles++;
      stats.typeMismatch++;
      entries.push({
        relativePath: relPath,
        name,
        isDir: false,
        status: 'type-mismatch',
        leftExists: true,
        rightExists: true,
        leftSize: l.size,
        rightSize: r.size,
        leftMtime: l.mtimeIso,
        rightMtime: r.mtimeIso,
      });
      continue;
    }

    if (l.isDir && r.isDir) {
      stats.dirs++;
      entries.push({
        relativePath: relPath,
        name,
        isDir: true,
        status: 'identical',
        leftExists: true,
        rightExists: true,
        leftMtime: l.mtimeIso,
        rightMtime: r.mtimeIso,
      });
      continue;
    }

    stats.totalFiles++;
    const leftFull = path.join(leftRoot, relPath);
    const rightFull = path.join(rightRoot, relPath);

    if (mode === 'metadata') {
      const sameSize = l.size === r.size;
      const sameTime = Math.abs(Math.floor(l.mtimeMs / 1000) - Math.floor(r.mtimeMs / 1000)) <= 1;
      const status = sameSize && sameTime ? 'identical' : 'modified';
      if (status === 'identical') stats.identical++;
      else stats.modified++;
      entries.push({
        relativePath: relPath,
        name,
        isDir: false,
        status,
        leftExists: true,
        rightExists: true,
        leftSize: l.size,
        rightSize: r.size,
        leftMtime: l.mtimeIso,
        rightMtime: r.mtimeIso,
      });
      continue;
    }

    // Content or text-normalized comparison
    if (mode === 'content' && l.size !== r.size) {
      stats.modified++;
      let isBinary = BINARY_EXTENSIONS.has(path.extname(relPath).toLowerCase());
      let addedLines: number | undefined;
      let removedLines: number | undefined;
      if (!isBinary && l.size <= MAX_LINE_COUNT_BYTES && r.size <= MAX_LINE_COUNT_BYTES) {
        const [lb, rb] = await Promise.all([
          fs.readFile(leftFull),
          rightGitRef
            ? readGitBlob(leftRoot, rightGitRef, relPath)
            : fs.readFile(rightFull),
        ]);
        if (rb) {
          isBinary = isBinaryBuffer(lb, leftFull) || isBinaryBuffer(rb, rightFull);
          if (!isBinary) {
            const counts = countLineDiff(lb.toString('utf8'), rb.toString('utf8'));
            addedLines = counts.added;
            removedLines = counts.removed;
          }
        }
      }
      entries.push({
        relativePath: relPath,
        name,
        isDir: false,
        status: 'modified',
        leftExists: true,
        rightExists: true,
        leftSize: l.size,
        rightSize: r.size,
        leftMtime: l.mtimeIso,
        rightMtime: r.mtimeIso,
        isBinary,
        addedLines,
        removedLines,
      });
      continue;
    }

    const [lb, rbRaw] = await Promise.all([
      fs.readFile(leftFull),
      rightGitRef
        ? readGitBlob(leftRoot, rightGitRef, relPath)
        : fs.readFile(rightFull),
    ]);
    const rb = rbRaw ?? Buffer.alloc(0);
    const isBinary = isBinaryBuffer(lb, leftFull) || isBinaryBuffer(rb, rightFull);
    const lHash = sha256(lb);
    const rHash = sha256(rb);

    let same = lHash === rHash;
    let addedLines: number | undefined;
    let removedLines: number | undefined;

    if (!same && !isBinary) {
      const lText = lb.toString('utf8');
      const rText = rb.toString('utf8');
      if (mode === 'text-normalized' && normalizeText(lText) === normalizeText(rText)) {
        same = true;
      } else if (l.size <= MAX_LINE_COUNT_BYTES && r.size <= MAX_LINE_COUNT_BYTES) {
        const counts = countLineDiff(lText, rText);
        addedLines = counts.added;
        removedLines = counts.removed;
      }
    }

    const status = same ? 'identical' : 'modified';
    if (status === 'identical') stats.identical++;
    else stats.modified++;

    entries.push({
      relativePath: relPath,
      name,
      isDir: false,
      status,
      leftExists: true,
      rightExists: true,
      leftSize: l.size,
      rightSize: r.size,
      leftMtime: l.mtimeIso,
      rightMtime: r.mtimeIso,
      leftHash: lHash,
      rightHash: rHash,
      isBinary,
      addedLines,
      removedLines,
    });
  }

  // Update directory statuses based on children
  const dirHasDiff = new Set<string>();
  for (const e of entries) {
    if (!e.isDir && e.status !== 'identical') {
      const parts = e.relativePath.split('/');
      for (let i = 1; i < parts.length; i++) {
        dirHasDiff.add(parts.slice(0, i).join('/'));
      }
    }
  }
  for (const e of entries) {
    if (e.isDir && e.status === 'identical' && dirHasDiff.has(e.relativePath)) {
      e.status = 'modified';
    }
  }

  return {
    leftPath: leftRoot,
    rightPath: rightGitRef ? `${leftRoot} (${rightGitRef})` : rightRoot,
    rightGitRef,
    mode,
    durationMs: Date.now() - start,
    stats,
    entries,
  };
}

export async function readFolderFileDiff(opts: {
  leftPath: string;
  rightPath: string;
  rightGitRef?: string;
  relativePath: string;
}): Promise<FolderFileDiffResponse> {
  const leftFull = resolveSafePath(opts.leftPath, opts.relativePath);
  const rightGitRef = opts.rightGitRef?.trim() || undefined;
  const rightFull = resolveSafePath(
    rightGitRef ? opts.leftPath : opts.rightPath,
    opts.relativePath
  );

  const [lStat, rStat] = await Promise.all([
    fs.stat(leftFull).catch(() => null),
    rightGitRef ? Promise.resolve(null) : fs.stat(rightFull).catch(() => null),
  ]);

  const leftExists = Boolean(lStat && lStat.isFile());
  let rightExists = Boolean(rStat && rStat.isFile());
  const ext = path.extname(opts.relativePath).toLowerCase();
  const imgMime = IMAGE_MIME[ext];

  let lb: Buffer | null = null;
  let rb: Buffer | null = null;
  let truncated = false;

  if (leftExists && lStat) {
    if (lStat.size > MAX_TEXT_DIFF_BYTES && !imgMime) {
      truncated = true;
      const fh = await fs.open(leftFull, 'r');
      lb = Buffer.alloc(MAX_TEXT_DIFF_BYTES);
      await fh.read(lb, 0, MAX_TEXT_DIFF_BYTES, 0);
      await fh.close();
    } else if (!imgMime || lStat.size <= MAX_IMAGE_BYTES) {
      lb = await fs.readFile(leftFull);
    }
  }

  if (rightGitRef) {
    rb = await readGitBlob(path.resolve(opts.leftPath), rightGitRef, opts.relativePath);
    rightExists = rb !== null;
    if (rb && rb.length > MAX_TEXT_DIFF_BYTES && !imgMime) {
      truncated = true;
      rb = rb.subarray(0, MAX_TEXT_DIFF_BYTES);
    }
  } else if (rightExists && rStat) {
    if (rStat.size > MAX_TEXT_DIFF_BYTES && !imgMime) {
      truncated = true;
      const fh = await fs.open(rightFull, 'r');
      rb = Buffer.alloc(MAX_TEXT_DIFF_BYTES);
      await fh.read(rb, 0, MAX_TEXT_DIFF_BYTES, 0);
      await fh.close();
    } else if (!imgMime || rStat.size <= MAX_IMAGE_BYTES) {
      rb = await fs.readFile(rightFull);
    }
  }

  const isBinary = Boolean(
    (lb && isBinaryBuffer(lb, leftFull)) || (rb && isBinaryBuffer(rb, rightFull))
  );

  return {
    relativePath: opts.relativePath,
    isBinary,
    leftExists,
    rightExists,
    leftText: !isBinary && lb ? lb.toString('utf8') : '',
    rightText: !isBinary && rb ? rb.toString('utf8') : '',
    leftSize: lStat?.size,
    rightSize: rightGitRef ? rb?.length : rStat?.size,
    leftHash: lb ? sha256(lb) : undefined,
    rightHash: rb ? sha256(rb) : undefined,
    leftImageDataUrl:
      imgMime && lb && lb.length <= MAX_IMAGE_BYTES
        ? `data:${imgMime};base64,${lb.toString('base64')}`
        : undefined,
    rightImageDataUrl:
      imgMime && rb && rb.length <= MAX_IMAGE_BYTES
        ? `data:${imgMime};base64,${rb.toString('base64')}`
        : undefined,
    truncated,
  };
}

export async function saveFolderFile(opts: {
  rootPath: string;
  relativePath: string;
  content: string;
}): Promise<{ ok: true; size: number }> {
  const full = resolveSafePath(opts.rootPath, opts.relativePath);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, opts.content, 'utf8');
  const stat = await fs.stat(full);
  return { ok: true, size: stat.size };
}

export async function copyFolderItems(opts: {
  sourceRoot: string;
  targetRoot: string;
  relativePaths: string[];
}): Promise<{ copied: number }> {
  let copied = 0;
  for (const rel of opts.relativePaths) {
    const src = resolveSafePath(opts.sourceRoot, rel);
    const dst = resolveSafePath(opts.targetRoot, rel);
    const stat = await fs.stat(src).catch(() => null);
    if (!stat) continue;
    await fs.mkdir(path.dirname(dst), { recursive: true });
    await fs.cp(src, dst, { recursive: true, force: true });
    copied++;
  }
  return { copied };
}

export async function deleteFolderItems(opts: {
  leftPath?: string;
  rightPath?: string;
  target: 'left' | 'right' | 'both';
  relativePaths: string[];
}): Promise<{ deleted: number }> {
  let deleted = 0;
  for (const rel of opts.relativePaths) {
    if ((opts.target === 'left' || opts.target === 'both') && opts.leftPath) {
      const full = resolveSafePath(opts.leftPath, rel);
      await fs.rm(full, { recursive: true, force: true });
      deleted++;
    }
    if ((opts.target === 'right' || opts.target === 'both') && opts.rightPath) {
      const full = resolveSafePath(opts.rightPath, rel);
      await fs.rm(full, { recursive: true, force: true });
      deleted++;
    }
  }
  return { deleted };
}

export async function buildSyncPlan(opts: {
  leftPath: string;
  rightPath: string;
  direction: FolderSyncDirection;
  deleteExtra?: boolean;
  mode?: FolderCompareMode;
  ignorePatterns?: string[];
  includePatterns?: string[];
}): Promise<FolderSyncPlanResponse> {
  const scan = await scanFolders({
    leftPath: opts.leftPath,
    rightPath: opts.rightPath,
    mode: opts.mode ?? 'content',
    ignorePatterns: opts.ignorePatterns,
    includePatterns: opts.includePatterns,
  });

  const items: FolderSyncPlanItem[] = [];
  for (const e of scan.entries) {
    if (e.isDir) continue;

    if (opts.direction === 'left-to-right') {
      if (e.status === 'left-only') {
        items.push({
          relativePath: e.relativePath,
          action: 'create',
          targetSide: 'right',
          isDir: false,
          size: e.leftSize,
        });
      } else if (e.status === 'modified' || e.status === 'type-mismatch') {
        items.push({
          relativePath: e.relativePath,
          action: 'overwrite',
          targetSide: 'right',
          isDir: false,
          size: e.leftSize,
        });
      } else if (e.status === 'right-only' && opts.deleteExtra) {
        items.push({
          relativePath: e.relativePath,
          action: 'delete',
          targetSide: 'right',
          isDir: false,
          size: e.rightSize,
        });
      }
    } else if (opts.direction === 'right-to-left') {
      if (e.status === 'right-only') {
        items.push({
          relativePath: e.relativePath,
          action: 'create',
          targetSide: 'left',
          isDir: false,
          size: e.rightSize,
        });
      } else if (e.status === 'modified' || e.status === 'type-mismatch') {
        items.push({
          relativePath: e.relativePath,
          action: 'overwrite',
          targetSide: 'left',
          isDir: false,
          size: e.rightSize,
        });
      } else if (e.status === 'left-only' && opts.deleteExtra) {
        items.push({
          relativePath: e.relativePath,
          action: 'delete',
          targetSide: 'left',
          isDir: false,
          size: e.leftSize,
        });
      }
    } else {
      // newer-wins
      if (e.status === 'left-only') {
        items.push({
          relativePath: e.relativePath,
          action: 'create',
          targetSide: 'right',
          isDir: false,
          size: e.leftSize,
        });
      } else if (e.status === 'right-only') {
        items.push({
          relativePath: e.relativePath,
          action: 'create',
          targetSide: 'left',
          isDir: false,
          size: e.rightSize,
        });
      } else if (e.status === 'modified') {
        const lTime = e.leftMtime ? Date.parse(e.leftMtime) : 0;
        const rTime = e.rightMtime ? Date.parse(e.rightMtime) : 0;
        if (lTime >= rTime) {
          items.push({
            relativePath: e.relativePath,
            action: 'overwrite',
            targetSide: 'right',
            isDir: false,
            size: e.leftSize,
          });
        } else {
          items.push({
            relativePath: e.relativePath,
            action: 'overwrite',
            targetSide: 'left',
            isDir: false,
            size: e.rightSize,
          });
        }
      }
    }
  }

  return {
    direction: opts.direction,
    items,
    summary: {
      create: items.filter((i) => i.action === 'create').length,
      overwrite: items.filter((i) => i.action === 'overwrite').length,
      delete: items.filter((i) => i.action === 'delete').length,
    },
  };
}

export async function applySyncPlan(opts: {
  leftPath: string;
  rightPath: string;
  direction: FolderSyncDirection;
  deleteExtra?: boolean;
  mode?: FolderCompareMode;
  ignorePatterns?: string[];
  includePatterns?: string[];
}): Promise<{ applied: number; summary: FolderSyncPlanResponse['summary'] }> {
  const plan = await buildSyncPlan(opts);
  for (const item of plan.items) {
    if (item.action === 'delete') {
      const root = item.targetSide === 'left' ? opts.leftPath : opts.rightPath;
      const target = resolveSafePath(root, item.relativePath);
      await fs.rm(target, { recursive: true, force: true });
    } else {
      const srcRoot = item.targetSide === 'right' ? opts.leftPath : opts.rightPath;
      const dstRoot = item.targetSide === 'right' ? opts.rightPath : opts.leftPath;
      const src = resolveSafePath(srcRoot, item.relativePath);
      const dst = resolveSafePath(dstRoot, item.relativePath);
      await fs.mkdir(path.dirname(dst), { recursive: true });
      await fs.cp(src, dst, { recursive: true, force: true });
    }
  }
  return { applied: plan.items.length, summary: plan.summary };
}

export async function generateUnifiedPatch(opts: {
  leftPath: string;
  rightPath: string;
  relativePaths: string[];
}): Promise<{ patch: string }> {
  const chunks: string[] = [];
  for (const rel of opts.relativePaths) {
    const fileDiff = await readFolderFileDiff({
      leftPath: opts.leftPath,
      rightPath: opts.rightPath,
      relativePath: rel,
    });
    if (fileDiff.isBinary) continue;
    const a = fileDiff.leftExists ? fileDiff.leftText.split(/\r?\n/) : [];
    const b = fileDiff.rightExists ? fileDiff.rightText.split(/\r?\n/) : [];
    chunks.push(`--- a/${rel}`);
    chunks.push(`+++ b/${rel}`);
    chunks.push(`@@ -1,${a.length} +1,${b.length} @@`);
    for (const line of a) chunks.push(`-${line}`);
    for (const line of b) chunks.push(`+${line}`);
  }
  return { patch: chunks.join('\n') };
}

export async function revealInExplorer(opts: {
  rootPath: string;
  relativePath?: string;
}): Promise<{ ok: boolean }> {
  const target = opts.relativePath
    ? resolveSafePath(opts.rootPath, opts.relativePath)
    : path.resolve(opts.rootPath);

  if (process.platform === 'win32') {
    execFile('explorer.exe', [`/select,${target}`], () => {});
    return { ok: true };
  }
  if (process.platform === 'darwin') {
    execFile('open', ['-R', target], () => {});
    return { ok: true };
  }
  execFile('xdg-open', [path.dirname(target)], () => {});
  return { ok: true };
}
