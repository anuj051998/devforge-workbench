import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  applySyncPlan,
  buildSyncPlan,
  copyFolderItems,
  readFolderFileDiff,
  resolveSafePath,
  saveFolderFile,
  scanFolders,
} from '../../src/server/controllers/folderCompareService.js';

test('folderCompareService: scans, diffs, copies, saves, and syncs two folders', async () => {
  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'lp-folder-compare-'));
  const leftDir = path.join(tmpRoot, 'left');
  const rightDir = path.join(tmpRoot, 'right');

  try {
    await fs.mkdir(path.join(leftDir, 'sub'), { recursive: true });
    await fs.mkdir(path.join(rightDir, 'sub'), { recursive: true });

    await fs.writeFile(path.join(leftDir, 'same.txt'), 'hello\nworld\n', 'utf8');
    await fs.writeFile(path.join(rightDir, 'same.txt'), 'hello\r\nworld\r\n', 'utf8');

    await fs.writeFile(path.join(leftDir, 'sub', 'app.json'), '{"v":1}\n', 'utf8');
    await fs.writeFile(path.join(rightDir, 'sub', 'app.json'), '{"v":2}\n', 'utf8');

    await fs.writeFile(path.join(leftDir, 'left-only.txt'), 'only-left', 'utf8');
    await fs.writeFile(path.join(rightDir, 'right-only.txt'), 'only-right', 'utf8');

    // Exact content mode sees CRLF vs LF as modified
    const contentScan = await scanFolders({
      leftPath: leftDir,
      rightPath: rightDir,
      mode: 'content',
    });
    assert.equal(contentScan.stats.totalFiles, 4);
    assert.equal(contentScan.stats.modified, 2);
    assert.equal(contentScan.stats.leftOnly, 1);
    assert.equal(contentScan.stats.rightOnly, 1);

    // Text-normalized mode sees CRLF vs LF as identical
    const normScan = await scanFolders({
      leftPath: leftDir,
      rightPath: rightDir,
      mode: 'text-normalized',
    });
    assert.equal(normScan.stats.identical, 1);
    assert.equal(normScan.stats.modified, 1);

    // Read file diff
    const fileDiff = await readFolderFileDiff({
      leftPath: leftDir,
      rightPath: rightDir,
      relativePath: 'sub/app.json',
    });
    assert.equal(fileDiff.isBinary, false);
    assert.match(fileDiff.leftText, /"v":1/);
    assert.match(fileDiff.rightText, /"v":2/);

    // Save edited file
    await saveFolderFile({
      rootPath: rightDir,
      relativePath: 'sub/app.json',
      content: '{"v":1}\n',
    });
    const afterSave = await scanFolders({
      leftPath: leftDir,
      rightPath: rightDir,
      mode: 'text-normalized',
    });
    assert.equal(afterSave.stats.modified, 0);
    assert.equal(afterSave.stats.identical, 2);

    // Copy left-only.txt -> right
    await copyFolderItems({
      sourceRoot: leftDir,
      targetRoot: rightDir,
      relativePaths: ['left-only.txt'],
    });
    const afterCopy = await scanFolders({
      leftPath: leftDir,
      rightPath: rightDir,
      mode: 'text-normalized',
    });
    assert.equal(afterCopy.stats.leftOnly, 0);
    assert.equal(afterCopy.stats.rightOnly, 1);

    // Sync plan & apply (left-to-right with deleteExtra)
    const plan = await buildSyncPlan({
      leftPath: leftDir,
      rightPath: rightDir,
      direction: 'left-to-right',
      deleteExtra: true,
      mode: 'text-normalized',
    });
    assert.equal(plan.summary.delete, 1);
    await applySyncPlan({
      leftPath: leftDir,
      rightPath: rightDir,
      direction: 'left-to-right',
      deleteExtra: true,
      mode: 'text-normalized',
    });
    const finalScan = await scanFolders({
      leftPath: leftDir,
      rightPath: rightDir,
      mode: 'text-normalized',
    });
    assert.equal(finalScan.stats.totalFiles, 3);
    assert.equal(finalScan.stats.identical, 3);

    // Path traversal guard
    assert.throws(() => resolveSafePath(leftDir, '../outside.txt'));
  } finally {
    await fs.rm(tmpRoot, { recursive: true, force: true });
  }
});
