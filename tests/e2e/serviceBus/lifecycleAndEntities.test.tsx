import assert from 'node:assert/strict';
import test, { after, afterEach, before, beforeEach } from 'node:test';
import { act } from 'react';
import {
  apiDelete,
  apiJson,
  env,
  flushPromises,
  getFreePort,
  h,
  installLiveFetch,
  mountServiceBus,
  selectAppSelectOption,
  type ServiceBusE2eContext,
  type ServiceBusStatus,
  startServiceBusE2e,
  stopServiceBusE2e,
  waitForText,
} from './serviceBusHelper.js';

let ctx: ServiceBusE2eContext;

before(async () => {
  ctx = await startServiceBusE2e('devforge-e2e-sb-lifecycle-');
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

test('Scenarios 1-4: Initial status, API & UI start/stop on custom port, Copy Connection String & .NET SDK Snippet modal', async () => {
  // Scenario 1: Initial status
  const initRes = await apiJson<ServiceBusStatus>(`${ctx.srv.baseUrl}/api/service-bus/status`);
  assert.equal(initRes.status, 200);
  assert.equal(initRes.data.running, false);
  assert.equal(initRes.data.port, 5672);
  assert.ok(
    initRes.data.connectionString.includes('Endpoint=sb://127.0.0.1:5672'),
    'Expected default connectionString'
  );
  assert.ok(
    initRes.data.entities.some((e) => e.name === 'orders-queue' && e.kind === 'queue'),
    'Expected default orders-queue entity'
  );

  // Scenario 2: Start & stop on custom port via API
  const customApiPort = await getFreePort();
  const startRes = await apiJson<ServiceBusStatus>(`${ctx.srv.baseUrl}/api/service-bus/start`, {
    method: 'POST',
    body: JSON.stringify({ port: customApiPort }),
  });
  assert.equal(startRes.status, 200);
  assert.equal(startRes.data.running, true);
  assert.equal(startRes.data.port, customApiPort);
  assert.ok(startRes.data.startedAt, 'Expected startedAt timestamp');
  assert.ok(startRes.data.connectionString.includes(`:${customApiPort};`));

  const stopRes = await apiJson<ServiceBusStatus>(`${ctx.srv.baseUrl}/api/service-bus/stop`, {
    method: 'POST',
    body: '{}',
  });
  assert.equal(stopRes.status, 200);
  assert.equal(stopRes.data.running, false);
  assert.equal(stopRes.data.startedAt, null);

  // Scenario 3: Start & stop via UI (#sb-port, Start Emulator, Stop Emulator)
  await mountServiceBus();
  assert.ok(h.getContainer().textContent?.includes('STOPPED'));

  const customUiPort = await getFreePort();
  const portInput = h.getContainer().querySelector('#sb-port') as HTMLInputElement;
  assert.ok(portInput, 'Expected #sb-port input');
  assert.equal(portInput.disabled, false);
  await h.setFieldValue(portInput, String(customUiPort));

  await h.clickButton('Start Emulator');
  const runningText = await waitForText(`AMQP 1.0 :${customUiPort}`);
  assert.ok(runningText.includes(`AMQP 1.0 :${customUiPort}`));
  assert.ok(runningText.includes(`Service Bus Emulator listening on AMQP 1.0 port ${customUiPort}`));
  assert.equal(portInput.disabled, true, '#sb-port should be disabled while running');

  // Scenario 4: Copy Connection String & .NET SDK Snippet modal
  await h.clickButton('Copy Connection String');
  await flushPromises(4);
  assert.ok(
    env.copiedTexts.some((t) =>
      t.includes(`Endpoint=sb://127.0.0.1:${customUiPort};SharedAccessKeyName=RootManageSharedAccessKey`)
    ),
    'Expected connection string copied to clipboard'
  );
  assert.ok(h.getContainer().textContent?.includes('Copied Azure Service Bus Connection String'));

  await h.clickButton('.NET SDK Snippet');
  const modalText = await waitForText('.NET Azure.Messaging.ServiceBus Example');
  assert.ok(modalText.includes('ServiceBusClient(connectionString)'));
  assert.ok(modalText.includes(`Endpoint=sb://127.0.0.1:${customUiPort}`));

  await h.clickButton('Copy C#');
  await flushPromises(4);
  assert.ok(
    env.copiedTexts.some((t) => t.includes('using Azure.Messaging.ServiceBus;')),
    'Expected C# snippet copied to clipboard'
  );

  await h.clickButton('Close');
  await flushPromises(4);
  assert.ok(
    !h.getContainer().textContent?.includes('.NET Azure.Messaging.ServiceBus Example'),
    'Expected .NET modal to close'
  );

  // Stop via UI button
  await h.clickButton('Stop Emulator');
  const stoppedText = await waitForText('STOPPED');
  assert.ok(stoppedText.includes('STOPPED'));
  assert.equal(portInput.disabled, false, '#sb-port should re-enable after stop');
});

test('Scenarios 5-8: Create queue/topic via API & UI AppSelect, active/DLQ counts, and delete entity via API & UI', async () => {
  // Scenario 5: Create queue and topic via API
  const qRes = await apiJson<{ entity: { name: string; kind: string }; status: ServiceBusStatus }>(
    `${ctx.srv.baseUrl}/api/service-bus/entities`,
    { method: 'POST', body: JSON.stringify({ name: 'api-payments-q', kind: 'queue' }) }
  );
  assert.equal(qRes.status, 200);
  assert.equal(qRes.data.entity.name, 'api-payments-q');
  assert.equal(qRes.data.entity.kind, 'queue');

  const tRes = await apiJson<{ entity: { name: string; kind: string }; status: ServiceBusStatus }>(
    `${ctx.srv.baseUrl}/api/service-bus/entities`,
    { method: 'POST', body: JSON.stringify({ name: 'api-events-topic', kind: 'topic' }) }
  );
  assert.equal(tRes.status, 200);
  assert.equal(tRes.data.entity.name, 'api-events-topic');
  assert.equal(tRes.data.entity.kind, 'topic');

  // Scenario 6: Create queue and topic via UI (including AppSelect Entity Type)
  await mountServiceBus();
  assert.ok(h.getContainer().textContent?.includes('api-payments-q'));
  assert.ok(h.getContainer().textContent?.includes('api-events-topic'));

  const newEntityInput = h
    .getContainer()
    .querySelector('input[placeholder="New queue/topic..."]') as HTMLInputElement;
  assert.ok(newEntityInput, 'Expected New queue/topic... input');

  // Create a queue via Enter key
  await h.setFieldValue(newEntityInput, 'ui-jobs-queue');
  await act(async () => {
    newEntityInput.dispatchEvent(new env.win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await flushPromises(6);
  });
  const afterQueueText = await waitForText('Created queue "ui-jobs-queue"');
  assert.ok(afterQueueText.includes('ui-jobs-queue'));

  // Switch Entity Type AppSelect to 'T' (topic) and click '+' button
  await selectAppSelectOption('Entity Type', 'T');
  await h.setFieldValue(newEntityInput, 'ui-audit-topic');
  const addBtn = newEntityInput.parentElement?.querySelector('button[type="button"]:not([role="combobox"])') as HTMLButtonElement;
  assert.ok(addBtn, 'Expected + create entity button');
  await act(async () => {
    addBtn.click();
    await flushPromises(6);
  });
  const afterTopicText = await waitForText('Created topic "ui-audit-topic"');
  assert.ok(afterTopicText.includes('ui-audit-topic'));

  // Scenario 7: Active & DLQ counts
  const m1 = await apiJson<{ message: { id: string } }>(
    `${ctx.srv.baseUrl}/api/service-bus/entities/ui-audit-topic/messages`,
    { method: 'POST', body: JSON.stringify({ body: { ev: 1 } }) }
  );
  await apiJson(
    `${ctx.srv.baseUrl}/api/service-bus/entities/ui-audit-topic/messages`,
    { method: 'POST', body: JSON.stringify({ body: { ev: 2 } }) }
  );
  await apiJson(
    `${ctx.srv.baseUrl}/api/service-bus/entities/ui-audit-topic/messages/${m1.data.message.id}/deadletter`,
    { method: 'POST', body: JSON.stringify({ reason: 'TestCountDLQ' }) }
  );

  // Trigger refresh via UI Refresh button
  const refreshBtn = h.getContainer().querySelector('button[title="Refresh"]') as HTMLButtonElement;
  assert.ok(refreshBtn, 'Expected Refresh button');
  await act(async () => {
    refreshBtn.click();
    await flushPromises(6);
  });
  const statusWithCounts = await apiJson<ServiceBusStatus>(`${ctx.srv.baseUrl}/api/service-bus/status`);
  const auditEnt = statusWithCounts.data.entities.find((e) => e.name === 'ui-audit-topic');
  assert.ok(auditEnt);
  assert.equal(auditEnt.activeCount, 1);
  assert.equal(auditEnt.deadLetterCount, 1);

  // Remount to ensure counts in sidebar are freshly rendered
  h.teardownDom();
  h.resetDom();
  installLiveFetch(ctx.srv.baseUrl);
  await mountServiceBus();
  const countsText = await waitForText('1 dlq');
  assert.ok(countsText.includes('1 active'));
  assert.ok(countsText.includes('1 dlq'));

  // Scenario 8: Delete entity via API & UI
  const delApiRes = await apiDelete<{ deleted: boolean; status: ServiceBusStatus }>(
    `${ctx.srv.baseUrl}/api/service-bus/entities/api-payments-q`
  );
  assert.equal(delApiRes.status, 200);
  assert.equal(delApiRes.data.deleted, true);
  assert.ok(!delApiRes.data.status.entities.some((e) => e.name === 'api-payments-q'));

  // Delete ui-audit-topic via UI row delete button
  const entityRows = Array.from(h.getContainer().querySelectorAll('div.group'));
  const targetRow = entityRows.find((el) => el.textContent?.includes('ui-audit-topic'));
  assert.ok(targetRow, 'Expected ui-audit-topic row in sidebar');
  const delBtn = targetRow.querySelector('button') as HTMLButtonElement;
  assert.ok(delBtn, 'Expected delete button inside entity row');
  await act(async () => {
    delBtn.click();
    await flushPromises(8);
  });

  const postDelStatus = await apiJson<ServiceBusStatus>(`${ctx.srv.baseUrl}/api/service-bus/status`);
  assert.ok(!postDelStatus.data.entities.some((e) => e.name === 'ui-audit-topic'));
  assert.ok(!h.getContainer().textContent?.includes('ui-audit-topic'));
});
