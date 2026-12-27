import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import * as grpc from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';
import type { GrpcServiceInfo, KeyValuePair } from '../shared/types.js';

async function loadPackageDef(protoContent?: string, protoPath?: string) {
  let targetFile = protoPath?.trim() ?? '';
  let tempFile = '';

  if (protoContent?.trim()) {
    tempFile = path.join(os.tmpdir(), `DevForgeWorkbench-${Date.now()}.proto`);
    await fs.writeFile(tempFile, protoContent, 'utf8');
    targetFile = tempFile;
  }

  if (!targetFile) {
    throw new Error('Provide a .proto file path or paste .proto content');
  }

  try {
    const pkgDef = await protoLoader.load(targetFile, {
      keepCase: true,
      longs: String,
      enums: String,
      defaults: true,
      oneofs: true,
    });
    return { pkgDef, rootObj: grpc.loadPackageDefinition(pkgDef) };
  } finally {
    if (tempFile) {
      await fs.rm(tempFile, { force: true }).catch(() => { });
    }
  }
}

function collectServices(
  obj: grpc.GrpcObject | Record<string, unknown>,
  prefix = ''
): GrpcServiceInfo[] {
  const out: GrpcServiceInfo[] = [];
  for (const [key, val] of Object.entries(obj)) {
    if (!val) continue;
    const fullName = prefix ? `${prefix}.${key}` : key;
    if (typeof val === 'function' && 'service' in val) {
      const svcDef = (val as grpc.ServiceClientConstructor).service;
      const methods = Object.values(svcDef).map((m) => {
        const meta = m as unknown as {
          requestType?: { type?: { name?: string } };
          responseType?: { type?: { name?: string } };
        };
        return {
          name: m.originalName ?? m.path.split('/').pop() ?? '',
          requestType: meta.requestType?.type?.name ?? 'Request',
          responseType: meta.responseType?.type?.name ?? 'Response',
          requestStream: Boolean(m.requestStream),
          responseStream: Boolean(m.responseStream),
        };
      });
      out.push({ fullName, methods });
    } else if (typeof val === 'object') {
      out.push(...collectServices(val as Record<string, unknown>, fullName));
    }
  }
  return out;
}

export async function inspectProto(options: {
  protoContent?: string;
  protoPath?: string;
}): Promise<GrpcServiceInfo[]> {
  const { rootObj } = await loadPackageDef(options.protoContent, options.protoPath);
  return collectServices(rootObj);
}

export async function invokeGrpcUnary(options: {
  target: string;
  serviceFullName: string;
  methodName: string;
  payloadJson: string;
  metadata?: KeyValuePair[];
  useTls?: boolean;
  protoContent?: string;
  protoPath?: string;
}): Promise<{ durationMs: number; response: unknown }> {
  const { rootObj } = await loadPackageDef(options.protoContent, options.protoPath);

  const parts = options.serviceFullName.split('.');
  let cur: unknown = rootObj;
  for (const p of parts) {
    if (cur && typeof cur === 'object') {
      cur = (cur as Record<string, unknown>)[p];
    } else {
      cur = undefined;
    }
  }

  const ServiceCtor = cur as grpc.ServiceClientConstructor | undefined;
  if (!ServiceCtor || typeof ServiceCtor !== 'function') {
    throw new Error(`gRPC service "${options.serviceFullName}" not found`);
  }

  const creds = options.useTls
    ? grpc.credentials.createSsl()
    : grpc.credentials.createInsecure();
  const client = new ServiceCtor(options.target.trim(), creds);

  const meta = new grpc.Metadata();
  for (const h of options.metadata ?? []) {
    if (h.enabled && h.key.trim()) {
      meta.add(h.key.trim(), h.value);
    }
  }

  const payload = JSON.parse(options.payloadJson || '{}') as Record<string, unknown>;
  const start = performance.now();

  try {
    const response = await new Promise((resolve, reject) => {
      const fn = client[options.methodName] as unknown as (
        req: Record<string, unknown>,
        metadata: grpc.Metadata,
        cb: (err: grpc.ServiceError | null, res: unknown) => void
      ) => void;
      if (typeof fn !== 'function') {
        reject(new Error(`Method "${options.methodName}" not found on service`));
        return;
      }
      fn.call(client, payload, meta, (err, res) => {
        if (err) reject(err);
        else resolve(res);
      });
    });
    return { durationMs: Math.round(performance.now() - start), response };
  } finally {
    client.close();
  }
}
