import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

export async function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address() as { port: number };
      srv.close((err) => (err ? reject(err) : resolve(addr.port)));
    });
  });
}

async function waitForHealth(baseUrl: string, timeoutMs = 15_000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) return;
    } catch {
      // retry until healthy
    }
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error(`Server at ${baseUrl} did not become healthy within ${timeoutMs}ms`);
}

export async function apiJson<T>(
  url: string,
  init?: RequestInit
): Promise<{ status: number; data: T }> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });
  const text = await res.text();
  const data = (text ? JSON.parse(text) : {}) as T;
  return { status: res.status, data };
}

export interface TempE2eServer {
  baseUrl: string;
  port: number;
  tmpRoot: string;
  dataDir: string;
  workspaceDir: string;
  proc: ChildProcess;
  stop: () => Promise<void>;
}

/**
 * Starts a real DevForge backend server pointing to an isolated temporary output folder.
 * Automatically opens an isolated workspace and enables all feature flags.
 */
export async function startTempE2eServer(prefix = 'devforge-e2e-tools-'): Promise<TempE2eServer> {
  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  const dataDir = path.join(tmpRoot, 'data');
  const workspaceDir = path.join(tmpRoot, 'workspace');
  await fs.mkdir(dataDir, { recursive: true });
  await fs.mkdir(workspaceDir, { recursive: true });

  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;

  const proc = spawn('node', ['--import', 'tsx', 'src/server/index.ts'], {
    env: {
      ...process.env,
      PORT: String(port),
      DEVFORGE_DATA_DIR: dataDir,
      DEV_FORGE_NO_OPEN: '1',
    },
    stdio: 'pipe',
  });

  try {
    await waitForHealth(baseUrl);
    await apiJson(`${baseUrl}/api/projects/open`, {
      method: 'POST',
      body: JSON.stringify({ folderPath: workspaceDir, name: 'E2E Temp Workspace' }),
    });
  } catch (err) {
    proc.kill();
    await fs.rm(tmpRoot, { recursive: true, force: true }).catch(() => { });
    throw err;
  }

  return {
    baseUrl,
    port,
    tmpRoot,
    dataDir,
    workspaceDir,
    proc,
    stop: async () => {
      try {
        proc.stdin?.destroy();
        proc.stdout?.destroy();
        proc.stderr?.destroy();
        proc.kill('SIGKILL');
        proc.unref();
      } catch {
        // ignore if already exited
      }
      await new Promise((r) => setTimeout(r, 100));
      await fs.rm(tmpRoot, { recursive: true, force: true }).catch(() => { });
    },
  };
}
