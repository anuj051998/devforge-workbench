import { randomUUID } from 'node:crypto';
import { Agent, fetch as undiciFetch } from 'undici';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type {
  LoadTestResult,
  McpLogEntry,
  McpPromptInfo,
  McpResourceInfo,
  McpServerProfile,
  McpSessionInfo,
  McpToolInfo,
} from '../shared/types.js';
import { emitRealtime } from './realtimeBus.js';
import { interpolateString } from './variables.js';

interface ActiveMcpSession {
  sessionId: string;
  profile: McpServerProfile;
  client: Client;
  logs: McpLogEntry[];
  dispatcher?: Agent;
}

function formatMcpError(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  const cause = (err as Error & { cause?: unknown }).cause;
  if (cause instanceof Error) {
    const code = (cause as Error & { code?: string }).code;
    const detail = code && !cause.message.includes(code) ? `${code}: ${cause.message}` : cause.message;
    return detail && detail !== err.message ? `${err.message} (${detail})` : err.message;
  }
  if (cause && typeof cause === 'object') {
    const c = cause as { code?: string; message?: string };
    const detail = [c.code, c.message].filter(Boolean).join(': ');
    return detail ? `${err.message} (${detail})` : err.message;
  }
  return err.message;
}

const sessions = new Map<string, ActiveMcpSession>();

function pushLog(
  session: ActiveMcpSession,
  level: McpLogEntry['level'],
  message: string
) {
  const entry: McpLogEntry = {
    timestamp: new Date().toISOString(),
    level,
    message,
  };
  session.logs.push(entry);
  if (session.logs.length > 300) {
    session.logs.splice(0, session.logs.length - 300);
  }
  emitRealtime({
    channel: 'mcp',
    timestamp: entry.timestamp,
    sessionId: session.sessionId,
    phase: 'log',
    serverName: session.profile.name,
    log: entry,
  });
}

function splitArgs(raw?: string): string[] {
  if (!raw?.trim()) return [];
  const out: string[] = [];
  let cur = '';
  let quote: '"' | "'" | null = null;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (quote) {
      if (ch === quote) quote = null;
      else cur += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (/\s/.test(ch)) {
      if (cur) {
        out.push(cur);
        cur = '';
      }
    } else {
      cur += ch;
    }
  }
  if (cur) out.push(cur);
  return out;
}

export async function connectMcpServer(
  profile: McpServerProfile,
  vars: Record<string, string>
): Promise<McpSessionInfo> {
  const sessionId = randomUUID();
  const client = new Client(
    { name: 'DevForgeWorkbench', version: '0.1.0' },
    { capabilities: {} }
  );

  const logs: McpLogEntry[] = [
    {
      timestamp: new Date().toISOString(),
      level: 'info',
      message: `Connecting to MCP server "${profile.name}" via ${profile.transport}...`,
    },
  ];

  const session: ActiveMcpSession = { sessionId, profile, client, logs };

  if (profile.transport === 'stdio') {
    let cmd = interpolateString(profile.command ?? '', vars).trim();
    if (!cmd) throw new Error('Stdio command is required');
    if (
      process.platform === 'win32' &&
      ['npx', 'npm', 'pnpm', 'yarn'].includes(cmd.toLowerCase())
    ) {
      cmd = `${cmd}.cmd`;
    }

    const args = splitArgs(interpolateString(profile.args ?? '', vars));
    const cwd = profile.cwd?.trim()
      ? interpolateString(profile.cwd.trim(), vars)
      : undefined;

    const env: Record<string, string> = {};
    for (const [k, v] of Object.entries(process.env)) {
      if (v !== undefined) env[k] = v;
    }
    for (const item of profile.env ?? []) {
      if (item.enabled && item.key.trim()) {
        env[item.key.trim()] = interpolateString(item.value, vars);
      }
    }

    const transport = new StdioClientTransport({
      command: cmd,
      args,
      cwd,
      env,
      stderr: 'pipe',
    });

    if (transport.stderr) {
      transport.stderr.on('data', (chunk: Buffer) => {
        const text = chunk.toString('utf8').trim();
        if (text) pushLog(session, 'stderr', text);
      });
    }

    await client.connect(transport);
  } else {
    const interpolated = interpolateString(profile.url ?? '', vars).trim();
    if (!interpolated) throw new Error('HTTP/SSE URL is required');
    const rawUrl = /^https?:\/\//i.test(interpolated) ? interpolated : `http://${interpolated}`;
    const url = new URL(rawUrl);

    const headers: Record<string, string> = {};
    for (const h of profile.headers ?? []) {
      if (h.enabled && h.key.trim()) {
        headers[interpolateString(h.key.trim(), vars)] = interpolateString(
          h.value,
          vars
        );
      }
    }

    const validateSsl = profile.validateSsl === true;
    const dispatcher = new Agent({
      connect: {
        rejectUnauthorized: validateSsl,
        ...(validateSsl ? {} : { checkServerIdentity: () => undefined }),
      },
    });
    session.dispatcher = dispatcher;

    const customFetch = ((input: RequestInfo | URL, init?: RequestInit) =>
      undiciFetch(input as Parameters<typeof undiciFetch>[0], {
        ...(init as Parameters<typeof undiciFetch>[1]),
        dispatcher,
      })) as unknown as typeof fetch;

    try {
      const transport = new StreamableHTTPClientTransport(url, {
        requestInit: { headers },
        fetch: customFetch,
      });
      await client.connect(transport);
      pushLog(session, 'info', `Connected via Streamable HTTP (${rawUrl})`);
    } catch (streamErr) {
      const streamMsg = formatMcpError(streamErr);
      pushLog(
        session,
        'stderr',
        `Streamable HTTP failed (${streamMsg}), trying legacy SSE (${rawUrl})...`
      );
      try {
        const sseTransport = new SSEClientTransport(url, {
          requestInit: { headers },
          fetch: customFetch,
        });
        await client.connect(sseTransport);
        pushLog(session, 'info', `Connected via SSE (${rawUrl})`);
      } catch (sseErr) {
        await client.close().catch(() => { });
        await dispatcher.destroy().catch(() => { });
        const sseMsg = formatMcpError(sseErr);
        throw new Error(`MCP HTTP connection failed — Streamable HTTP: ${streamMsg} | SSE: ${sseMsg}`);
      }
    }
  }

  sessions.set(sessionId, session);

  const serverVersionInfo = client.getServerVersion();
  const capabilities = (client.getServerCapabilities() ?? {}) as Record<string, unknown>;

  let tools: McpToolInfo[] = [];
  let resources: McpResourceInfo[] = [];
  let prompts: McpPromptInfo[] = [];

  try {
    const res = await client.listTools();
    tools = (res.tools ?? []).map((t) => ({
      name: t.name,
      description: t.description,
      inputSchema: t.inputSchema as Record<string, unknown> | undefined,
    }));
  } catch {
    // Server may not support tools
  }

  try {
    const res = await client.listResources();
    resources = (res.resources ?? []).map((r) => ({
      uri: r.uri,
      name: r.name,
      description: r.description,
      mimeType: r.mimeType,
    }));
  } catch {
    // Server may not support resources
  }

  try {
    const res = await client.listPrompts();
    prompts = (res.prompts ?? []).map((p) => ({
      name: p.name,
      description: p.description,
      arguments: p.arguments,
    }));
  } catch {
    // Server may not support prompts
  }

  pushLog(
    session,
    'info',
    `Handshake complete: ${tools.length} tools, ${resources.length} resources, ${prompts.length} prompts`
  );

  emitRealtime({
    channel: 'mcp',
    timestamp: new Date().toISOString(),
    sessionId,
    phase: 'connected',
    serverName: serverVersionInfo?.name ?? profile.name,
  });

  return {
    sessionId,
    profileId: profile.id,
    serverName: serverVersionInfo?.name ?? profile.name,
    serverVersion: serverVersionInfo?.version ?? 'unknown',
    capabilities,
    tools,
    resources,
    prompts,
  };
}

export async function disconnectMcpServer(sessionId: string): Promise<void> {
  const session = sessions.get(sessionId);
  if (!session) return;
  try {
    await session.client.close();
  } catch {
    // Ignore close errors
  }
  try {
    await session.dispatcher?.destroy();
  } catch {
    // Ignore dispatcher close errors
  }
  emitRealtime({
    channel: 'mcp',
    timestamp: new Date().toISOString(),
    sessionId,
    phase: 'disconnected',
    serverName: session.profile.name,
  });
  sessions.delete(sessionId);
}

export async function callMcpTool(
  sessionId: string,
  name: string,
  rawArgsJson: string,
  vars: Record<string, string>
): Promise<{ durationMs: number; result: unknown }> {
  const session = sessions.get(sessionId);
  if (!session) throw new Error('MCP session not found or disconnected');

  const interpolated = interpolateString(rawArgsJson || '{}', vars);
  const parsedArgs = JSON.parse(interpolated) as Record<string, unknown>;

  pushLog(session, 'rpc', `-> tools/call ${name}(${JSON.stringify(parsedArgs)})`);
  emitRealtime({
    channel: 'mcp',
    timestamp: new Date().toISOString(),
    sessionId,
    phase: 'call-start',
    serverName: session.profile.name,
    toolName: name,
  });
  const start = performance.now();
  const result = await session.client.callTool({ name, arguments: parsedArgs });
  const durationMs = Math.round(performance.now() - start);
  pushLog(session, 'rpc', `<- tools/call ${name} (${durationMs}ms)`);
  emitRealtime({
    channel: 'mcp',
    timestamp: new Date().toISOString(),
    sessionId,
    phase: 'call-done',
    serverName: session.profile.name,
    toolName: name,
    durationMs,
    ok: true,
  });
  return { durationMs, result };
}

export async function readMcpResource(
  sessionId: string,
  uri: string
): Promise<{ durationMs: number; result: unknown }> {
  const session = sessions.get(sessionId);
  if (!session) throw new Error('MCP session not found or disconnected');
  pushLog(session, 'rpc', `-> resources/read ${uri}`);
  const start = performance.now();
  const result = await session.client.readResource({ uri });
  const durationMs = Math.round(performance.now() - start);
  return { durationMs, result };
}

export async function getMcpPrompt(
  sessionId: string,
  name: string,
  rawArgsJson: string
): Promise<{ durationMs: number; result: unknown }> {
  const session = sessions.get(sessionId);
  if (!session) throw new Error('MCP session not found or disconnected');
  const parsedArgs = JSON.parse(rawArgsJson || '{}') as Record<string, string>;
  pushLog(session, 'rpc', `-> prompts/get ${name}`);
  const start = performance.now();
  const result = await session.client.getPrompt({ name, arguments: parsedArgs });
  const durationMs = Math.round(performance.now() - start);
  return { durationMs, result };
}

export function getMcpLogs(sessionId: string): McpLogEntry[] {
  return sessions.get(sessionId)?.logs ?? [];
}

export async function loadTestMcpTool(options: {
  sessionId: string;
  toolName: string;
  rawArgsJson: string;
  vars: Record<string, string>;
  concurrency: number;
  totalRequests: number;
}): Promise<LoadTestResult> {
  const session = sessions.get(options.sessionId);
  if (!session) throw new Error('MCP session not found or disconnected');

  const concurrency = Math.max(1, Math.min(50, Math.floor(options.concurrency || 5)));
  const maxRequests = Math.max(1, Math.min(5000, Math.floor(options.totalRequests || 50)));

  const latencies: number[] = [];
  const statusCounts: Record<string, number> = {};
  const errorSet = new Set<string>();
  let issued = 0;
  let succeeded = 0;
  let failed = 0;
  let totalBytes = 0;

  const startAll = performance.now();

  const worker = async () => {
    while (true) {
      if (issued >= maxRequests) break;
      issued++;
      const t0 = performance.now();
      try {
        const interpolated = interpolateString(options.rawArgsJson || '{}', options.vars);
        const parsedArgs = JSON.parse(interpolated) as Record<string, unknown>;
        const res = await session.client.callTool({
          name: options.toolName,
          arguments: parsedArgs,
        });
        const dt = Math.round(performance.now() - t0);
        latencies.push(dt);
        totalBytes += Buffer.byteLength(JSON.stringify(res), 'utf8');
        if (res.isError) {
          failed++;
          statusCounts['TOOL_ERR'] = (statusCounts['TOOL_ERR'] ?? 0) + 1;
        } else {
          succeeded++;
          statusCounts['OK'] = (statusCounts['OK'] ?? 0) + 1;
        }
      } catch (err) {
        const dt = Math.round(performance.now() - t0);
        latencies.push(dt);
        failed++;
        statusCounts['ERR'] = (statusCounts['ERR'] ?? 0) + 1;
        if (errorSet.size < 10) {
          errorSet.add(err instanceof Error ? err.message : String(err));
        }
      }
    }
  };

  await Promise.all(Array.from({ length: concurrency }, () => worker()));

  const totalDurationMs = Math.max(1, Math.round(performance.now() - startAll));
  const count = latencies.length;
  latencies.sort((a, b) => a - b);
  const pct = (p: number) =>
    count === 0 ? 0 : latencies[Math.min(count - 1, Math.floor((p / 100) * count))];
  const sum = latencies.reduce((a, b) => a + b, 0);

  return {
    totalRequests: count,
    succeeded,
    failed,
    totalDurationMs,
    rps: Number(((count / totalDurationMs) * 1000).toFixed(2)),
    minMs: count > 0 ? latencies[0] : 0,
    avgMs: count > 0 ? Math.round(sum / count) : 0,
    p50Ms: pct(50),
    p95Ms: pct(95),
    p99Ms: pct(99),
    maxMs: count > 0 ? latencies[count - 1] : 0,
    totalBytes,
    statusCounts,
    sampleErrors: Array.from(errorSet),
  };
}
