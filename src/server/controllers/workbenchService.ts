import { randomUUID, X509Certificate } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  CertInspectItem,
  CertInspectResponse,
  JsonQueryResult,
  SavedDiagram,
} from '../../shared/workbenchTypes.js';

function diagramsDir(folderPath: string): string {
  return path.join(folderPath, '.localpost-workbench', 'diagrams');
}

export async function listDiagrams(folderPath: string): Promise<SavedDiagram[]> {
  const dir = diagramsDir(folderPath);
  try {
    const files = await fs.readdir(dir);
    const out: SavedDiagram[] = [];
    for (const f of files) {
      if (!f.endsWith('.json')) continue;
      try {
        const raw = await fs.readFile(path.join(dir, f), 'utf8');
        out.push(JSON.parse(raw) as SavedDiagram);
      } catch {
        // skip corrupt diagram file
      }
    }
    return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch {
    return [];
  }
}

export async function saveDiagram(
  folderPath: string,
  diagram: Omit<SavedDiagram, 'id' | 'updatedAt'> & { id?: string }
): Promise<SavedDiagram> {
  const dir = diagramsDir(folderPath);
  await fs.mkdir(dir, { recursive: true });
  const saved: SavedDiagram = {
    id: diagram.id || randomUUID(),
    name: diagram.name.trim() || 'Untitled Diagram',
    type: diagram.type || 'flowchart',
    code: diagram.code,
    updatedAt: new Date().toISOString(),
  };
  await fs.writeFile(
    path.join(dir, `${saved.id}.json`),
    JSON.stringify(saved, null, 2),
    'utf8'
  );
  return saved;
}

export async function deleteDiagram(
  folderPath: string,
  id: string
): Promise<void> {
  const safeId = path.basename(id);
  const filePath = path.join(diagramsDir(folderPath), `${safeId}.json`);
  try {
    await fs.unlink(filePath);
  } catch {
    // ignore missing
  }
}

export function inspectPemCertificates(pemInput: string): CertInspectResponse {
  const trimmed = pemInput.trim();
  if (!trimmed) {
    return { certificates: [], error: 'No PEM certificate provided.' };
  }

  const blocks = trimmed.match(
    /-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g
  );
  const candidates = blocks && blocks.length > 0 ? blocks : [trimmed];

  const certificates: CertInspectItem[] = [];
  try {
    candidates.forEach((block, index) => {
      const cert = new X509Certificate(block);
      const validToMs = Date.parse(cert.validTo);
      const now = Date.now();
      const daysRemaining = Number.isFinite(validToMs)
        ? Math.floor((validToMs - now) / (1000 * 60 * 60 * 24))
        : 0;

      certificates.push({
        index,
        subject: cert.subject,
        issuer: cert.issuer,
        validFrom: cert.validFrom,
        validTo: cert.validTo,
        daysRemaining,
        isExpired: Number.isFinite(validToMs) ? validToMs < now : false,
        serialNumber: cert.serialNumber,
        fingerprint256: cert.fingerprint256,
        subjectAltName: cert.subjectAltName,
        ca: cert.ca,
      });
    });
    return { certificates };
  } catch (err) {
    return {
      certificates,
      error: err instanceof Error ? err.message : 'Failed to parse X.509 certificate',
    };
  }
}

function evalJsonPath(data: unknown, expr: string): unknown {
  const clean = expr.trim().replace(/^\$\.?/, '');
  if (!clean) return data;
  const parts = clean
    .replace(/\[(\d+|\*)\]/g, '.$1')
    .split('.')
    .filter(Boolean);
  let current: unknown[] = [data];
  for (const part of parts) {
    const next: unknown[] = [];
    for (const item of current) {
      if (part === '*') {
        if (Array.isArray(item)) next.push(...item);
        else if (item && typeof item === 'object') {
          next.push(...Object.values(item as Record<string, unknown>));
        }
      } else if (Array.isArray(item) && /^\d+$/.test(part)) {
        const idx = Number(part);
        if (idx < item.length) next.push(item[idx]);
      } else if (item && typeof item === 'object' && part in item) {
        next.push((item as Record<string, unknown>)[part]);
      }
    }
    current = next;
  }
  return current.length === 1 ? current[0] : current;
}

export function queryJsonData(
  jsonText: string,
  mode: 'sql' | 'jsonpath',
  queryExpr: string
): JsonQueryResult {
  const start = performance.now();
  try {
    const parsed = JSON.parse(jsonText);

    if (mode === 'jsonpath') {
      const rawResult = evalJsonPath(parsed, queryExpr || '$');
      const arr = Array.isArray(rawResult) ? rawResult : [rawResult];
      const rows = arr.map((item, idx) =>
        item && typeof item === 'object' && !Array.isArray(item)
          ? (item as Record<string, unknown>)
          : { index: idx, value: item }
      );
      const colSet = new Set<string>();
      rows.forEach((r) => Object.keys(r).forEach((k) => colSet.add(k)));
      return {
        columns: [...colSet],
        rows,
        rawResult,
        rowCount: rows.length,
        durationMs: Math.round((performance.now() - start) * 100) / 100,
      };
    }

    const tempDb = new DatabaseSync(':memory:');
    try {
      const records: Array<Record<string, unknown>> = Array.isArray(parsed)
        ? parsed.map((r) =>
            r && typeof r === 'object' && !Array.isArray(r)
              ? (r as Record<string, unknown>)
              : { value: r }
          )
        : parsed && typeof parsed === 'object'
          ? [parsed as Record<string, unknown>]
          : [{ value: parsed }];

      const colSet = new Set<string>();
      records.forEach((r) => Object.keys(r).forEach((k) => colSet.add(k)));
      const cols = [...colSet];
      const colDefs = [
        ...cols.map((c) => {
          const sampleVal = records.find(
            (r) => r[c] !== undefined && r[c] !== null
          )?.[c];
          const sqlType = typeof sampleVal === 'number' ? 'REAL' : 'TEXT';
          return `"${c.replace(/"/g, '""')}" ${sqlType}`;
        }),
        '"_raw" TEXT',
      ].join(', ');

      tempDb.exec(`CREATE TABLE data (${colDefs});`);
      const allCols = [...cols, '_raw'];
      const placeholders = allCols.map(() => '?').join(', ');
      const insert = tempDb.prepare(
        `INSERT INTO data (${allCols.map((c) => `"${c.replace(/"/g, '""')}"`).join(', ')}) VALUES (${placeholders})`
      );

      for (const r of records) {
        const vals = cols.map((c) => {
          const v = r[c];
          if (v === null || v === undefined) return null;
          if (typeof v === 'number') return v;
          if (typeof v === 'boolean') return v ? 1 : 0;
          return typeof v === 'object' ? JSON.stringify(v) : String(v);
        });
        vals.push(JSON.stringify(r));
        insert.run(...vals);
      }

      const stmt = tempDb.prepare(
        queryExpr.trim() || 'SELECT * FROM data LIMIT 100'
      );
      const rows = stmt.all() as Array<Record<string, unknown>>;
      const columns =
        rows.length > 0
          ? Object.keys(rows[0])
          : stmt.columns().map((c) => c.name);
      return {
        columns,
        rows,
        rawResult: rows,
        rowCount: rows.length,
        durationMs: Math.round((performance.now() - start) * 100) / 100,
      };
    } finally {
      tempDb.close();
    }
  } catch (err) {
    return {
      columns: [],
      rows: [],
      rowCount: 0,
      durationMs: Math.round((performance.now() - start) * 100) / 100,
      error: err instanceof Error ? err.message : 'JSON query failed',
    };
  }
}
