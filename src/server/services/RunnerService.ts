import { randomUUID } from 'node:crypto';
import type {
  CollectionBenchmarkResult,
  CollectionRunPayload,
  CollectionRunResult,
  ExecuteRequestPayload,
  LoadTestPayload,
  LoadTestResult,
  RunnerStreamEvent,
} from '../../shared/types.js';
import {
  collectionRunPipeline,
  resolveProjectContext,
} from '../pipelines/index.js';
import { toolHistoryService } from './ToolHistoryService.js';

export class RunnerService {
  private readonly activeLoadTests = new Map<string, AbortController>();

  async runCollection(payload: CollectionRunPayload): Promise<CollectionRunResult> {
    const result = await collectionRunPipeline.run(payload);
    void toolHistoryService.record(
      'runner',
      `${result.collectionName} (${result.passedTests}/${result.totalTests} passed)`,
      payload,
      result
    );
    return result;
  }

  async streamCollectionRun(
    payload: CollectionRunPayload & { concurrency?: number },
    onEvent: (ev: RunnerStreamEvent) => void,
    signal?: AbortSignal
  ): Promise<void> {
    return collectionRunPipeline.runStream(payload, onEvent, signal);
  }

  async runLoadTest(
    payload: LoadTestPayload & { runId?: string },
    onClose?: (cb: () => void) => void
  ): Promise<LoadTestResult> {
    const ctx = await resolveProjectContext({
      folderPath: payload.projectFolderPath,
      collectionId: payload.collectionId,
    });

    const runId = payload.runId ?? randomUUID();
    const controller = new AbortController();
    this.activeLoadTests.set(runId, controller);
    onClose?.(() => controller.abort());

    const inheritedAuth = payload.folderAuth ?? ctx.collection?.auth;
    try {
      const { runLoadTest } = await import('../loadTester.js');
      const result = await runLoadTest({
        request: payload.request,
        vars: ctx.vars!,
        settings: ctx.project!.settings,
        inheritedAuth,
        concurrency: payload.concurrency,
        totalRequests: payload.totalRequests,
        durationSeconds: payload.durationSeconds,
        runId,
        signal: controller.signal,
      });
      void toolHistoryService.record(
        'load-test',
        `${payload.request.method} ${payload.request.url} (${result.rps.toFixed(1)} rps)`,
        payload,
        result
      );
      return result;
    } finally {
      this.activeLoadTests.delete(runId);
    }
  }

  stopLoadTest(runId: string): boolean {
    const controller = this.activeLoadTests.get(runId);
    if (controller) {
      controller.abort();
      this.activeLoadTests.delete(runId);
      return true;
    }
    return false;
  }

  async runBenchmark(
    folderPath: string,
    collectionId: string,
    iterations = 1,
    concurrency = 1
  ): Promise<CollectionBenchmarkResult> {
    const ctx = await resolveProjectContext(
      { folderPath, collectionId },
      { requireCollection: true }
    );
    const { runCollectionBenchmark } = await import('../benchmarkRunner.js');
    return runCollectionBenchmark({
      collection: ctx.collection!,
      vars: ctx.vars!,
      settings: ctx.project!.settings,
      iterations,
      concurrency,
    });
  }

  async runRaceFuzz(payload: {
    projectFolderPath?: string;
    collectionId?: string;
    request: ExecuteRequestPayload['request'];
    concurrency?: number;
  }) {
    const ctx = await resolveProjectContext({
      folderPath: payload.projectFolderPath,
      collectionId: payload.collectionId,
    });
    const { runRaceBarrierTest } = await import('../fuzzRunner.js');
    return runRaceBarrierTest({
      request: payload.request,
      vars: ctx.vars!,
      settings: ctx.project!.settings,
      inheritedAuth: ctx.collection?.auth ?? ctx.project!.auth,
      appSettings: ctx.config!.settings,
      folderPath: ctx.project!.folderPath,
      concurrency: payload.concurrency,
    });
  }

  async runSecurityFuzz(payload: {
    projectFolderPath?: string;
    collectionId?: string;
    request: ExecuteRequestPayload['request'];
  }) {
    const ctx = await resolveProjectContext({
      folderPath: payload.projectFolderPath,
      collectionId: payload.collectionId,
    });
    const { runSecurityFuzzProbe } = await import('../fuzzRunner.js');
    return runSecurityFuzzProbe({
      request: payload.request,
      vars: ctx.vars!,
      settings: ctx.project!.settings,
      inheritedAuth: ctx.collection?.auth ?? ctx.project!.auth,
      appSettings: ctx.config!.settings,
      folderPath: ctx.project!.folderPath,
    });
  }
}

export const runnerService = new RunnerService();
