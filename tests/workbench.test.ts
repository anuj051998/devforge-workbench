import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  deleteDiagram,
  inspectPemCertificates,
  listDiagrams,
  saveDiagram,
} from '../src/server/controllers/workbenchService.js';

describe('workbenchService', () => {
  it('saves, lists, and deletes diagrams in project folder', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lp-wb-test-'));
    try {
      const saved = await saveDiagram(tmpDir, {
        name: 'Auth Sequence',
        type: 'sequence',
        code: 'sequenceDiagram\nA->>B: Hi',
      });
      assert.ok(saved.id);
      assert.equal(saved.name, 'Auth Sequence');

      const listed = await listDiagrams(tmpDir);
      assert.equal(listed.length, 1);
      assert.equal(listed[0].id, saved.id);

      await deleteDiagram(tmpDir, saved.id);
      const afterDelete = await listDiagrams(tmpDir);
      assert.equal(afterDelete.length, 0);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('returns clear error when PEM input is empty or invalid', () => {
    const emptyRes = inspectPemCertificates('');
    assert.equal(emptyRes.certificates.length, 0);
    assert.ok(emptyRes.error);

    const badRes = inspectPemCertificates('not-a-cert');
    assert.equal(badRes.certificates.length, 0);
    assert.ok(badRes.error);
  });
});
