import assert from 'node:assert/strict';
import test, { after, afterEach, beforeEach } from 'node:test';
import React, { act } from 'react';
import { createTestHarness, flushPromises, setupDomEnvironment } from './uiTestHelper.js';

const env = setupDomEnvironment();
const h = createTestHarness(env);

const { ToastProvider } = await import('../../src/client/components/ToastProvider.js');
const { ContextMenuProvider } = await import('../../src/client/components/ContextMenuProvider.js');
const { realtimeClient } = await import('../../src/client/realtime.js');
const {
  Button,
  Input,
  Textarea,
  Checkbox,
  Switch,
  AppSelect,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
  AppCollapsible,
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
  Accordion,
  AccordionItem,
  AccordionTrigger,
  AccordionContent,
  Badge,
  Callout,
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  CheckboxCards,
  Progress,
  ScrollArea,
  Skeleton,
  Slider,
  Spinner,
  TextField,
  TextArea,
} = await import('../../src/client/components/shared/ui/index.js');

const mount = h.createMount(ToastProvider, ContextMenuProvider);

beforeEach(() => h.resetDom());
afterEach(() => h.teardownDom());
after(() => {
  realtimeClient.destroy();
  env.clearAllTestIntervals();
});

test('UI: Shared Button, Input, Textarea, Checkbox, and Switch work interactively', async () => {
  let clicked = 0;
  let checkedState = false;
  let switchedState = false;

  await mount(
    <div>
      <Button variant="primary" onClick={() => { clicked++; }}>
        Save Item
      </Button>
      <Button loading>Saving</Button>
      <Input placeholder="Enter host" />
      <Textarea placeholder="Enter payload" />
      <Checkbox
        label="Verify SSL"
        checked={checkedState}
        onCheckedChange={(v) => {
          checkedState = v === true;
        }}
      />
      <Switch
        label="Auto Sync"
        checked={switchedState}
        onCheckedChange={(v) => {
          switchedState = v;
        }}
      />
    </div>
  );

  await h.clickButton('Save Item');
  assert.equal(clicked, 1);

  const loadingBtn = h.findButton('Saving');
  assert.equal(loadingBtn.disabled, true);

  const inp = h.getContainer().querySelector('input[placeholder="Enter host"]') as HTMLInputElement;
  await h.setFieldValue(inp, '10.0.0.5');
  assert.equal(inp.value, '10.0.0.5');

  const ta = h.getContainer().querySelector('textarea[placeholder="Enter payload"]') as HTMLTextAreaElement;
  await h.setFieldValue(ta, '{"ok":true}');
  assert.equal(ta.value, '{"ok":true}');

  const cb = h.getContainer().querySelector('button[role="checkbox"]') as HTMLButtonElement;
  await act(async () => {
    cb.click();
    await flushPromises();
  });
  assert.equal(checkedState, true);

  const sw = h.getContainer().querySelector('button[role="switch"]') as HTMLButtonElement;
  await act(async () => {
    sw.click();
    await flushPromises();
  });
  assert.equal(switchedState, true);
});

test('UI: Shared AppSelect, Dialog, Tabs, AppCollapsible, and Table render and toggle cleanly', async () => {
  await mount(
    <div>
      <AppSelect
        value="http"
        onValueChange={() => {}}
        options={[
          { value: 'http', label: 'HTTP' },
          { value: 'mcp', label: 'MCP' },
        ]}
      />
      <Dialog defaultOpen>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Profile</DialogTitle>
          </DialogHeader>
        </DialogContent>
      </Dialog>
      <Tabs defaultValue="t1">
        <TabsList>
          <TabsTrigger value="t1">Tab One</TabsTrigger>
          <TabsTrigger value="t2">Tab Two</TabsTrigger>
        </TabsList>
        <TabsContent value="t1">First Panel</TabsContent>
        <TabsContent value="t2">Second Panel</TabsContent>
      </Tabs>
      <AppCollapsible title="Advanced Headers">
        <div>Header Row</div>
      </AppCollapsible>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Key</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow>
            <TableCell>Authorization</TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </div>
  );

  assert.ok(h.getContainer().textContent?.includes('HTTP'));
  assert.ok(env.win.document.body.textContent?.includes('Edit Profile'));
  assert.ok(h.getContainer().textContent?.includes('First Panel'));
  assert.ok(h.getContainer().textContent?.includes('Authorization'));

  await h.clickButton('Advanced Headers');
  assert.ok(h.getContainer().textContent?.includes('Header Row'));
});

test('UI: Accordion, Badge, Callout, Card, CheckboxCards, Progress, ScrollArea, Skeleton, Slider, Spinner, TextField, TextArea render', async () => {
  let selectedCards: string[] = ['rest'];
  await mount(
    <div className="space-y-2">
      <Badge variant="success">ONLINE</Badge>
      <Callout variant="info" title="Notice">
        Ready
      </Callout>
      <Card>
        <CardHeader>
          <CardTitle>Summary Card</CardTitle>
        </CardHeader>
        <CardContent>
          <Progress value={65} />
          <Slider defaultValue={[40]} max={100} />
          <Skeleton className="h-4 w-20" />
          <Spinner />
          <TextField placeholder="Field alias" />
          <TextArea placeholder="Area alias" />
        </CardContent>
      </Card>
      <CheckboxCards
        values={selectedCards}
        onValuesChange={(v) => {
          selectedCards = v;
        }}
        options={[
          { value: 'rest', title: 'REST', description: 'HTTP requests' },
          { value: 'mcp', title: 'MCP', description: 'Tool servers' },
        ]}
      />
      <Accordion type="single" collapsible>
        <AccordionItem value="item-1">
          <AccordionTrigger>Section One</AccordionTrigger>
          <AccordionContent>Accordion Body</AccordionContent>
        </AccordionItem>
      </Accordion>
      <ScrollArea className="h-12">
        <div>Scrollable Content</div>
      </ScrollArea>
    </div>
  );

  assert.ok(h.getContainer().textContent?.includes('ONLINE'));
  assert.ok(h.getContainer().textContent?.includes('Summary Card'));
  assert.ok(h.getContainer().textContent?.includes('Scrollable Content'));

  await h.clickButton('Section One');
  assert.ok(h.getContainer().textContent?.includes('Accordion Body'));

  const mcpCardCheckbox = h.getContainer().querySelectorAll('button[role="checkbox"]')[1] as HTMLButtonElement;
  await act(async () => {
    mcpCardCheckbox.click();
    await flushPromises();
  });
  assert.deepEqual(selectedCards, ['rest', 'mcp']);
});
