import crypto from 'node:crypto';
import { fetch as undiciFetch } from 'undici';
import { BadRequestError, NotFoundError } from '../errors/HttpError.js';
import {
  webhookBinRepository,
  webhookCaptureRepository,
} from '../repository/index.js';
import type { WebhookBinEntity, WebhookCaptureEntity } from '../Entities/index.js';

function sanitizeSlug(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || `bin-${crypto.randomBytes(3).toString('hex')}`;
}

function verifyHmacSignature(
  secret: string,
  body: string,
  headers: Record<string, string>
): boolean {
  const lowerHeaders: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) {
    lowerHeaders[k.toLowerCase()] = v;
  }
  const rawSig =
    lowerHeaders['x-hub-signature-256'] ||
    lowerHeaders['x-signature-256'] ||
    lowerHeaders['x-signature'] ||
    lowerHeaders['stripe-signature'] ||
    '';
  if (!rawSig) return false;

  let candidateHex = rawSig.trim();
  if (candidateHex.startsWith('sha256=')) {
    candidateHex = candidateHex.slice('sha256='.length);
  } else if (candidateHex.includes('v1=')) {
    const parts = candidateHex.split(',').map((p) => p.trim());
    const v1 = parts.find((p) => p.startsWith('v1='));
    const t = parts.find((p) => p.startsWith('t='));
    if (v1 && t) {
      const signedPayload = `${t.slice(2)}.${body}`;
      const expectedStripe = crypto
        .createHmac('sha256', secret)
        .update(signedPayload)
        .digest('hex');
      const a = Buffer.from(v1.slice(3), 'utf8');
      const b = Buffer.from(expectedStripe, 'utf8');
      return a.length === b.length && crypto.timingSafeEqual(a, b);
    }
    if (v1) candidateHex = v1.slice(3);
  }

  const expectedHex = crypto.createHmac('sha256', secret).update(body).digest('hex');
  const a = Buffer.from(candidateHex, 'utf8');
  const b = Buffer.from(expectedHex, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export class WebhookCatcherService {
  async listBins(): Promise<WebhookBinEntity[]> {
    const bins = await webhookBinRepository.listAll();
    if (bins.length === 0) {
      const def = await this.createBin({
        name: 'Default Webhook Bin',
        slug: 'default',
        description: 'Ready to receive Stripe, GitHub, Slack, or custom webhooks',
      });
      return [def];
    }
    return bins;
  }

  async createBin(input: {
    name?: string;
    slug?: string;
    description?: string;
    statusCode?: number;
    responseHeaders?: Record<string, string>;
    responseBody?: string;
    secret?: string;
  }): Promise<WebhookBinEntity> {
    const baseSlug = sanitizeSlug(input.slug || input.name || '');
    let slug = baseSlug;
    let attempt = 1;
    while (await webhookBinRepository.findBySlug(slug)) {
      slug = `${baseSlug}-${++attempt}`;
    }
    const statusCode =
      typeof input.statusCode === 'number' && input.statusCode >= 100 && input.statusCode <= 599
        ? input.statusCode
        : 200;
    return webhookBinRepository.create({
      name: input.name?.trim() || slug,
      slug,
      description: input.description?.trim() || undefined,
      statusCode,
      responseHeaders: input.responseHeaders ?? { 'Content-Type': 'application/json' },
      responseBody: input.responseBody ?? '{"ok":true,"received":true}',
      secret: input.secret?.trim() || undefined,
    });
  }

  async updateBin(
    id: string,
    patch: {
      name?: string;
      description?: string;
      statusCode?: number;
      responseHeaders?: Record<string, string>;
      responseBody?: string;
      secret?: string;
    }
  ): Promise<WebhookBinEntity> {
    const existing = await webhookBinRepository.findById(id);
    if (!existing) throw new NotFoundError('Webhook bin not found');
    const updated = await webhookBinRepository.update(id, {
      name: patch.name !== undefined ? patch.name.trim() || existing.name : existing.name,
      description: patch.description !== undefined ? patch.description.trim() : existing.description,
      statusCode:
        patch.statusCode !== undefined && patch.statusCode >= 100 && patch.statusCode <= 599
          ? patch.statusCode
          : existing.statusCode,
      responseHeaders: patch.responseHeaders ?? existing.responseHeaders,
      responseBody: patch.responseBody ?? existing.responseBody,
      secret: patch.secret !== undefined ? patch.secret.trim() || undefined : existing.secret,
    });
    if (!updated) throw new NotFoundError('Webhook bin not found');
    return updated;
  }

  async deleteBin(id: string): Promise<boolean> {
    await webhookCaptureRepository.clearByBin(id);
    return webhookBinRepository.delete(id);
  }

  async listCaptures(binId: string, limit = 200): Promise<WebhookCaptureEntity[]> {
    return webhookCaptureRepository.listByBin(binId, limit);
  }

  async deleteCapture(id: string): Promise<boolean> {
    return webhookCaptureRepository.delete(id);
  }

  async clearCaptures(binId: string): Promise<void> {
    await webhookCaptureRepository.clearByBin(binId);
  }

  async receiveWebhook(
    slug: string,
    reqInfo: {
      method: string;
      path: string;
      query: Record<string, string>;
      headers: Record<string, string>;
      body: string;
      ip: string;
    }
  ): Promise<{
    bin: WebhookBinEntity;
    capture: WebhookCaptureEntity;
    statusCode: number;
    headers: Record<string, string>;
    body: string;
  }> {
    const bin = await webhookBinRepository.findBySlug(slug);
    if (!bin) {
      throw new NotFoundError(`Webhook bin "${slug}" not found`);
    }
    const contentType =
      Object.entries(reqInfo.headers).find(([k]) => k.toLowerCase() === 'content-type')?.[1] ??
      'text/plain';
    const hmacValid = bin.secret
      ? verifyHmacSignature(bin.secret, reqInfo.body, reqInfo.headers)
      : undefined;

    const capture = await webhookCaptureRepository.create({
      binId: bin.id,
      method: reqInfo.method.toUpperCase(),
      path: reqInfo.path,
      query: reqInfo.query,
      headers: reqInfo.headers,
      body: reqInfo.body,
      contentType,
      sizeBytes: Buffer.byteLength(reqInfo.body, 'utf8'),
      ip: reqInfo.ip,
      hmacValid,
      receivedAt: new Date().toISOString(),
    });

    return {
      bin,
      capture,
      statusCode: bin.statusCode,
      headers: bin.responseHeaders,
      body: bin.responseBody,
    };
  }

  async replayCapture(
    captureId: string,
    targetUrl: string
  ): Promise<{ status: number; statusText: string; durationMs: number; body: string }> {
    const capture = await webhookCaptureRepository.findById(captureId);
    if (!capture) throw new NotFoundError('Captured webhook not found');
    let parsed: URL;
    try {
      parsed = new URL(targetUrl.trim());
    } catch {
      throw new BadRequestError('Valid targetUrl is required');
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new BadRequestError('Only http:// and https:// replay targets are supported');
    }

    const forwardHeaders: Record<string, string> = {};
    for (const [k, v] of Object.entries(capture.headers)) {
      const lower = k.toLowerCase();
      if (lower === 'host' || lower === 'content-length' || lower === 'connection') continue;
      forwardHeaders[k] = v;
    }

    const start = performance.now();
    const res = await undiciFetch(parsed.toString(), {
      method: capture.method,
      headers: forwardHeaders,
      body:
        capture.method !== 'GET' && capture.method !== 'HEAD' && capture.body
          ? capture.body
          : undefined,
    });
    const text = await res.text();
    return {
      status: res.status,
      statusText: res.statusText,
      durationMs: Math.round(performance.now() - start),
      body: text,
    };
  }
}

export const webhookCatcherService = new WebhookCatcherService();
