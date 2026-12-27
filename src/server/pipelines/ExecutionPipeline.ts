export type PipelineStageFn<TContext> = (
  ctx: TContext
) => Promise<void> | void;

export interface PipelineStage<TContext> {
  name: string;
  run: PipelineStageFn<TContext>;
}

export interface PipelineHooks<TContext> {
  onStageStart?: (stageName: string, ctx: TContext) => void;
  onStageComplete?: (stageName: string, durationMs: number, ctx: TContext) => void;
  signal?: AbortSignal;
}

/**
 * Composable sequential execution pipeline for server workflows
 * (HTTP execution, collection runs, flow runs, benchmarks, and fuzzing).
 */
export class ExecutionPipeline<TContext> {
  private readonly stages: PipelineStage<TContext>[] = [];

  use(name: string, run: PipelineStageFn<TContext>): this {
    this.stages.push({ name, run });
    return this;
  }

  async execute(ctx: TContext, hooks?: PipelineHooks<TContext>): Promise<TContext> {
    for (const stage of this.stages) {
      if (hooks?.signal?.aborted) {
        throw new Error(`Pipeline aborted before stage "${stage.name}"`);
      }
      const started = performance.now();
      hooks?.onStageStart?.(stage.name, ctx);
      await stage.run(ctx);
      hooks?.onStageComplete?.(stage.name, Math.round(performance.now() - started), ctx);
    }
    return ctx;
  }
}
