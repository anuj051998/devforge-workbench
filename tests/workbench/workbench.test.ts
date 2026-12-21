import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  deleteDiagram,
  inspectPemCertificates,
  listDiagrams,
  queryJsonData,
  saveDiagram,
} from '../../src/server/controllers/workbenchService.js';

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

  it('queries JSON payloads using SQL-over-JSON and JSONPath', () => {
    const payload = JSON.stringify([
      { id: 1, service: 'auth', latencyMs: 40 },
      { id: 2, service: 'orders', latencyMs: 250 },
      { id: 3, service: 'orders', latencyMs: 150 },
    ]);
    const sqlRes = queryJsonData(
      payload,
      'sql',
      "SELECT service, COUNT(*) AS cnt FROM data WHERE service = 'orders' GROUP BY service;"
    );
    assert.equal(sqlRes.error, undefined);
    assert.equal(sqlRes.rows.length, 1);
    assert.equal(sqlRes.rows[0].cnt, 2);

    const jpRes = queryJsonData(payload, 'jsonpath', '$[*].service');
    assert.equal(jpRes.error, undefined);
    assert.equal(jpRes.rowCount, 3);
  });

  it('materializes nested array-of-objects fields as SQL child tables', () => {
    const payload = JSON.stringify([
      {
        id: 'loan-1',
        name: 'Car Loan',
        installments: [
          { installmentNumber: 1, amount: 12601, isPaid: true },
          { installmentNumber: 2, amount: 12601, isPaid: false },
        ],
      },
    ]);
    const childSql = queryJsonData(
      payload,
      'sql',
      'SELECT _parent_id, installmentNumber, amount FROM installments WHERE isPaid = 1;'
    );
    assert.equal(childSql.error, undefined);
    assert.equal(childSql.rows.length, 1);
    assert.equal(childSql.rows[0]._parent_id, 'loan-1');
    assert.equal(childSql.rows[0].installmentNumber, 1);

    const childJp = queryJsonData(payload, 'jsonpath', '$[*].installments[*]');
    assert.equal(childJp.error, undefined);
    assert.equal(childJp.rowCount, 2);
  });
});
