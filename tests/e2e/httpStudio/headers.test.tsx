import assert from 'node:assert/strict';
import test, { after, afterEach, before, beforeEach } from 'node:test';
import React, { act, useState } from 'react';
import type {
  Collection,
  CollectionFolder,
  ExecuteResponsePayload,
  HttpRequestItem,
  ProjectData,
} from '../../../src/shared/types.js';
import {
  addDraftRow,
  api,
  apiJson,
  CollectionEditor,
  env,
  execLive,
  flushPromises,
  FolderEditor,
  h,
  type HttpStudioE2eContext,
  installLiveFetch,
  makeCollection,
  makeRequest,
  mount,
  RequestEditor,
  ResponseViewer,
  startHttpStudioE2e,
  stopHttpStudioE2e,
} from './httpStudioHelper.js';

let ctx: HttpStudioE2eContext;

before(async () => {
  ctx = await startHttpStudioE2e('devforge-e2e-http-headers-');
});

beforeEach(() => {
  h.resetDom();
  installLiveFetch(ctx.srv.baseUrl);
});

afterEach(() => {
  h.teardownDom();
});

after(async () => {
  await stopHttpStudioE2e(ctx);
});

test('E2E HTTP Studio: Request KeyValueEditor add/toggle-off/remove + Collection & nested Folder header inheritance', async () => {
  let latestReq = makeRequest(ctx.targetBaseUrl, {
    url: `${ctx.targetBaseUrl}/headers-ui`,
    headers: [{ id: 'h1', key: 'X-Initial', value: 'one', enabled: true }],
  });

  function HeadersUiHarness() {
    const [reqItem, setReqItem] = useState<HttpRequestItem>(latestReq);
    const [resp, setResp] = useState<ExecuteResponsePayload | null>(null);
    return (
      <div>
        <RequestEditor
          request={reqItem}
          isDirty={false}
          isSending={false}
          canSave={false}
          folderPath={ctx.srv.workspaceDir}
          onChange={(u) => {
            latestReq = u;
            setReqItem(u);
          }}
          onSend={async () => {
            const res = await api.execute({ projectFolderPath: ctx.srv.workspaceDir, request: reqItem });
            setResp(res.response);
          }}
          onSave={() => {}}
          onOpenLoadTest={() => {}}
          onPasteCurl={() => {}}
        />
        <ResponseViewer response={resp} isSending={false} />
      </div>
    );
  }

  await mount(<HeadersUiHarness />);
  await h.clickButton('Headers');

  // Fill draft row and click "Add / Save row"
  const draftKey = h.getContainer().querySelectorAll('input[aria-label="Header"]')[1] as HTMLInputElement;
  const draftVal = h.getContainer().querySelectorAll('input[aria-label="Value"]')[1] as HTMLInputElement;
  assert.ok(draftKey && draftVal);
  await h.setFieldValue(draftKey, 'X-Added');
  await h.setFieldValue(draftVal, 'two');
  await addDraftRow();

  // Send -> both X-Initial and X-Added should be echoed
  await h.clickButton('Send');
  await flushPromises(6);
  let text = env.win.document.body.textContent ?? '';
  assert.ok(text.includes('"x-initial": "one"'));
  assert.ok(text.includes('"x-added": "two"'));

  // Toggle off X-Initial checkbox
  const checkboxes = Array.from(
    h.getContainer().querySelectorAll('input[type="checkbox"]')
  ) as HTMLInputElement[];
  assert.ok(checkboxes.length >= 2);
  await act(async () => {
    checkboxes[0].click();
    await flushPromises(3);
  });
  await h.clickButton('Send');
  await flushPromises(6);
  text = env.win.document.body.textContent ?? '';
  assert.ok(!text.includes('"x-initial"'), 'Disabled header must not be sent');
  assert.ok(text.includes('"x-added": "two"'));

  // Remove X-Initial row
  const removeBtns = Array.from(
    h.getContainer().querySelectorAll('button[title="Delete row"]')
  ) as HTMLButtonElement[];
  assert.ok(removeBtns.length >= 1);
  await act(async () => {
    removeBtns[0].click();
    await flushPromises(3);
  });
  assert.equal(latestReq.headers.length, 1);
  assert.equal(latestReq.headers[0].key, 'X-Added');

  // CollectionEditor + FolderEditor nested subfolder header inheritance
  const childReq = makeRequest(ctx.targetBaseUrl, {
    id: 'nested-req-1',
    name: 'Nested Child Req',
    url: `${ctx.targetBaseUrl}/inherited-headers`,
    headers: [{ id: 'rh1', key: 'X-Req-Header', value: 'from-req', enabled: true }],
  });
  const subFolder: CollectionFolder = {
    id: 'sub-f1',
    name: 'Sub Folder',
    headers: [{ id: 'sfh1', key: 'X-SubFolder-Header', value: 'from-subfolder', enabled: true }],
    auth: { type: 'inherit' },
    folders: [],
    requests: [childReq],
  };
  const parentFolder: CollectionFolder = {
    id: 'parent-f1',
    name: 'Parent Folder',
    headers: [{ id: 'pfh1', key: 'X-Folder-Header', value: 'from-folder', enabled: true }],
    auth: { type: 'inherit' },
    folders: [subFolder],
    requests: [],
  };
  const col = makeCollection({
    id: 'col-headers-inherit',
    name: 'Inherited Headers Collection',
    headers: [{ id: 'ch1', key: 'X-Collection-Header', value: 'from-collection', enabled: true }],
    folders: [parentFolder],
  });
  await apiJson(`${ctx.srv.baseUrl}/api/collections`, {
    method: 'POST',
    body: JSON.stringify({ folderPath: ctx.srv.workspaceDir, collection: col }),
  });

  function CollectionHeadersHarness() {
    const [c, setC] = useState<Collection>(col);
    const [dirty, setDirty] = useState(false);
    return (
      <CollectionEditor
        collection={c}
        folderPath={ctx.srv.workspaceDir}
        isDirty={dirty}
        onChange={(u) => {
          setC(u);
          setDirty(true);
        }}
        onSave={async () => {
          await api.saveCollection(ctx.srv.workspaceDir, c);
          setDirty(false);
        }}
      />
    );
  }

  await mount(<CollectionHeadersHarness />);
  await h.clickButton('Headers');
  const colValInputs = Array.from(
    h.getContainer().querySelectorAll('input[aria-label="Value"]')
  ) as HTMLInputElement[];
  await h.setFieldValue(colValInputs[0], 'from-collection-ui');
  await h.clickButton('Save');
  await flushPromises(5);

  function FolderHeadersHarness() {
    const [f, setF] = useState<CollectionFolder>(parentFolder);
    const [dirty, setDirty] = useState(false);
    return (
      <FolderEditor
        folder={f}
        collectionName={col.name}
        isDirty={dirty}
        onChange={(u) => {
          setF(u);
          setDirty(true);
        }}
        onSave={async () => {
          const latestProject = await apiJson<{ project: ProjectData }>(
            `${ctx.srv.baseUrl}/api/projects/open`,
            {
              method: 'POST',
              body: JSON.stringify({ folderPath: ctx.srv.workspaceDir }),
            }
          );
          const savedCol = latestProject.data.project.collections.find((x) => x.id === col.id)!;
          const updatedCol: Collection = {
            ...savedCol,
            folders: savedCol.folders.map((x) => (x.id === f.id ? f : x)),
          };
          await api.saveCollection(ctx.srv.workspaceDir, updatedCol);
          setDirty(false);
        }}
      />
    );
  }

  await mount(<FolderHeadersHarness />);
  const folderValInputs = Array.from(
    h.getContainer().querySelectorAll('input[aria-label="Value"]')
  ) as HTMLInputElement[];
  await h.setFieldValue(folderValInputs[0], 'from-folder-ui');
  await h.clickButton('Save');
  await flushPromises(5);

  const execResp = await execLive(ctx, childReq, col.id);
  const echoed = JSON.parse(execResp.body);
  assert.equal(echoed.headers['x-collection-header'], 'from-collection-ui');
  assert.equal(echoed.headers['x-folder-header'], 'from-folder-ui');
  assert.equal(echoed.headers['x-subfolder-header'], 'from-subfolder');
  assert.equal(echoed.headers['x-req-header'], 'from-req');
});
