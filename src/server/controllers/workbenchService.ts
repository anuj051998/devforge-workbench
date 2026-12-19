import { randomUUID, X509Certificate } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  CertInspectItem,
  CertInspectResponse,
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
