import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import Fastify from 'fastify';
import { registerControllers } from '../../src/server/controllers/index.js';
import { registerLocalOriginGuard } from '../../src/server/localGuard.js';
import { closeAllRepositories } from '../../src/server/repository/index.js';
import { webhookCatcherService } from '../../src/server/services/WebhookCatcherService.js';

test('WebhookCatcherService captures webhooks, verifies HMAC-SHA256, and cleans up', async () => {
  const app = Fastify();
  registerLocalOriginGuard(app);
  registerControllers(app);

  const secret = 'whsec_test_secret_123';
  const bin = await webhookCatcherService.createBin({
    name: 'Test Stripe Bin',
    slug: `test-bin-${Date.now()}`,
    statusCode: 202,
    responseBody: '{"accepted":true}',
    secret,
  });

  try {
    const payload = JSON.stringify({ event: 'payment.succeeded', amount: 1200 });
    const sig = 'sha256=' + crypto.createHmac('sha256', secret).update(payload).digest('hex');

    const resOk = await app.inject({
      method: 'POST',
      url: `/hooks/${bin.slug}?env=test`,
      headers: {
        host: '127.0.0.1:4310',
        'content-type': 'application/json',
        'x-hub-signature-256': sig,
      },
      payload,
    });
    assert.equal(resOk.statusCode, 202);
    assert.equal(resOk.body, '{"accepted":true}');

    const resBad = await app.inject({
      method: 'POST',
      url: `/hooks/${bin.slug}`,
      headers: {
        host: '127.0.0.1:4310',
        'content-type': 'application/json',
        'x-hub-signature-256': 'sha256=deadbeef',
      },
      payload,
    });
    assert.equal(resBad.statusCode, 202);

    const captures = await webhookCatcherService.listCaptures(bin.id);
    assert.equal(captures.length, 2);
    assert.equal(captures[0].hmacValid, false);
    assert.equal(captures[1].hmacValid, true);
    assert.equal(captures[1].query.env, 'test');

    await webhookCatcherService.clearCaptures(bin.id);
    const afterClear = await webhookCatcherService.listCaptures(bin.id);
    assert.equal(afterClear.length, 0);
  } finally {
    await webhookCatcherService.deleteBin(bin.id);
    await app.close();
    closeAllRepositories();
  }
});
