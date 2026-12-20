import type {
  ApiFlow,
  FlowProgressEvent,
  FlowRunResult,
  FlowStep,
  FlowStepResult,
  ProjectSettings,
} from '../shared/types.js';
import { executeHttpRequest } from './httpRunner.js';
import { runScriptAsync } from './scriptRunner.js';
import { interpolateString } from './variables.js';

export function evaluateCondition(
  expr: string | undefined,
  vars: Record<string, string>
): boolean {
  if (!expr?.trim()) return false;
  const resolved = interpolateString(expr.trim(), vars).trim();

  const operators = ['===', '!==', '==', '!=', '>=', '<=', '>', '<'] as const;
  for (const op of operators) {
    const idx = resolved.indexOf(op);
    if (idx > 0) {
      const leftRaw = resolved.slice(0, idx).trim().replace(/^["']|["']$/g, '');
      const rightRaw = resolved.slice(idx + op.length).trim().replace(/^["']|["']$/g, '');
      const leftNum = Number(leftRaw);
      const rightNum = Number(rightRaw);
      const bothNum =
        leftRaw !== '' &&
        rightRaw !== '' &&
        !Number.isNaN(leftNum) &&
        !Number.isNaN(rightNum);

      switch (op) {
        case '===':
        case '==':
          return bothNum ? leftNum === rightNum : leftRaw === rightRaw;
        case '!==':
        case '!=':
          return bothNum ? leftNum !== rightNum : leftRaw !== rightRaw;
        case '>':
          return bothNum ? leftNum > rightNum : leftRaw > rightRaw;
        case '<':
          return bothNum ? leftNum < rightNum : leftRaw < rightRaw;
        case '>=':
          return bothNum ? leftNum >= rightNum : leftRaw >= rightRaw;
        case '<=':
          return bothNum ? leftNum <= rightNum : leftRaw <= rightRaw;
      }
    }
  }

  return resolved !== '' && resolved !== 'false' && resolved !== '0' && resolved !== 'null' && resolved !== 'undefined';
}

export function extractByPath(obj: unknown, rawPath: string): string | undefined {
  if (!rawPath.trim()) return undefined;
  const cleaned = rawPath.trim().replace(/^\$\.?/, '');
  const parts = cleaned
    .replace(/\[(\d+)\]/g, '.$1')
    .split('.')
    .filter(Boolean);

  let cur: unknown = obj;
  for (const part of parts) {
    if (cur === null || cur === undefined || typeof cur !== 'object') {
      return undefined;
    }
    cur = (cur as Record<string, unknown>)[part];
  }
  if (cur === undefined || cur === null) return undefined;
  return typeof cur === 'object' ? JSON.stringify(cur) : String(cur);
}

async function executeSingleRequestStep(
  step: FlowStep,
  workingVars: Record<string, string>,
  settings: ProjectSettings
): Promise<FlowStepResult> {
  const pre = await runScriptAsync({
    code: step.request.preRequestScript,
    phase: 'pre',
    vars: workingVars,
    request: step.request,
  });
  Object.assign(workingVars, pre.envUpdates);

  const res = await executeHttpRequest(step.request, workingVars, settings);

  const post = await runScriptAsync({
    code: step.request.postResponseScript,
    phase: 'post',
    vars: workingVars,
    request: step.request,
    response: res,
  });
  Object.assign(workingVars, post.envUpdates);

  const extractedVars: Record<string, string> = {};
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(res.body);
  } catch {
    parsedJson = undefined;
  }

  for (const ext of step.extractions ?? []) {
    if (!ext.varName.trim()) continue;
    let val: string | undefined;
    if (ext.source === 'status') {
      val = String(res.status);
    } else if (ext.source === 'header') {
      const target = ext.path.trim().toLowerCase();
      for (const [hk, hv] of Object.entries(res.headers)) {
        if (hk.toLowerCase() === target) {
          val = hv;
          break;
        }
      }
    } else if (parsedJson !== undefined) {
      val = extractByPath(parsedJson, ext.path);
    }

    if (val !== undefined) {
      extractedVars[ext.varName.trim()] = val;
      workingVars[ext.varName.trim()] = val;
    }
  }

  const testsFailed = post.tests.some((t) => !t.passed);
  const stepOk = res.ok && !testsFailed;

  return {
    stepId: step.id,
    name: step.name,
    method: step.request.method,
    resolvedUrl: res.resolvedUrl,
    status: res.status,
    ok: stepOk,
    durationMs: res.durationMs,
    extractedVars,
    tests: post.tests,
    responseBody: res.body,
    error: res.error,
    response: {
      ...res,
      testResults: post.tests,
      scriptLogs: [...(pre.logs ?? []), ...(post.logs ?? [])],
    },
  };
}

async function executeSteps(
  steps: FlowStep[],
  workingVars: Record<string, string>,
  settings: ProjectSettings,
  stepResults: FlowStepResult[],
  onEvent?: (ev: FlowProgressEvent) => void
): Promise<boolean> {
  let allOk = true;

  for (const step of steps) {
    const kind = step.kind ?? 'request';

    if (kind === 'delay') {
      onEvent?.({ type: 'step-start', stepId: step.id, name: step.name });
      const ms = Math.max(0, Math.min(30000, step.delayMs ?? 1000));
      await new Promise((r) => setTimeout(r, ms));
      const delayRes: FlowStepResult = {
        stepId: step.id,
        name: step.name,
        method: 'GET',
        resolvedUrl: `delay://${ms}ms`,
        status: 200,
        ok: true,
        durationMs: ms,
        extractedVars: {},
        tests: [],
        responseBody: `Waited ${ms} ms`,
      };
      stepResults.push(delayRes);
      onEvent?.({ type: 'step-done', result: delayRes });
      continue;
    }

    if (kind === 'parallel') {
      onEvent?.({ type: 'step-start', stepId: step.id, name: step.name });
      const branches = step.branches ?? [];
      const branchResults = await Promise.all(
        branches.map(async (branch) => {
          const branchVars = { ...workingVars };
          const localResults: FlowStepResult[] = [];
          const branchOk = await executeSteps(
            [branch],
            branchVars,
            settings,
            localResults,
            onEvent
          );
          return { branchOk, branchVars, localResults };
        })
      );
      let parallelOk = true;
      for (const br of branchResults) {
        if (!br.branchOk) parallelOk = false;
        Object.assign(workingVars, br.branchVars);
        stepResults.push(...br.localResults);
      }
      onEvent?.({
        type: 'step-done',
        result: {
          stepId: step.id,
          name: step.name,
          method: 'GET',
          resolvedUrl: 'parallel://group',
          status: parallelOk ? 200 : 500,
          ok: parallelOk,
          durationMs: 0,
          extractedVars: {},
          tests: [],
          responseBody: '',
        },
      });
      if (!parallelOk) {
        allOk = false;
        if (step.stopOnError !== false) break;
      }
      continue;
    }

    if (kind === 'loop') {
      onEvent?.({ type: 'step-start', stepId: step.id, name: step.name });
      const children = step.children ?? [];
      let items: unknown[] | null = null;
      if (step.loopOverVar?.trim()) {
        const raw = workingVars[step.loopOverVar.trim()];
        if (raw) {
          try {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) items = parsed;
          } catch {
            items = null;
          }
        }
      }
      const count = items
        ? Math.min(100, items.length)
        : Math.max(1, Math.min(100, step.loopCount ?? 3));

      let loopOk = true;
      for (let i = 0; i < count; i++) {
        workingVars['$loopIndex'] = String(i);
        workingVars['$loopIteration'] = String(i + 1);
        if (items) {
          const itemVal = items[i];
          workingVars['$loopItem'] =
            typeof itemVal === 'object' ? JSON.stringify(itemVal) : String(itemVal);
        }
        const iterOk = await executeSteps(
          children,
          workingVars,
          settings,
          stepResults,
          onEvent
        );
        if (!iterOk) {
          loopOk = false;
          if (step.stopOnError !== false) break;
        }
      }
      onEvent?.({
        type: 'step-done',
        result: {
          stepId: step.id,
          name: step.name,
          method: 'GET',
          resolvedUrl: 'loop://group',
          status: loopOk ? 200 : 500,
          ok: loopOk,
          durationMs: 0,
          extractedVars: {},
          tests: [],
          responseBody: '',
        },
      });
      if (!loopOk) {
        allOk = false;
        if (step.stopOnError !== false) break;
      }
      continue;
    }

    if (kind === 'condition') {
      onEvent?.({ type: 'step-start', stepId: step.id, name: step.name });
      const matched = evaluateCondition(step.conditionExpr, workingVars);
      const branchSteps = matched ? (step.thenSteps ?? []) : (step.elseSteps ?? []);
      onEvent?.({
        type: 'step-done',
        result: {
          stepId: step.id,
          name: step.name,
          method: 'GET',
          resolvedUrl: `condition://${matched ? 'true' : 'false'}`,
          status: 200,
          ok: true,
          durationMs: 0,
          extractedVars: {},
          tests: [],
          responseBody: `Condition "${step.conditionExpr ?? ''}" evaluated to ${matched}`,
        },
      });
      const branchOk = await executeSteps(
        branchSteps,
        workingVars,
        settings,
        stepResults,
        onEvent
      );
      if (!branchOk) {
        allOk = false;
        if (step.stopOnError !== false) break;
      }
      continue;
    }

    // Default: single HTTP request step
    onEvent?.({ type: 'step-start', stepId: step.id, name: step.name });
    if (step.delayMs && step.delayMs > 0) {
      const waitMs = Math.min(10000, step.delayMs);
      await new Promise((r) => setTimeout(r, waitMs));
    }
    const result = await executeSingleRequestStep(step, workingVars, settings);
    stepResults.push(result);
    onEvent?.({ type: 'step-done', result });
    if (!result.ok) {
      allOk = false;
      if (step.stopOnError !== false) break;
    }
  }

  return allOk;
}

export async function runApiFlow(options: {
  flow: ApiFlow;
  vars: Record<string, string>;
  settings: ProjectSettings;
  onEvent?: (ev: FlowProgressEvent) => void;
}): Promise<FlowRunResult> {
  const startAll = performance.now();
  const workingVars = { ...options.vars };
  const stepResults: FlowStepResult[] = [];
  const flowOk = await executeSteps(
    options.flow.steps,
    workingVars,
    options.settings,
    stepResults,
    options.onEvent
  );

  const finalResult: FlowRunResult = {
    flowId: options.flow.id,
    flowName: options.flow.name,
    ok: flowOk,
    totalDurationMs: Math.round(performance.now() - startAll),
    stepResults,
  };
  options.onEvent?.({ type: 'flow-done', result: finalResult });
  return finalResult;
}
