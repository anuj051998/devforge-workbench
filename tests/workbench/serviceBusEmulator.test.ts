import assert from 'node:assert/strict';
import test from 'node:test';
import rhea from 'rhea';
import { serviceBusEmulator } from '../../src/server/serviceBusEmulator.js';

test('Service Bus Emulator records AMQP data_section and batch envelope (0x80013700) bodies and metadata', async () => {
  const status = await serviceBusEmulator.start(0);
  const entityName = `test-sb-queue-${Date.now()}`;
  serviceBusEmulator.createEntity(entityName, 'queue');

  const client = rhea.create_container();
  try {
    const conn = client.connect({ port: status.port, host: '127.0.0.1' });
    const sender = conn.open_sender(entityName);

    await new Promise<void>((resolve) => {
      sender.once('sendable', () => resolve());
    });

    // 1. Standard AMQP message with Data section + metadata
    sender.send({
      message_id: 'single-msg-1',
      correlation_id: 'corr-single',
      group_id: 'sess-single',
      subject: 'OrderCreated',
      content_type: 'application/json',
      application_properties: { env: 'local', priority: 1 },
      body: rhea.message.data_section(Buffer.from('{"orderId":"ORD-1"}')),
    });

    // 2. Azure Service Bus batch envelope (message-format 0x80013700)
    const inner1 = rhea.message.encode({
      message_id: 'batch-msg-1',
      correlation_id: 'corr-batch-1',
      group_id: 'sess-batch-1',
      subject: 'BatchItemOne',
      content_type: 'application/json',
      application_properties: { batchIndex: 0 },
      body: rhea.message.data_section(Buffer.from('{"item":1}')),
    });
    const inner2 = rhea.message.encode({
      message_id: 'batch-msg-2',
      subject: 'BatchItemTwo',
      content_type: 'text/plain',
      application_properties: { batchIndex: 1 },
      body: 'hello-batch-2',
    });

    const batchPayload = rhea.message.encode({
      body: rhea.message.data_sections([inner1, inner2]),
    });
    sender.send(batchPayload as unknown as rhea.Message, undefined, 0x80013700);

    // Wait briefly for AMQP frames to be processed
    await new Promise((r) => setTimeout(r, 250));
    conn.close();

    const msgs = serviceBusEmulator.getMessages(entityName);
    assert.equal(msgs.length, 3, 'Should record 1 single message + 2 unwrapped batch messages');

    const single = msgs.find((m) => m.messageId === 'single-msg-1');
    assert.ok(single, 'Single message should be recorded');
    assert.equal(single.body, '{"orderId":"ORD-1"}');
    assert.equal(single.subject, 'OrderCreated');
    assert.equal(single.correlationId, 'corr-single');
    assert.equal(single.sessionId, 'sess-single');
    assert.equal(single.contentType, 'application/json');
    assert.deepEqual(single.applicationProperties, { env: 'local', priority: 1 });

    const b1 = msgs.find((m) => m.messageId === 'batch-msg-1');
    assert.ok(b1, 'First batch message should be unwrapped and recorded');
    assert.equal(b1.body, '{"item":1}');
    assert.equal(b1.subject, 'BatchItemOne');
    assert.equal(b1.correlationId, 'corr-batch-1');
    assert.equal(b1.sessionId, 'sess-batch-1');
    assert.deepEqual(b1.applicationProperties, { batchIndex: 0 });

    const b2 = msgs.find((m) => m.messageId === 'batch-msg-2');
    assert.ok(b2, 'Second batch message should be unwrapped and recorded');
    assert.equal(b2.body, 'hello-batch-2');
    assert.equal(b2.subject, 'BatchItemTwo');
    assert.equal(b2.contentType, 'text/plain');
    assert.deepEqual(b2.applicationProperties, { batchIndex: 1 });
  } finally {
    serviceBusEmulator.deleteEntity(entityName);
    await serviceBusEmulator.stop();
  }
});
