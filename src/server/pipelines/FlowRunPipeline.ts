import type { ApiFlow, FlowProgressEvent, FlowRunResult } from '../../shared/types.js';
import { emitRealtime } from '../realtimeBus.js';
import { ExecutionPipeline } from './ExecutionPipeline.js';
import {
  type ProjectExecutionContext,
  resolveProjectContext,
} from './ProjectContextStage.js';

export interface FlowRunContext extends ProjectExecutionContext {
  flow: ApiFlow;
  result?: FlowRunResult;
}

export class FlowRunPipeline {
  async run(folderPath: string, flow: ApiFlow): Promise<FlowRunResult> {
    const ctx: FlowRunContext = { folderPath, flow };

    const pipeline = new ExecutionPipeline<FlowRunContext>()
      .use('resolve-context', async (c) => {
        await resolveProjectContext(c);
      })
      .use('execute-flow', async (c) => {
        const { runApiFlow } = await import('../flowRunner.js');
        c.result = await runApiFlow({
          flow: c.flow,
          vars: c.vars!,
          settings: c.project!.settings,
        });
      });

    await pipeline.execute(ctx);
    return ctx.result!;
  }

  async runStream(
    folderPath: string,
    flow: ApiFlow,
    onEvent: (ev: FlowProgressEvent) => void
  ): Promise<void> {
    const ctx: FlowRunContext = { folderPath, flow };

    const pipeline = new ExecutionPipeline<FlowRunContext>()
      .use('resolve-context', async (c) => {
        await resolveProjectContext(c);
      })
      .use('stream-flow', async (c) => {
        const { runApiFlow } = await import('../flowRunner.js');
        await runApiFlow({
          flow: c.flow,
          vars: c.vars!,
          settings: c.project!.settings,
          onEvent: (ev) => {
            emitRealtime({
              channel: 'flow',
              timestamp: new Date().toISOString(),
              flowId: c.flow.id,
              event: ev,
            });
            onEvent(ev);
          },
        });
      });

    await pipeline.execute(ctx);
  }
}

export const flowRunPipeline = new FlowRunPipeline();
