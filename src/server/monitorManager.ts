import { randomUUID } from 'node:crypto';
import type { MonitorConfig, MonitorRunRecord } from '../shared/types.js';
import { runCollection } from './collectionRunner.js';
import { pushConsoleLog } from './consoleLog.js';
import { emitRealtime } from './realtimeBus.js';
import { runApiFlow } from './flowRunner.js';
import { monitorRepository } from './repository/index.js';
import { ensureProjectFolder, getFlows, getGlobalConfig } from './storage.js';
import { buildVariableMap } from './variables.js';

const timers = new Map<string, NodeJS.Timeout>();
const runRecords: MonitorRunRecord[] = [];

export async function getMonitors(folderPath: string): Promise<MonitorConfig[]> {
  return monitorRepository.findByFolder(folderPath);
}

export async function saveMonitors(
  folderPath: string,
  monitors: MonitorConfig[]
): Promise<MonitorConfig[]> {
  await monitorRepository.replaceForFolder(folderPath, monitors);
  syncMonitorTimers(folderPath, monitors);
  return monitors;
}

export function getMonitorRuns(): MonitorRunRecord[] {
  return runRecords;
}

export async function executeMonitorOnce(
  folderPath: string,
  monitor: MonitorConfig
): Promise<MonitorRunRecord> {
  const config = await getGlobalConfig();
  const project = await ensureProjectFolder(folderPath);
  const activeEnv = project.environments.find(
    (e) => e.id === project.activeEnvironmentId
  );
  const vars = buildVariableMap(config.globalVariables, activeEnv?.variables ?? []);

  let ok = false;
  let durationMs = 0;
  let summary = '';

  try {
    if (monitor.targetType === 'collection') {
      const col = project.collections.find((c) => c.id === monitor.targetId);
      if (!col) throw new Error('Target collection not found');
      const res = await runCollection({
        collection: col,
        vars,
        settings: project.settings,
      });
      durationMs = res.durationMs;
      ok = res.failedTests === 0 && res.items.every((i) => i.status >= 200 && i.status < 400);
      summary = `${res.totalRequests} requests · ${res.passedTests}/${res.totalTests} tests passed`;
    } else {
      const flows = await getFlows(folderPath);
      const flow = flows.find((f) => f.id === monitor.targetId);
      if (!flow) throw new Error('Target flow not found');
      const res = await runApiFlow({ flow, vars, settings: project.settings });
      durationMs = res.totalDurationMs;
      ok = res.ok;
      summary = `${res.stepResults.length} steps · ${ok ? 'Passed' : 'Failed'}`;
    }
  } catch (err) {
    summary = err instanceof Error ? err.message : 'Monitor failed';
  }

  const record: MonitorRunRecord = {
    id: randomUUID(),
    monitorId: monitor.id,
    timestamp: new Date().toISOString(),
    ok,
    durationMs,
    summary,
  };
  runRecords.unshift(record);
  if (runRecords.length > 200) runRecords.length = 200;

  pushConsoleLog(
    'monitor',
    ok ? 'info' : 'error',
    `Monitor "${monitor.name}": ${summary} (${durationMs}ms)`
  );
  emitRealtime({
    channel: 'monitor',
    timestamp: record.timestamp,
    monitorId: monitor.id,
    record,
  });
  return record;
}

export function syncMonitorTimers(
  folderPath: string,
  monitors: MonitorConfig[]
): void {
  for (const [id, timer] of timers.entries()) {
    clearInterval(timer);
    timers.delete(id);
  }
  for (const m of monitors) {
    if (!m.enabled) continue;
    const ms = Math.max(10_000, (m.intervalSec || 60) * 1000);
    const timer = setInterval(() => {
      void executeMonitorOnce(folderPath, m);
    }, ms);
    timers.set(m.id, timer);
  }
}

export function stopAllMonitors(): void {
  for (const timer of timers.values()) {
    clearInterval(timer);
  }
  timers.clear();
}
