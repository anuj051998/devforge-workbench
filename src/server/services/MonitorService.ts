import type { MonitorConfig, MonitorRunRecord } from '../../shared/types.js';

export class MonitorService {
  async list(folderPath: string): Promise<{
    monitors: MonitorConfig[];
    runs: MonitorRunRecord[];
  }> {
    const { getMonitorRuns, getMonitors } = await import('../monitorManager.js');
    return {
      monitors: await getMonitors(folderPath),
      runs: await getMonitorRuns(),
    };
  }

  async save(folderPath: string, monitors: MonitorConfig[]): Promise<MonitorConfig[]> {
    const { saveMonitors } = await import('../monitorManager.js');
    return saveMonitors(folderPath, monitors);
  }

  async runOnce(
    folderPath: string,
    monitor: MonitorConfig
  ): Promise<{ record: MonitorRunRecord; runs: MonitorRunRecord[] }> {
    const { executeMonitorOnce, getMonitorRuns } = await import('../monitorManager.js');
    const record = await executeMonitorOnce(folderPath, monitor);
    return { record, runs: await getMonitorRuns() };
  }

  async getRuns(): Promise<MonitorRunRecord[]> {
    const { getMonitorRuns } = await import('../monitorManager.js');
    return getMonitorRuns();
  }
}

export const monitorService = new MonitorService();
