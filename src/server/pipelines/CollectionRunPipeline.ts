import { randomUUID } from 'node:crypto';
import type {
  CollectionBenchmarkResult,
  CollectionRunPayload,
  CollectionRunResult,
  RunnerStreamEvent,
} from '../../shared/types.js';
import { runCollection } from '../collectionRunner.js';
import { emitRealtime } from '../realtimeBus.js';
import { ExecutionPipeline } from './ExecutionPipeline.js';
import {
  type ProjectExecutionContext,
  resolveProjectContext,
} from './ProjectContextStage.js';

export interface CollectionRunContext extends ProjectExecutionContext {
  payload: CollectionRunPayload & { concurrency?: number };
  runId: string;
  signal?: AbortSignal;
  onEvent?: (ev: RunnerStreamEvent) => void;
  result?: CollectionRunResult;
  benchmarkStats?: CollectionBenchmarkResult;
}

export class CollectionRunPipeline {
  async run(payload: CollectionRunPayload): Promise<CollectionRunResult> {
    const ctx: CollectionRunContext = {
      folderPath: payload.folderPath,
      collectionId: payload.collectionId,
      payload,
      runId: randomUUID(),
    };

    const pipeline = new ExecutionPipeline<CollectionRunContext>()
      .use('resolve-context', async (c) => {
        await resolveProjectContext(c, { requireCollection: true });
      })
      .use('execute-collection', async (c) => {
        c.result = await runCollection({
          collection: c.collection!,
          project: c.project,
          folderId: c.payload.folderId,
          vars: c.vars!,
          settings: c.project!.settings,
          iterations: c.payload.iterations,
          delayMs: c.payload.delayMs,
          dataRows: c.payload.dataRows,
        });
      });

    await pipeline.execute(ctx);
    return ctx.result!;
  }

  async runStream(
    payload: CollectionRunPayload & { concurrency?: number },
    onEvent: (ev: RunnerStreamEvent) => void,
    signal?: AbortSignal
  ): Promise<void> {
    const runId = randomUUID();
    const emit = (ev: RunnerStreamEvent) => {
      emitRealtime({
        channel: 'runner',
        timestamp: new Date().toISOString(),
        runId,
        event: ev,
      });
      onEvent(ev);
    };

    const ctx: CollectionRunContext = {
      folderPath: payload.folderPath,
      collectionId: payload.collectionId,
      payload,
      runId,
      signal,
      onEvent: emit,
    };

    const pipeline = new ExecutionPipeline<CollectionRunContext>()
      .use('resolve-context', async (c) => {
        await resolveProjectContext(c, { requireCollection: true });
      })
      .use('stream-execution', async (c) => {
        emit({ type: 'start', total: 0, collectionName: c.collection!.name });

        const concurrency = Math.max(1, Math.floor(c.payload.concurrency ?? 1));
        const hasDataRows =
          Array.isArray(c.payload.dataRows) && c.payload.dataRows.length > 0;

        if (concurrency > 1 && !hasDataRows) {
          const { runCollectionBenchmark } = await import('../benchmarkRunner.js');
          const stats = await runCollectionBenchmark({
            collection: c.collection!,
            folderId: c.payload.folderId,
            vars: c.vars!,
            settings: c.project!.settings,
            iterations: c.payload.iterations ?? 1,
            concurrency,
            signal: c.signal,
            onItem: (item, completed, total, elapsedMs) => {
              emit({ type: 'item', item, completed, total, elapsedMs });
            },
          });
          c.benchmarkStats = stats;
          emit({ type: 'done', stats });
        } else {
          const result = await runCollection({
            collection: c.collection!,
            folderId: c.payload.folderId,
            vars: c.vars!,
            settings: c.project!.settings,
            iterations: c.payload.iterations,
            delayMs: c.payload.delayMs,
            dataRows: c.payload.dataRows,
            signal: c.signal,
            onItem: (item, completed, total, elapsedMs) => {
              emit({ type: 'item', item, completed, total, elapsedMs });
            },
          });
          c.result = result;
          emit({ type: 'done', result });
        }
      });

    await pipeline.execute(ctx, { signal });
  }
}

export const collectionRunPipeline = new CollectionRunPipeline();
