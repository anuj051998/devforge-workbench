import assert from 'node:assert/strict';
import test, { after, afterEach, before, beforeEach } from 'node:test';
import rhea from 'rhea';
import {
  apiDelete,
  apiJson,
  flushPromises,
  getFreePort,
  h,
  installLiveFetch,
  mountServiceBus,
  occupyPort,
  type ServiceBusE2eContext,
  type ServiceBusMessageRecord,
  type ServiceBusStatus,
  startServiceBusE2e,
  stopServiceBusE2e,
  waitForText,
} from './serviceBusHelper.js';

let ctx: ServiceBusE2eContext;

before(async () => {
  ctx = await startServiceBusE2e('devforge-e2e-sb-dispatch-err-');
});

beforeEach(() => {
  h.resetDom();
  installLiveFetch(ctx.srv.baseUrl);
});

afterEach(async () => {
  h.teardownDom();
  await apiJson(`${ctx.srv.baseUrl}/api/service-bus/stop`, {
    method: 'POST',
    body: '{}',
  }).catch(() => {});
});

after(async () => {
  await stopServiceBusE2e(ctx);
});

test('Scenario 20: AMQP rhea receiver link dispatch on HTTP push & requeue with deliveryCount increment', async () => {
  const amqpPort = await getFreePort();
  const startRes = await apiJson<ServiceBusStatus>(`${ctx.srv.baseUrl}/api/service-bus/start`, {
    method: 'POST',
    body: JSON.stringify({ port: amqpPort }),
  });
  assert.equal(startRes.status, 200);
  assert.equal(startRes.data.running, true);

  const entityName = `dispatch-q-${Date.now()}`;
  const received: rhea.Message[] = [];

  const client = rhea.create_container();
  const conn = client.connect({ port: amqpPort, host: '127.0.0.1' });

  try {
    const receiver = conn.open_receiver(entityName);
    receiver.on('message', (context) => {
      received.push(context.message);
      context.delivery.accept();
    });

    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('receiver_open timed out')), 4000);
      receiver.once('receiver_open', () => {
        clearTimeout(timer);
        resolve();
      });
    });
    // Allow credit flow to settle on server sender link
    await new Promise((r) => setTimeout(r, 100));

    // Push via HTTP -> should dispatch to active receiver link & increment deliveryCount to 1
    const pushRes = await apiJson<{ message: ServiceBusMessageRecord }>(
      `${ctx.srv.baseUrl}/api/service-bus/entities/${entityName}/messages`,
      {
        method: 'POST',
        body: JSON.stringify({
          body: { task: 'send-email', id: 101 },
          subject: 'EmailDispatch',
          correlationId: 'corr-disp-1',
          sessionId: 'sess-disp-1',
          applicationProperties: { attempt: 'first' },
        }),
      }
    );
    assert.equal(pushRes.status, 200);
    const msgId = pushRes.data.message.id;

    // Wait for first AMQP delivery
    const waitStart = Date.now();
    while (received.length < 1 && Date.now() - waitStart < 3000) {
      await new Promise((r) => setTimeout(r, 30));
    }
    assert.equal(received.length, 1, 'Expected receiver to receive pushed message');
    assert.equal(received[0].subject, 'EmailDispatch');
    assert.equal(received[0].correlation_id, 'corr-disp-1');
    assert.equal(received[0].group_id, 'sess-disp-1');

    const afterPushMsgs = await apiJson<{ messages: ServiceBusMessageRecord[] }>(
      `${ctx.srv.baseUrl}/api/service-bus/entities/${entityName}/messages`
    );
    const firstRecord = afterPushMsgs.data.messages.find((m) => m.id === msgId);
    assert.equal(firstRecord?.deliveryCount, 1, 'Expected deliveryCount to be 1 after initial dispatch');

    // Dead-letter then requeue -> should re-dispatch & increment deliveryCount to 2
    const dlRes = await apiJson<{ ok: boolean; error?: string; message?: string }>(
      `${ctx.srv.baseUrl}/api/service-bus/entities/${entityName}/messages/${msgId}/deadletter`,
      { method: 'POST', body: JSON.stringify({ reason: 'TransientError' }) }
    );
    assert.equal(dlRes.status, 200, `Expected 200 from deadletter, got ${dlRes.status}: ${JSON.stringify(dlRes.data)}`);
    assert.equal(dlRes.data.ok, true);

    const reqRes = await apiJson<{ ok: boolean }>(
      `${ctx.srv.baseUrl}/api/service-bus/entities/${entityName}/messages/${msgId}/requeue`,
      { method: 'POST', body: '{}' }
    );
    assert.equal(reqRes.data.ok, true);

    const waitStart2 = Date.now();
    while (received.length < 2 && Date.now() - waitStart2 < 3000) {
      await new Promise((r) => setTimeout(r, 30));
    }
    assert.equal(received.length, 2, 'Expected receiver to receive requeued message');

    const afterRequeueMsgs = await apiJson<{ messages: ServiceBusMessageRecord[] }>(
      `${ctx.srv.baseUrl}/api/service-bus/entities/${entityName}/messages`
    );
    const secondRecord = afterRequeueMsgs.data.messages.find((m) => m.id === msgId);
    assert.equal(secondRecord?.deliveryCount, 2, 'Expected deliveryCount to increment to 2 on requeue');
  } finally {
    conn.close();
  }
});

test('Scenario 21: Error states (EADDRINUSE port conflict in API & UI, invalid JSON in Send Message modal, empty entity name, and non-existent entity/message ops)', async () => {
  // 1. EADDRINUSE port conflict in API & UI
  const occupiedPort = await getFreePort();
  const blocker = await occupyPort(occupiedPort);
  try {
    const conflictApi = await apiJson<{ error?: string; message?: string }>(
      `${ctx.srv.baseUrl}/api/service-bus/start`,
      { method: 'POST', body: JSON.stringify({ port: occupiedPort }) }
    );
    assert.ok(conflictApi.status >= 400, `Expected error status on EADDRINUSE, got ${conflictApi.status}`);

    await mountServiceBus();
    const portInput = h.getContainer().querySelector('#sb-port') as HTMLInputElement;
    await h.setFieldValue(portInput, String(occupiedPort));
    await h.clickButton('Start Emulator');
    await flushPromises(8);

    const textAfterConflict = h.getContainer().textContent ?? '';
    assert.ok(textAfterConflict.includes('STOPPED'), 'Emulator should remain STOPPED on port conflict');
    assert.ok(
      textAfterConflict.includes('EADDRINUSE') ||
        textAfterConflict.includes('Failed to start') ||
        textAfterConflict.includes('Internal Server Error'),
      `Expected EADDRINUSE or start failure toast, got: ${textAfterConflict.slice(-200)}`
    );
  } finally {
    await new Promise<void>((resolve) => blocker.close(() => resolve()));
  }

  // 2. Invalid JSON in Send Message modal Application Properties
  await h.clickButton('Send Message');
  await waitForText('Send Message to orders-queue');
  const modal = h.getContainer().querySelector('div.fixed.inset-0')!;
  const textareas = modal.querySelectorAll('textarea');
  await h.setFieldValue(textareas[1], '{ invalid json !!!');
  await h.clickButton('Push Message');
  const invalidJsonText = await waitForText('Application Properties must be valid JSON');
  assert.ok(invalidJsonText.includes('Application Properties must be valid JSON'));
  assert.ok(
    h.getContainer().textContent?.includes('Send Message to orders-queue'),
    'Send Message modal should remain open on invalid JSON'
  );
  await h.clickButton('Cancel');
  await flushPromises(4);

  // 3. Empty entity name: 400 in API & UI toast
  const emptyApi = await apiJson<{ error: string }>(`${ctx.srv.baseUrl}/api/service-bus/entities`, {
    method: 'POST',
    body: JSON.stringify({ name: '   ', kind: 'queue' }),
  });
  assert.equal(emptyApi.status, 400);
  assert.equal(emptyApi.data.error, 'Entity name is required');

  const newEntityInput = h
    .getContainer()
    .querySelector('input[placeholder="New queue/topic..."]') as HTMLInputElement;
  await h.setFieldValue(newEntityInput, '   ');
  const addBtn = newEntityInput.parentElement?.querySelector('button[type="button"]:not([role="combobox"])') as HTMLButtonElement;
  addBtn.click();
  const emptyToastText = await waitForText('Enter a queue or topic name first');
  assert.ok(emptyToastText.includes('Enter a queue or topic name first'));

  // 4. Non-existent entity / message operations
  const missingMsgs = await apiJson<{ messages: ServiceBusMessageRecord[] }>(
    `${ctx.srv.baseUrl}/api/service-bus/entities/nonexistent-entity/messages`
  );
  assert.equal(missingMsgs.status, 200);
  assert.deepEqual(missingMsgs.data.messages, []);

  const missingDelEnt = await apiDelete<{ deleted: boolean }>(
    `${ctx.srv.baseUrl}/api/service-bus/entities/nonexistent-entity`
  );
  assert.equal(missingDelEnt.status, 200);
  assert.equal(missingDelEnt.data.deleted, false);

  const missingPurge = await apiJson<{ purged: number }>(
    `${ctx.srv.baseUrl}/api/service-bus/entities/nonexistent-entity/purge`,
    { method: 'POST', body: '{}' }
  );
  assert.equal(missingPurge.status, 200);
  assert.equal(missingPurge.data.purged, 0);

  const missingDl = await apiJson<{ ok: boolean }>(
    `${ctx.srv.baseUrl}/api/service-bus/entities/orders-queue/messages/nonexistent-id/deadletter`,
    { method: 'POST', body: '{}' }
  );
  assert.equal(missingDl.status, 200);
  assert.equal(missingDl.data.ok, false);

  const missingRequeue = await apiJson<{ ok: boolean }>(
    `${ctx.srv.baseUrl}/api/service-bus/entities/orders-queue/messages/nonexistent-id/requeue`,
    { method: 'POST', body: '{}' }
  );
  assert.equal(missingRequeue.status, 200);
  assert.equal(missingRequeue.data.ok, false);

  const missingDelMsg = await apiDelete<{ ok: boolean }>(
    `${ctx.srv.baseUrl}/api/service-bus/entities/orders-queue/messages/nonexistent-id`
  );
  assert.equal(missingDelMsg.status, 200);
  assert.equal(missingDelMsg.data.ok, false);
});
