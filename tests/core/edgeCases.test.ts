import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { executeHttpRequest } from '../../src/server/httpRunner.js';
import { parseOpenApiSpec } from '../../src/server/importers.js';
import { ensureProjectFolder } from '../../src/server/storage.js';
import { interpolateString } from '../../src/server/variables.js';

function derLen(len: number): Buffer {
  if (len < 0x80) return Buffer.from([len]);
  const bytes: number[] = [];
  let n = len;
  while (n > 0) {
    bytes.unshift(n & 0xff);
    n >>= 8;
  }
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}

function derTag(tag: number, content: Buffer): Buffer {
  return Buffer.concat([Buffer.from([tag]), derLen(content.length), content]);
}

function derSeq(...items: Buffer[]): Buffer {
  return derTag(0x30, Buffer.concat(items));
}

function derSet(...items: Buffer[]): Buffer {
  return derTag(0x31, Buffer.concat(items));
}

function derInt(val: number | Buffer): Buffer {
  let buf = typeof val === 'number' ? Buffer.from([val]) : val;
  if (buf[0]! & 0x80) buf = Buffer.concat([Buffer.from([0x00]), buf]);
  return derTag(0x02, buf);
}

function derBitString(buf: Buffer): Buffer {
  return derTag(0x03, Buffer.concat([Buffer.from([0x00]), buf]));
}

function derOid(oid: number[]): Buffer {
  const bytes = [oid[0]! * 40 + oid[1]!];
  for (let i = 2; i < oid.length; i++) {
    let v = oid[i]!;
    const part = [v & 0x7f];
    while (v >= 0x80) {
      v >>= 7;
      part.unshift((v & 0x7f) | 0x80);
    }
    bytes.push(...part);
  }
  return derTag(0x06, Buffer.from(bytes));
}

function createSelfSignedCert(cn = 'localhost'): { key: string; cert: string } {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'der' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });

  const sha256WithRsa = derSeq(derOid([1, 2, 840, 113549, 1, 1, 11]), derTag(0x05, Buffer.alloc(0)));
  const name = derSeq(
    derSet(derSeq(derOid([2, 5, 4, 3]), derTag(0x0c, Buffer.from(cn, 'utf8'))))
  );
  const validity = derSeq(
    derTag(0x17, Buffer.from('240101000000Z', 'ascii')),
    derTag(0x17, Buffer.from('350101000000Z', 'ascii'))
  );
  const tbs = derSeq(
    derTag(0xa0, derInt(2)),
    derInt(crypto.randomBytes(8)),
    sha256WithRsa,
    name,
    validity,
    name,
    publicKey
  );
  const sig = crypto.sign('RSA-SHA256', tbs, privateKey);
  const certDer = derSeq(tbs, sha256WithRsa, derBitString(sig));
  const b64 = certDer.toString('base64').match(/.{1,64}/g)!.join('\n');
  return {
    key: privateKey,
    cert: `-----BEGIN CERTIFICATE-----\n${b64}\n-----END CERTIFICATE-----\n`,
  };
}

test('executeHttpRequest handles self-signed HTTPS with verifySsl false vs true', async () => {
  const { key, cert } = createSelfSignedCert('mismatch.local');
  const srv = https.createServer({ key, cert }, (_req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ tls: 'ok' }));
  });
  await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', () => resolve()));
  try {
    const { port } = srv.address() as { port: number };
    const baseReq = {
      id: 'tls-1',
      name: 'TLS Test',
      method: 'GET' as const,
      url: `https://127.0.0.1:${port}/`,
      headers: [],
      params: [],
      auth: { type: 'none' as const },
      body: { mode: 'none' as const },
    };

    const strictRes = await executeHttpRequest(baseReq, {}, {
      timeoutMs: 5000,
      verifySsl: true,
      followRedirects: true,
    });
    assert.equal(strictRes.ok, false);
    assert.equal(strictRes.status, 0);

    const insecureRes = await executeHttpRequest(baseReq, {}, {
      timeoutMs: 5000,
      verifySsl: false,
      followRedirects: true,
    });
    assert.equal(insecureRes.ok, true);
    assert.equal(insecureRes.status, 200);
    assert.ok(insecureRes.body.includes('"tls":"ok"'));
  } finally {
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }
});

test('executeHttpRequest handles timeout, followRedirects=false, and binary responses', async () => {
  const srv = http.createServer((req, res) => {
    if (req.url === '/slow') {
      setTimeout(() => {
        if (!res.writableEnded) res.writeHead(200).end('late');
      }, 400);
      return;
    }
    if (req.url === '/redirect') {
      res.writeHead(302, { Location: '/final' }).end();
      return;
    }
    if (req.url === '/final') {
      res.writeHead(200, { 'Content-Type': 'text/plain' }).end('arrived');
      return;
    }
    if (req.url === '/image') {
      res.writeHead(200, { 'Content-Type': 'image/png' }).end(Buffer.from([137, 80, 78, 71]));
      return;
    }
    res.writeHead(404).end();
  });
  await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', () => resolve()));
  try {
    const { port } = srv.address() as { port: number };

    const timeoutRes = await executeHttpRequest(
      {
        id: 't1',
        name: 'Timeout',
        method: 'GET',
        url: `http://127.0.0.1:${port}/slow`,
        headers: [],
        params: [],
        auth: { type: 'none' },
        body: { mode: 'none' },
      },
      {},
      { timeoutMs: 80, verifySsl: true, followRedirects: true }
    );
    assert.equal(timeoutRes.ok, false);
    assert.equal(timeoutRes.status, 0);

    const noRedirectRes = await executeHttpRequest(
      {
        id: 'r1',
        name: 'NoRedirect',
        method: 'GET',
        url: `http://127.0.0.1:${port}/redirect`,
        headers: [],
        params: [],
        auth: { type: 'none' },
        body: { mode: 'none' },
      },
      {},
      { timeoutMs: 5000, verifySsl: true, followRedirects: false }
    );
    assert.equal(noRedirectRes.status, 302);

    const followRes = await executeHttpRequest(
      {
        id: 'r2',
        name: 'FollowRedirect',
        method: 'GET',
        url: `http://127.0.0.1:${port}/redirect`,
        headers: [],
        params: [],
        auth: { type: 'none' },
        body: { mode: 'none' },
      },
      {},
      { timeoutMs: 5000, verifySsl: true, followRedirects: true }
    );
    assert.equal(followRes.status, 200);
    assert.equal(followRes.body, 'arrived');

    const imgRes = await executeHttpRequest(
      {
        id: 'img1',
        name: 'Binary',
        method: 'GET',
        url: `http://127.0.0.1:${port}/image`,
        headers: [],
        params: [],
        auth: { type: 'none' },
        body: { mode: 'none' },
      },
      {},
      { timeoutMs: 5000, verifySsl: true, followRedirects: true }
    );
    assert.equal(imgRes.status, 200);
    assert.ok(imgRes.body.startsWith('data:image/png;base64,'));
  } finally {
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }
});

test('interpolateString handles circular/nested refs, unresolved vars, and dynamic helpers', () => {
  const circular = interpolateString('{{a}}', { a: '{{b}}', b: '{{a}}' });
  assert.ok(typeof circular === 'string');

  assert.equal(interpolateString('https://{{host}}/{{missing}}', { host: 'api.local' }), 'https://api.local/{{missing}}');

  const guid = interpolateString('{{$guid}}', {});
  assert.match(guid, /^[0-9a-f-]{36}$/i);

  const ts = interpolateString('{{$timestamp}}', {});
  assert.match(ts, /^\d+$/);

  const rand = interpolateString('{{$randomInt}}', {});
  assert.match(rand, /^\d+$/);
});

test('parseOpenApiSpec handles Swagger 2.0 formData, circular $ref, and relative server URL', () => {
  const swagger2 = JSON.stringify({
    swagger: '2.0',
    info: { title: 'Petstore Edge', version: '1.0.0' },
    basePath: '/v2',
    paths: {
      '/pet/{petId}/uploadImage': {
        post: {
          summary: 'uploads an image',
          consumes: ['multipart/form-data'],
          parameters: [
            { name: 'petId', in: 'path', required: true, type: 'integer' },
            { name: 'additionalMetadata', in: 'formData', type: 'string' },
            { name: 'file', in: 'formData', type: 'file' },
          ],
          responses: { '200': { description: 'ok' } },
        },
      },
    },
  });

  const col = parseOpenApiSpec(swagger2, 'https://petstore.swagger.io/v2/swagger.json');
  const uploadReq = col.requests[0] ?? col.folders.flatMap((f) => f.requests)[0];
  assert.ok(uploadReq, 'uploadImage request should be imported');
  const baseUrlVar = col.variables.find((v) => v.key === 'baseUrl')?.value ?? '';
  assert.ok(baseUrlVar.startsWith('https://petstore.swagger.io'), `Expected source origin in baseUrl, got ${baseUrlVar}`);
  assert.equal(uploadReq.body.mode, 'formdata');

  const circularOas3 = JSON.stringify({
    openapi: '3.0.1',
    info: { title: 'Circular OAS', version: '1.0.0' },
    servers: [{ url: '/api/v1' }],
    paths: {
      '/nodes': {
        post: {
          requestBody: {
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Node' },
              },
            },
          },
          responses: { '200': { description: 'ok' } },
        },
      },
    },
    components: {
      schemas: {
        Node: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            next: { $ref: '#/components/schemas/Node' },
          },
        },
      },
    },
  });

  const col3 = parseOpenApiSpec(circularOas3, 'https://api.example.com/docs/openapi.json');
  const nodeReq = col3.requests[0] ?? col3.folders.flatMap((f) => f.requests)[0];
  assert.ok(nodeReq);
  const baseUrl3 = col3.variables.find((v) => v.key === 'baseUrl')?.value ?? '';
  assert.ok(baseUrl3.startsWith('https://api.example.com/api/v1'), `Got ${baseUrl3}`);
  assert.equal(nodeReq.body.mode, 'json');
});

test('storage recovers gracefully when project.json is corrupted', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'devforge-corrupt-'));
  try {
    const dfDir = path.join(tmpDir, '.devforge');
    await fs.mkdir(dfDir, { recursive: true });
    await fs.writeFile(path.join(dfDir, 'project.json'), '{not-valid-json', 'utf8');
    const project = await ensureProjectFolder(tmpDir);
    assert.equal(project.folderPath, tmpDir);
    assert.ok(Array.isArray(project.collections));
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
