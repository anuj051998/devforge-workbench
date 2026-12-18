import { randomUUID } from 'node:crypto';
import type { ConsoleLogEntry } from '../shared/types.js';

const entries: ConsoleLogEntry[] = [];

export function pushConsoleLog(
  source: ConsoleLogEntry['source'],
  level: ConsoleLogEntry['level'],
  summary: string,
  detail?: string
): void {
  entries.push({
    id: randomUUID(),
    timestamp: new Date().toISOString(),
    source,
    level,
    summary,
    detail,
  });
  if (entries.length > 300) {
    entries.splice(0, entries.length - 300);
  }
}

export function getConsoleLogs(): ConsoleLogEntry[] {
  return entries;
}

export function clearConsoleLogs(): void {
  entries.length = 0;
}
