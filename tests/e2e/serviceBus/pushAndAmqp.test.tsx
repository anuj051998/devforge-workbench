import assert from 'node:assert/strict';
import test, { after, afterEach, before, beforeEach } from 'node:test';
import rhea from 'rhea';
import {
  apiJson,
  flushPromises,
  getFreePort,
  h,
  installLiveFetch,
  mountServiceBus,
  type ServiceBusE2eContext,
  type ServiceBusMessageRecord,
  type ServiceBusStatus,
  startServiceBusE2e,
  stopServiceBusE2e,
  waitForText,
} from './serviceBusHelper.js';

let ctx: ServiceBusE2eContext;

before(async () => {
  ctx = await startServiceBusE2e('devforge-e2e-sb-push-amqp-');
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

test('Scenarios 9-10: UI Send Message modal (source=ui) and HTTP POST messages with JSON, string, empty body & auto-create entity', async () => {
  // Scenario 9: UI Send Message modal
  await mountServiceBus();
  await h.clickButton('Send Message');
  const modalText = await waitForText('Send Message to orders-queue');
  assert.ok(modalText.includes('Send Message to orders-queue'));

  const modal = h.getContainer().querySelector('div.fixed.inset-0');
  assert.ok(modal, 'Expected Send Message modal');
  const inputs = Array.from(modal.querySelectorAll('input'));
  const textareas = Array.from(modal.querySelectorAll('textarea'));
  assert.equal(inputs.length, 2, 'Expected Subject and CorrelationId inputs');
  assert.equal(textareas.length, 2, 'Expected Body and Application Properties textareas');

  await h.setFieldValue(inputs[0], 'InvoicePaid');
  await h.setFieldValue(inputs[1], 'corr-ui-99');
  await h.setFieldValue(textareas[0], '{"invoiceId":"INV-77","paid":true}');
  await h.setFieldValue(textareas[1], '{"region":"us-east","priority":2}');

  await h.clickButton('Push Message');
  const afterPush = await waitForText('Pushed message to "orders-queue"');
  assert.ok(afterPush.includes('InvoicePaid'));
  assert.ok(afterPush.includes('corr-ui-99'));

  const uiMsgsRes = await apiJson<{ messages: ServiceBusMessageRecord[] }>(
    `${ctx.srv.baseUrl}/api/service-bus/entities/orders-queue/messages`
  );
  assert.equal(uiMsgsRes.status, 200);
  const uiMsg = uiMsgsRes.data.messages.find((m) => m.subject === 'InvoicePaid');
  assert.ok(uiMsg, 'Expected UI message persisted on server');
  assert.equal(uiMsg.source, 'ui');
  assert.equal(uiMsg.correlationId, 'corr-ui-99');
  assert.deepEqual(uiMsg.applicationProperties, { region: 'us-east', priority: 2 });

  // Scenario 10: HTTP POST with JSON object, string, empty body & auto-create entity
  const autoEntity = `auto-http-q-${Date.now()}`;
  const jsonPost = await apiJson<{ message: ServiceBusMessageRecord; status: ServiceBusStatus }>(
    `${ctx.srv.baseUrl}/api/service-bus/entities/${autoEntity}/messages`,
    {
      method: 'POST',
      body: JSON.stringify({
        body: { event: 'UserSignedUp', userId: 42 },
        subject: 'JsonHttp',
        correlationId: 'corr-http-1',
        sessionId: 'sess-http-1',
        applicationProperties: { tier: 'pro' },
      }),
    }
  );
  assert.equal(jsonPost.status, 200);
  assert.equal(jsonPost.data.message.source, 'http');
  assert.equal(jsonPost.data.message.entity, autoEntity);
  assert.equal(jsonPost.data.message.body, '{"event":"UserSignedUp","userId":42}');
  assert.ok(jsonPost.data.status.entities.some((e) => e.name === autoEntity));

  const strPost = await apiJson<{ message: ServiceBusMessageRecord }>(
    `${ctx.srv.baseUrl}/api/service-bus/entities/${autoEntity}/messages`,
    {
      method: 'POST',
      body: JSON.stringify({
        body: 'plain-text-payload',
        contentType: 'text/plain',
        subject: 'StringHttp',
      }),
    }
  );
  assert.equal(strPost.status, 200);
  assert.equal(strPost.data.message.body, 'plain-text-payload');
  assert.equal(strPost.data.message.contentType, 'text/plain');

  const emptyPost = await apiJson<{ message: ServiceBusMessageRecord }>(
    `${ctx.srv.baseUrl}/api/service-bus/entities/${autoEntity}/messages`,
    {
      method: 'POST',
      body: JSON.stringify({
        body: '',
        subject: 'EmptyHttp',
      }),
    }
  );
  assert.equal(emptyPost.status, 200);
  assert.equal(emptyPost.data.message.body, '');
});

test('Scenarios 11-13: Real AMQP 1.0 rhea $cbs handshake, data_section, 0x80013700 batch envelope, and empty body', async () => {
  const amqpPort = await getFreePort();
  const startRes = await apiJson<ServiceBusStatus>(`${ctx.srv.baseUrl}/api/service-bus/start`, {
    method: 'POST',
    body: JSON.stringify({ port: amqpPort }),
  });
  assert.equal(startRes.status, 200);
  assert.equal(startRes.data.running, true);

  const entityName = `amqp-e2e-q-${Date.now()}`;
  const client = rhea.create_container();
  const conn = client.connect({ port: amqpPort, host: '127.0.0.1' });

  try {
    // Scenario 11a: $cbs Claims-Based Security handshake
    const cbsReplyPromise = new Promise<rhea.Message>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('$cbs reply timed out')), 4000);
      const cbsReceiver = conn.open_receiver({ source: { address: '$cbs' } });
      cbsReceiver.on('message', (context) => {
        clearTimeout(timer);
        resolve(context.message);
      });
    });

    const cbsSender = conn.open_sender('$cbs');
    await new Promise<void>((resolve) => {
      cbsSender.once('sendable', () => resolve());
    });
    cbsSender.send({
      message_id: 'cbs-token-req-1',
      reply_to: '$cbs',
      application_properties: {
        operation: 'put-token',
        type: 'servicebus.windows.net:sastoken',
        name: `sb://127.0.0.1/${entityName}`,
      },
      body: 'SharedAccessSignature sr=localhost',
    });

    const cbsReply = await cbsReplyPromise;
    assert.equal(cbsReply.correlation_id, 'cbs-token-req-1');
    assert.equal(cbsReply.application_properties?.['status-code'], 200);
    assert.equal(cbsReply.application_properties?.['status-description'], 'Accepted');

    // Scenario 11b: AMQP data_section single message
    const sender = conn.open_sender(entityName);
    await new Promise<void>((resolve) => {
      sender.once('sendable', () => resolve());
    });

    sender.send({
      message_id: 'amqp-single-1',
      correlation_id: 'amqp-corr-1',
      group_id: 'amqp-sess-1',
      subject: 'AmqpOrder',
      content_type: 'application/json',
      application_properties: { origin: 'rhea', attempt: 1 },
      body: rhea.message.data_section(Buffer.from('{"orderId":"AMQP-1"}')),
    });

    // Scenario 12: 0x80013700 batch envelope unpacking
    const inner1 = rhea.message.encode({
      message_id: 'amqp-batch-1',
      correlation_id: 'batch-corr-1',
      group_id: 'batch-sess-1',
      subject: 'BatchFirst',
      content_type: 'application/json',
      application_properties: { idx: 0 },
      body: rhea.message.data_section(Buffer.from('{"batch":1}')),
    });
    const inner2 = rhea.message.encode({
      message_id: 'amqp-batch-2',
      subject: 'BatchSecond',
      content_type: 'text/plain',
      application_properties: { idx: 1 },
      body: 'batch-text-2',
    });
    const batchPayload = rhea.message.encode({
      body: rhea.message.data_sections([inner1, inner2]),
    });
    sender.send(batchPayload as unknown as rhea.Message, undefined, 0x80013700);

    // Scenario 13: AMQP empty body handling
    sender.send({
      message_id: 'amqp-empty-1',
      subject: 'AmqpEmptyBody',
      content_type: 'application/octet-stream',
      body: rhea.message.data_section(Buffer.alloc(0)),
    });

    await new Promise((r) => setTimeout(r, 300));
  } finally {
    conn.close();
  }

  const msgsRes = await apiJson<{ messages: ServiceBusMessageRecord[] }>(
    `${ctx.srv.baseUrl}/api/service-bus/entities/${entityName}/messages`
  );
  assert.equal(msgsRes.status, 200);
  const msgs = msgsRes.data.messages;
  assert.equal(msgs.length, 4, 'Expected 1 single + 2 batch + 1 empty AMQP messages');

  const single = msgs.find((m) => m.messageId === 'amqp-single-1');
  assert.ok(single);
  assert.equal(single.source, 'amqp');
  assert.equal(single.body, '{"orderId":"AMQP-1"}');
  assert.equal(single.correlationId, 'amqp-corr-1');
  assert.equal(single.sessionId, 'amqp-sess-1');
  assert.deepEqual(single.applicationProperties, { origin: 'rhea', attempt: 1 });

  const b1 = msgs.find((m) => m.messageId === 'amqp-batch-1');
  assert.ok(b1);
  assert.equal(b1.source, 'amqp');
  assert.equal(b1.body, '{"batch":1}');
  assert.equal(b1.subject, 'BatchFirst');

  const b2 = msgs.find((m) => m.messageId === 'amqp-batch-2');
  assert.ok(b2);
  assert.equal(b2.source, 'amqp');
  assert.equal(b2.body, 'batch-text-2');
  assert.equal(b2.subject, 'BatchSecond');

  const empty = msgs.find((m) => m.messageId === 'amqp-empty-1');
  assert.ok(empty);
  assert.equal(empty.source, 'amqp');
  assert.equal(empty.body, '');

  // Verify UI renders the empty body message with "(empty body)"
  await mountServiceBus();
  const entityBtn = Array.from(h.getContainer().querySelectorAll('div.group')).find((el) =>
    el.textContent?.includes(entityName)
  ) as HTMLElement;
  assert.ok(entityBtn, `Expected ${entityName} in sidebar`);
  entityBtn.click();
  await flushPromises(6);

  const emptyMsgRow = Array.from(h.getContainer().querySelectorAll('div.cursor-pointer')).find((el) =>
    el.textContent?.includes('AmqpEmptyBody')
  ) as HTMLElement;
  assert.ok(emptyMsgRow, 'Expected AmqpEmptyBody row in message list');
  emptyMsgRow.click();
  await flushPromises(4);

  assert.ok(
    h.getContainer().textContent?.includes('(empty body)'),
    'Expected "(empty body)" placeholder in Payload Body inspector'
  );
});
