import { execFile } from 'node:child_process';
import net from 'node:net';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface PortEntry {
  protocol: string;
  localAddress: string;
  port: number;
  state: string;
  pid: number;
  processName: string;
}

export interface PortPingResult {
  host: string;
  port: number;
  reachable: boolean;
  latencyMs: number;
  error?: string;
}

function parseNetstatAddress(addr: string): { host: string; port: number } | null {
  const lastColon = addr.lastIndexOf(':');
  if (lastColon === -1) return null;
  const host = addr.slice(0, lastColon).replace(/^\[|\]$/g, '');
  const port = Number(addr.slice(lastColon + 1));
  if (!Number.isFinite(port) || port <= 0) return null;
  return { host, port };
}

async function getWindowsProcessMap(): Promise<Map<number, string>> {
  const map = new Map<number, string>();
  try {
    const { stdout } = await execFileAsync('tasklist', ['/FO', 'CSV', '/NH'], {
      timeout: 5000,
      windowsHide: true,
    });
    for (const line of stdout.split(/\r?\n/)) {
      if (!line.trim()) continue;
      // "node.exe","1234","Console","1","50,000 K"
      const cols = line.match(/"([^"]*)"/g)?.map((c) => c.slice(1, -1));
      if (!cols || cols.length < 2) continue;
      const pid = Number(cols[1]);
      if (Number.isFinite(pid)) {
        map.set(pid, cols[0]);
      }
    }
  } catch {
    // ignore if tasklist unavailable
  }
  return map;
}

export class PortInspectorService {
  async scanPorts(): Promise<{ platform: string; entries: PortEntry[]; timestamp: string }> {
    const entries: PortEntry[] = [];

    if (process.platform === 'win32') {
      const [netstatRes, procMap] = await Promise.all([
        execFileAsync('netstat', ['-ano', '-p', 'TCP'], { timeout: 6000, windowsHide: true }),
        getWindowsProcessMap(),
      ]);

      for (const rawLine of netstatRes.stdout.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line.startsWith('TCP')) continue;
        const parts = line.split(/\s+/);
        if (parts.length < 5) continue;
        const [protocol, localRaw, , state, pidRaw] = parts;
        const parsed = parseNetstatAddress(localRaw);
        const pid = Number(pidRaw);
        if (!parsed || !Number.isFinite(pid)) continue;
        entries.push({
          protocol,
          localAddress: parsed.host,
          port: parsed.port,
          state,
          pid,
          processName: procMap.get(pid) ?? (pid === 0 ? 'System Idle' : pid === 4 ? 'System' : 'unknown'),
        });
      }
    } else {
      try {
        const { stdout } = await execFileAsync('lsof', ['-iTCP', '-P', '-n'], { timeout: 6000 });
        for (const rawLine of stdout.split(/\r?\n/).slice(1)) {
          const parts = rawLine.trim().split(/\s+/);
          if (parts.length < 9) continue;
          const processName = parts[0];
          const pid = Number(parts[1]);
          const nameCol = parts[8];
          const stateMatch = rawLine.match(/\(([^)]+)\)\s*$/);
          const parsed = parseNetstatAddress(nameCol.split('->')[0]);
          if (!parsed || !Number.isFinite(pid)) continue;
          entries.push({
            protocol: 'TCP',
            localAddress: parsed.host,
            port: parsed.port,
            state: stateMatch?.[1] ?? 'OPEN',
            pid,
            processName,
          });
        }
      } catch {
        // Fallback to ss if lsof is not installed
        const { stdout } = await execFileAsync('ss', ['-H', '-tanp'], { timeout: 6000 });
        for (const rawLine of stdout.split(/\r?\n/)) {
          const parts = rawLine.trim().split(/\s+/);
          if (parts.length < 5) continue;
          const state = parts[0] === 'LISTEN' ? 'LISTENING' : parts[0];
          const parsed = parseNetstatAddress(parts[3]);
          if (!parsed) continue;
          const pidMatch = rawLine.match(/pid=(\d+)/);
          const procMatch = rawLine.match(/\("([^"]+)"/);
          entries.push({
            protocol: 'TCP',
            localAddress: parsed.host,
            port: parsed.port,
            state,
            pid: pidMatch ? Number(pidMatch[1]) : 0,
            processName: procMatch?.[1] ?? 'unknown',
          });
        }
      }
    }

    // Deduplicate & sort LISTENING first, then by port ascending
    const seen = new Set<string>();
    const unique = entries.filter((e) => {
      const key = `${e.protocol}:${e.localAddress}:${e.port}:${e.state}:${e.pid}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    unique.sort((a, b) => {
      if (a.state === 'LISTENING' && b.state !== 'LISTENING') return -1;
      if (a.state !== 'LISTENING' && b.state === 'LISTENING') return 1;
      return a.port - b.port;
    });

    return {
      platform: process.platform,
      entries: unique,
      timestamp: new Date().toISOString(),
    };
  }

  checkPort(host: string, port: number, timeoutMs = 2500): Promise<PortPingResult> {
    const started = Date.now();
    return new Promise((resolve) => {
      const socket = net.createConnection({ host, port });
      let settled = false;

      const finish = (reachable: boolean, error?: string) => {
        if (settled) return;
        settled = true;
        socket.destroy();
        resolve({
          host,
          port,
          reachable,
          latencyMs: Date.now() - started,
          error,
        });
      };

      socket.setTimeout(timeoutMs);
      socket.once('connect', () => finish(true));
      socket.once('timeout', () => finish(false, 'Connection timed out'));
      socket.once('error', (err) => finish(false, err.message));
    });
  }

  async killProcess(pid: number): Promise<{ killed: boolean; pid: number }> {
    if (!Number.isInteger(pid) || pid <= 4) {
      throw new Error('Refusing to terminate protected system PID');
    }
    if (pid === process.pid) {
      throw new Error('Refusing to terminate current DevForge server process');
    }
    if (process.platform === 'win32') {
      await execFileAsync('taskkill', ['/PID', String(pid), '/F'], {
        timeout: 5000,
        windowsHide: true,
      });
    } else {
      process.kill(pid, 'SIGTERM');
    }
    return { killed: true, pid };
  }
}

export const portInspectorService = new PortInspectorService();
