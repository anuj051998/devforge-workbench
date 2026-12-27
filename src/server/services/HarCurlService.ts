import { randomUUID } from 'node:crypto';
import type { Collection, HttpMethod, HttpRequestItem } from '../../shared/types.js';
import { BadRequestError } from '../errors/HttpError.js';
import { parseCurlCommand } from '../importers.js';
import { projectService } from './ProjectService.js';
import { toolHistoryService } from './ToolHistoryService.js';

export interface AnalyzedHarEntry {
  id: string;
  method: HttpMethod;
  url: string;
  domain: string;
  status: number;
  statusText: string;
  durationMs: number;
  sizeBytes: number;
  mimeType: string;
  requestHeaders: Record<string, string>;
  requestBody: string;
  responseHeaders: Record<string, string>;
  responseBody: string;
}

export class HarCurlService {
  async analyzeHar(content: string) {
    let parsed: { log?: { entries?: Array<Record<string, unknown>> } };
    try {
      parsed = JSON.parse(content) as typeof parsed;
    } catch {
      throw new BadRequestError('Invalid HAR JSON');
    }

    const rawEntries = parsed?.log?.entries;
    if (!Array.isArray(rawEntries)) {
      throw new BadRequestError('HAR missing log.entries[]');
    }

    const entries: AnalyzedHarEntry[] = rawEntries.map((entry) => {
      const req = (entry.request ?? {}) as Record<string, unknown>;
      const res = (entry.response ?? {}) as Record<string, unknown>;
      const url = String(req.url ?? '');
      let domain = '';
      try {
        domain = new URL(url).hostname;
      } catch {
        domain = 'unknown';
      }
      const toMap = (arr: unknown): Record<string, string> => {
        const out: Record<string, string> = {};
        if (Array.isArray(arr)) {
          for (const h of arr) {
            if (h && typeof h === 'object' && 'name' in h) {
              out[String((h as { name: unknown }).name)] = String(
                (h as { value?: unknown }).value ?? ''
              );
            }
          }
        }
        return out;
      };
      const postData = req.postData as { text?: string } | undefined;
      const resContent = res.content as { text?: string; size?: number; mimeType?: string } | undefined;

      return {
        id: randomUUID(),
        method: (String(req.method ?? 'GET').toUpperCase() as HttpMethod) || 'GET',
        url,
        domain,
        status: Number(res.status ?? 0),
        statusText: String(res.statusText ?? ''),
        durationMs: Math.round(Number(entry.time ?? 0)),
        sizeBytes: Number(resContent?.size ?? res.bodySize ?? 0),
        mimeType: String(resContent?.mimeType ?? ''),
        requestHeaders: toMap(req.headers),
        requestBody: String(postData?.text ?? ''),
        responseHeaders: toMap(res.headers),
        responseBody: String(resContent?.text ?? ''),
      };
    });

    const totalBytes = entries.reduce((s, e) => s + Math.max(0, e.sizeBytes), 0);
    const avgDurationMs =
      entries.length > 0
        ? Math.round(entries.reduce((s, e) => s + e.durationMs, 0) / entries.length)
        : 0;
    const errorCount = entries.filter((e) => e.status === 0 || e.status >= 400).length;
    const domains = Array.from(new Set(entries.map((e) => e.domain)));

    const result = {
      entries,
      summary: {
        totalRequests: entries.length,
        totalBytes,
        avgDurationMs,
        errorCount,
        domains,
      },
    };
    void toolHistoryService.record(
      'har-curl-analyzer',
      `HAR Analysis (${entries.length} entries, ${errorCount} errors)`,
      { type: 'har', length: content.length },
      result.summary
    );
    return result;
  }

  async analyzeCurlBatch(curlText: string) {
    const normalized = curlText.replace(/\\\r?\n/g, ' ');
    const chunks = normalized
      .split(/(?=^|\s)(?=curl\s)/gim)
      .map((c) => c.trim())
      .filter((c) => /^curl\b/i.test(c));

    if (chunks.length === 0) {
      throw new BadRequestError('No valid cURL commands found');
    }

    const requests: HttpRequestItem[] = chunks.map((cmd) => parseCurlCommand(cmd));
    const result = { requests };
    void toolHistoryService.record(
      'har-curl-analyzer',
      `cURL Batch (${requests.length} commands)`,
      { type: 'curl', count: chunks.length },
      { count: requests.length, urls: requests.map((r) => `${r.method} ${r.url}`) }
    );
    return result;
  }

  async exportAsCollection(
    folderPath: string,
    name: string,
    requests: HttpRequestItem[]
  ): Promise<Collection> {
    const col: Collection = {
      id: randomUUID(),
      name: name.trim() || 'Analyzed Collection',
      variables: [],
      folders: [],
      requests,
    };
    await projectService.saveCollection(folderPath, col);
    return col;
  }
}

export const harCurlService = new HarCurlService();
