import assert from 'node:assert/strict';
import test, { after, afterEach, before, beforeEach } from 'node:test';
import { act } from 'react';
import {
  apiJson,
  flushPromises,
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
  ctx = await startServiceBusE2e('devforge-e2e-sb-inspector-');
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

test('Scenarios 14-19: All/Active/Dead-Letter tabs, search filter, DLQ/Requeue, Delete/Purge, Payload Body & full metadata inspector', async () => {
  const queueName = `inspect-q-${Date.now()}`;
  await apiJson(`${ctx.srv.baseUrl}/api/service-bus/entities`, {
    method: 'POST',
    body: JSON.stringify({ name: queueName, kind: 'queue' }),
  });

  // Push 3 messages: pretty JSON, plain/empty, and one to dead-letter
  const res1 = await apiJson<{ message: ServiceBusMessageRecord }>(
    `${ctx.srv.baseUrl}/api/service-bus/entities/${queueName}/messages`,
    {
      method: 'POST',
      body: JSON.stringify({
        body: { orderId: 'ORD-500', total: 42.5 },
        contentType: 'application/json',
        messageId: 'msg-inspect-1',
        correlationId: 'corr-alpha-1',
        sessionId: 'sess-alpha-1',
        subject: 'AlphaOrder',
        applicationProperties: { env: 'staging', retryable: true },
        source: 'http',
      }),
    }
  );
  const res2 = await apiJson<{ message: ServiceBusMessageRecord }>(
    `${ctx.srv.baseUrl}/api/service-bus/entities/${queueName}/messages`,
    {
      method: 'POST',
      body: JSON.stringify({
        body: '',
        contentType: 'text/plain',
        messageId: 'msg-inspect-2',
        correlationId: 'corr-beta-2',
        subject: 'BetaEmpty',
        applicationProperties: {},
        source: 'ui',
      }),
    }
  );
  const res3 = await apiJson<{ message: ServiceBusMessageRecord }>(
    `${ctx.srv.baseUrl}/api/service-bus/entities/${queueName}/messages`,
    {
      method: 'POST',
      body: JSON.stringify({
        body: 'gamma-dlq-payload',
        contentType: 'text/plain',
        messageId: 'msg-inspect-3',
        correlationId: 'corr-gamma-3',
        sessionId: 'sess-gamma-3',
        subject: 'GammaEvent',
        applicationProperties: { deadReasonHint: 'poison' },
        source: 'http',
      }),
    }
  );
  assert.equal(res1.status, 200);
  assert.equal(res2.status, 200);
  assert.equal(res3.status, 200);

  await mountServiceBus();

  // Select our queue in sidebar
  const queueRow = Array.from(h.getContainer().querySelectorAll('div.group')).find((el) =>
    el.textContent?.includes(queueName)
  ) as HTMLElement;
  assert.ok(queueRow, `Expected ${queueName} in sidebar`);
  await act(async () => {
    queueRow.click();
    await flushPromises(6);
  });

  await waitForText('AlphaOrder');

  // Scenario 18 & 19: Inspect msg-inspect-1 (pretty JSON + all metadata grid fields)
  const alphaRow = Array.from(h.getContainer().querySelectorAll('div.cursor-pointer')).find((el) =>
    el.textContent?.includes('AlphaOrder')
  ) as HTMLElement;
  assert.ok(alphaRow);
  await act(async () => {
    alphaRow.click();
    await flushPromises(4);
  });

  const inspectorText = h.getContainer().textContent ?? '';
  assert.ok(inspectorText.includes('MessageId: msg-inspect-1'));
  if (!inspectorText.includes('Content-Type: application/json')) {
    assert.fail(`Missing Content-Type: application/json in:\n${inspectorText.slice(-500)}`);
  }
  assert.ok(inspectorText.includes('CorrelationId: corr-alpha-1'));
  assert.ok(inspectorText.includes('SessionId: sess-alpha-1'));
  assert.ok(inspectorText.includes('Source: http'));
  assert.ok(inspectorText.includes('Enqueued: '));
  assert.ok(inspectorText.includes('Deliveries: 0'));
  assert.ok(inspectorText.includes('"orderId": "ORD-500"'), 'Expected pretty-printed JSON body');
  assert.ok(inspectorText.includes('"retryable": true'), 'Expected Application Properties JSON');

  // Inspect msg-inspect-2 (empty body)
  const betaRow = Array.from(h.getContainer().querySelectorAll('div.cursor-pointer')).find((el) =>
    el.textContent?.includes('BetaEmpty')
  ) as HTMLElement;
  assert.ok(betaRow);
  await act(async () => {
    betaRow.click();
    await flushPromises(4);
  });
  assert.ok(h.getContainer().textContent?.includes('(empty body)'));

  // Scenario 16: Dead-Letter GammaEvent via UI button, check Dead-Letter Reason, then Requeue
  const gammaRow = Array.from(h.getContainer().querySelectorAll('div.cursor-pointer')).find((el) =>
    el.textContent?.includes('GammaEvent')
  ) as HTMLElement;
  assert.ok(gammaRow);
  await act(async () => {
    gammaRow.click();
    await flushPromises(4);
  });

  // Click the inspector's Dead-Letter action button (amber border), not the filter tab
  const inspectorDlqBtn = h.getContainer().querySelector('button.border-amber-500\\/40') as HTMLButtonElement;
  assert.ok(inspectorDlqBtn, 'Expected inspector Dead-Letter action button');
  await act(async () => {
    inspectorDlqBtn.click();
    await flushPromises(6);
  });
  const dlqText = await waitForText('Dead-Letter Reason: ManualDeadLetter');
  assert.ok(dlqText.includes('Dead-Letter Reason: ManualDeadLetter'));
  assert.ok(dlqText.includes('DLQ'));
  assert.ok(h.findButton('Requeue'), 'Expected Requeue button when message is dead-lettered');

  // Scenario 14: All / Active / Dead-Letter tabs
  const tabBtns = Array.from(h.getContainer().querySelectorAll('div.flex.border-b button')) as HTMLButtonElement[];
  const dlqTabBtn = tabBtns.find((b) => b.textContent?.trim() === 'Dead-Letter');
  const activeTabBtn = tabBtns.find((b) => b.textContent?.trim() === 'active');
  const allTabBtn = tabBtns.find((b) => b.textContent?.trim() === 'all');
  assert.ok(dlqTabBtn && activeTabBtn && allTabBtn, 'Expected All / Active / Dead-Letter tab buttons');

  await act(async () => {
    dlqTabBtn.click();
    await flushPromises(4);
  });
  const dlqTabRows = h.getContainer().querySelectorAll('div.divide-y > div.cursor-pointer');
  assert.equal(dlqTabRows.length, 1, 'Dead-Letter tab should show only 1 message');
  assert.ok(dlqTabRows[0].textContent?.includes('GammaEvent'));

  await act(async () => {
    activeTabBtn.click();
    await flushPromises(4);
  });
  const activeTabRows = h.getContainer().querySelectorAll('div.divide-y > div.cursor-pointer');
  assert.equal(activeTabRows.length, 2, 'Active tab should show 2 messages');

  await act(async () => {
    allTabBtn.click();
    await flushPromises(4);
  });
  const allTabRows = h.getContainer().querySelectorAll('div.divide-y > div.cursor-pointer');
  assert.equal(allTabRows.length, 3, 'All tab should show 3 messages');

  // Requeue GammaEvent via UI Requeue button
  const gammaRowAgain = Array.from(h.getContainer().querySelectorAll('div.cursor-pointer')).find((el) =>
    el.textContent?.includes('GammaEvent')
  ) as HTMLElement;
  await act(async () => {
    gammaRowAgain.click();
    await flushPromises(4);
  });
  await h.clickButton('Requeue');
  await flushPromises(6);
  assert.ok(
    !h.getContainer().textContent?.includes('Dead-Letter Reason:'),
    'Expected Dead-Letter Reason to clear after Requeue'
  );

  // Scenario 15: Filter messages... search input
  const searchInput = h
    .getContainer()
    .querySelector('input[placeholder="Filter messages..."]') as HTMLInputElement;
  assert.ok(searchInput);

  await h.setFieldValue(searchInput, 'corr-beta-2');
  const filteredByCorr = h.getContainer().querySelectorAll('div.divide-y > div.cursor-pointer');
  assert.equal(filteredByCorr.length, 1);
  assert.ok(filteredByCorr[0].textContent?.includes('BetaEmpty'));

  await h.setFieldValue(searchInput, 'ORD-500');
  const filteredByBody = h.getContainer().querySelectorAll('div.divide-y > div.cursor-pointer');
  assert.equal(filteredByBody.length, 1);
  assert.ok(filteredByBody[0].textContent?.includes('AlphaOrder'));

  await h.setFieldValue(searchInput, '');
  assert.equal(h.getContainer().querySelectorAll('div.divide-y > div.cursor-pointer').length, 3);

  // Scenario 17a: Delete single message from inspector
  const betaRowToDelete = Array.from(h.getContainer().querySelectorAll('div.cursor-pointer')).find((el) =>
    el.textContent?.includes('BetaEmpty')
  ) as HTMLElement;
  await act(async () => {
    betaRowToDelete.click();
    await flushPromises(4);
  });

  const deleteMsgBtn = h.getContainer().querySelector('button.border-rose-500\\/40') as HTMLButtonElement;
  assert.ok(deleteMsgBtn, 'Expected single message delete button in inspector');
  await act(async () => {
    deleteMsgBtn.click();
    await flushPromises(6);
  });

  const afterSingleDelete = await apiJson<{ messages: ServiceBusMessageRecord[] }>(
    `${ctx.srv.baseUrl}/api/service-bus/entities/${queueName}/messages`
  );
  assert.equal(afterSingleDelete.data.messages.length, 2);
  assert.ok(!afterSingleDelete.data.messages.some((m) => m.messageId === 'msg-inspect-2'));

  // Scenario 17b: Purge Queue button
  const purgeBtn = h.getContainer().querySelector('button[title="Purge Queue"]') as HTMLButtonElement;
  assert.ok(purgeBtn, 'Expected Purge Queue button');
  await act(async () => {
    purgeBtn.click();
    await flushPromises(6);
  });

  const afterPurgeText = await waitForText(`Purged "${queueName}"`);
  assert.ok(afterPurgeText.includes(`No messages in ${queueName}`));

  const afterPurgeApi = await apiJson<{ messages: ServiceBusMessageRecord[] }>(
    `${ctx.srv.baseUrl}/api/service-bus/entities/${queueName}/messages`
  );
  assert.equal(afterPurgeApi.data.messages.length, 0);

  const statusAfterPurge = await apiJson<ServiceBusStatus>(`${ctx.srv.baseUrl}/api/service-bus/status`);
  const ent = statusAfterPurge.data.entities.find((e) => e.name === queueName);
  assert.equal(ent?.activeCount, 0);
  assert.equal(ent?.deadLetterCount, 0);
});
