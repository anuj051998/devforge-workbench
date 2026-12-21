import assert from 'node:assert/strict';
import test, { after, afterEach, beforeEach } from 'node:test';
import React, { act } from 'react';
import { createTestHarness, flushPromises, setupDomEnvironment } from './uiTestHelper.js';

const env = setupDomEnvironment();
const h = createTestHarness(env);

const { ToastProvider } = await import('../../src/client/components/ToastProvider.js');
const { ContextMenuProvider } = await import('../../src/client/components/ContextMenuProvider.js');
const { ScopedEnvManager } = await import('../../src/client/components/shared/ScopedEnvManager.js');
const { VariableInput } = await import('../../src/client/components/shared/VariableInput.js');
const { KeyValueEditor } = await import('../../src/client/components/KeyValueEditor.js');
const { realtimeClient } = await import('../../src/client/realtime.js');

const mount = h.createMount(ToastProvider, ContextMenuProvider);

beforeEach(() => h.resetDom());
afterEach(() => h.teardownDom());
after(() => {
  realtimeClient.destroy();
  env.clearAllTestIntervals();
});

test('UI: VariableInput and KeyValueEditor show resolved and unresolved tooltips on hover', async () => {
  await mount(
    <VariableInput
      value="https://{{baseUrl}}/{{missingVar}}"
      onChangeValue={() => {}}
      availableVars={{ baseUrl: 'api.example.com' }}
    />
  );

  const resolvedSpan = h.getContainer().querySelector('[data-var-name="baseUrl"]') as HTMLElement | null;
  assert.ok(resolvedSpan, 'Resolved span should exist');
  resolvedSpan.getBoundingClientRect = () =>
    ({ left: 50, right: 120, top: 20, bottom: 40, width: 70, height: 20 } as DOMRect);

  const inputEl = h.getContainer().querySelector('input') as HTMLInputElement;
  await act(async () => {
    inputEl.dispatchEvent(
      new env.win.MouseEvent('mousemove', { bubbles: true, clientX: 80, clientY: 30 })
    );
  });
  await flushPromises();
  assert.ok(env.win.document.body.textContent?.includes('api.example.com'));
  assert.ok(env.win.document.body.textContent?.includes('Resolved'));

  await mount(
    <KeyValueEditor
      items={[{ id: 'kv-1', key: 'Auth', value: 'Bearer {{token}}', enabled: true }]}
      onChange={() => {}}
      availableVars={{ token: 'tok-xyz-999' }}
    />
  );
  const valInput = h.getContainer().querySelector('input[name="value-kv-1"]') as HTMLInputElement | null;
  assert.ok(valInput);
  valInput.getBoundingClientRect = () =>
    ({ left: 10, right: 200, top: 50, bottom: 70, width: 190, height: 20 } as DOMRect);
  await act(async () => {
    valInput.dispatchEvent(
      new env.win.MouseEvent('mousemove', { bubbles: true, clientX: 50, clientY: 60 })
    );
  });
  await flushPromises();
  assert.ok(env.win.document.body.textContent?.includes('tok-xyz-999'));
});

test('UI: ScopedEnvManager clones keys with empty values on New Env and deletes env', async () => {
  let envs = [
    {
      id: 'e1',
      name: 'Env 1',
      variables: [{ id: 'v1', key: 'API_KEY', value: 'secret-1', enabled: true }],
    },
  ];
  let activeId: string | null = 'e1';

  const Wrapper = () => {
    const [list, setList] = React.useState(envs);
    const [actId, setActId] = React.useState<string | null>(activeId);
    return (
      <ScopedEnvManager
        title="Test Scoped Envs"
        environments={list}
        activeEnvironmentId={actId}
        onChange={(next, nextActive) => {
          envs = next;
          activeId = nextActive;
          setList(next);
          setActId(nextActive);
        }}
      />
    );
  };

  await mount(<Wrapper />);
  await h.clickButton('New Env');
  assert.equal(envs.length, 2);
  assert.equal(activeId, envs[1].id);
  assert.equal(envs[1].variables[0]?.key, 'API_KEY');
  assert.equal(envs[1].variables[0]?.value, '');

  await h.clickButton('Delete Env');
  assert.equal(envs.length, 1);
});
