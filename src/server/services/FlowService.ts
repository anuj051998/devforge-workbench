import type { ApiFlow, FlowProgressEvent, FlowRunResult } from '../../shared/types.js';
import { flowRunPipeline } from '../pipelines/index.js';
import { projectService } from './ProjectService.js';
import { toolHistoryService } from './ToolHistoryService.js';

export class FlowService {
  async getFlows(folderPath: string): Promise<ApiFlow[]> {
    return projectService.getFlows(folderPath);
  }

  async saveFlows(folderPath: string, flows: ApiFlow[]): Promise<ApiFlow[]> {
    return projectService.saveFlows(folderPath, flows);
  }

  async runFlow(folderPath: string, flow: ApiFlow): Promise<FlowRunResult> {
    const result = await flowRunPipeline.run(folderPath, flow);
    void toolHistoryService.record(
      'flows',
      `${flow.name} (${result.ok ? 'OK' : 'FAIL'}, ${result.stepResults.length} steps)`,
      { folderPath, flowId: flow.id, flowName: flow.name },
      result
    );
    return result;
  }

  async streamFlowRun(
    folderPath: string,
    flow: ApiFlow,
    onEvent: (ev: FlowProgressEvent) => void
  ): Promise<void> {
    return flowRunPipeline.runStream(folderPath, flow, onEvent);
  }

  async autoWireFromCollection(
    folderPath: string,
    collectionId: string,
    name?: string
  ): Promise<ApiFlow> {
    const project = await projectService.ensureProjectFolder(folderPath);
    const col = project.collections.find((c) => c.id === collectionId);
    if (!col) throw new Error('Collection not found');

    const { autoWireFlowFromCollection } = await import('../flowAutoWirer.js');
    const flow = autoWireFlowFromCollection(col, name);
    const existing = await projectService.getFlows(project.folderPath);
    await projectService.saveFlows(project.folderPath, [...existing, flow]);
    return flow;
  }
}

export const flowService = new FlowService();
