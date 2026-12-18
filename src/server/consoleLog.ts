import { randomUUID } from 'node:crypto';
import type { ConsoleLogEntry } from '../shared/types.js';
import { emitRealtime } from './realtimeBus.js';

const entries: ConsoleLogEntry[] = [];

export function pushConsoleLog(
  source: ConsoleLogEntry['source'],
  level: ConsoleLogEntry['level'],
  summary: string,
  detail?: string
): void {
  const entry: ConsoleLogEntry = {
    id: randomUUID(),
    timestamp: new Date().toISOString(),
    source,
    level,
    summary,
    detail,
  };
  entries.push(entry);
  if (entries.length > 300) {
    entries.splice(0, entries.length - 300);
  }
  emitRealtime({
    channel: 'console',
    timestamp: entry.timestamp,
    entry,
  });
}

export function getConsoleLogs(): ConsoleLogEntry[] {
  return entries;
}

export function clearConsoleLogs(): void {
  entries.length = 0;
}
