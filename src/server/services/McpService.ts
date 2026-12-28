import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { McpServerProfile } from '../../shared/types.js';
import { pushConsoleLog } from '../consoleLog.js';
import {
  getDummyMcpStatus,
  startDummyMcpServer,
  stopDummyMcpServer,
} from '../dummyMcpServer.js';
import {
  callMcpTool,
  connectMcpServer,
  disconnectMcpServer,
  getMcpLogs,
  getMcpPrompt,
  loadTestMcpTool,
  readMcpResource,
} from '../mcpManager.js';
import { projectService } from './ProjectService.js';

type BuiltinMcpTransport =
  import('@modelcontextprotocol/sdk/server/streamableHttp.js').StreamableHTTPServerTransport;

export class McpService {
  private readonly transports = new Map<string, BuiltinMcpTransport>();
  private builtinRunning = false;

  getProfiles(folderPath: string) {
    return projectService.getMcpProfiles(folderPath);
  }

  saveProfiles(folderPath: string, profiles: McpServerProfile[]) {
    return projectService.saveMcpProfiles(folderPath, profiles);
  }

  getFolderEnvs(folderPath: string) {
    return projectService.getMcpFolderEnvs(folderPath);
  }

  saveFolderEnvs(folderPath: string, folderEnvs: unknown[]) {
    return projectService.saveMcpFolderEnvs(folderPath, folderEnvs);
  }

  async connect(profile: McpServerProfile, folderPath?: string) {
    try {
      const vars = await projectService.resolveProjectVars(folderPath);
      return await connectMcpServer(profile, vars);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to connect to MCP server';
      pushConsoleLog(
        'mcp',
        'error',
        `MCP connect failed (${profile.name}): ${profile.url || profile.command || profile.transport}`,
        msg
      );
      throw err;
    }
  }

  async disconnect(sessionId: string) {
    return disconnectMcpServer(sessionId);
  }

  async callTool(
    sessionId: string,
    name: string,
    argsJson: string,
    folderPath?: string
  ) {
    const vars = await projectService.resolveProjectVars(folderPath);
    return callMcpTool(sessionId, name, argsJson, vars);
  }

  readResource(sessionId: string, uri: string) {
    return readMcpResource(sessionId, uri);
  }

  getPrompt(sessionId: string, name: string, argsJson: string) {
    return getMcpPrompt(sessionId, name, argsJson);
  }

  getLogs(sessionId: string) {
    return getMcpLogs(sessionId);
  }

  getDummyStatus() {
    return getDummyMcpStatus();
  }

  startDummy(port = 4312) {
    return startDummyMcpServer(port);
  }

  stopDummy() {
    return stopDummyMcpServer();
  }

  async loadTest(payload: {
    folderPath?: string;
    sessionId: string;
    toolName: string;
    argsJson: string;
    concurrency: number;
    totalRequests: number;
  }) {
    const vars = await projectService.resolveProjectVars(payload.folderPath);
    return loadTestMcpTool({
      sessionId: payload.sessionId,
      toolName: payload.toolName,
      rawArgsJson: payload.argsJson,
      vars,
      concurrency: payload.concurrency,
      totalRequests: payload.totalRequests,
    });
  }

  getBuiltinStatus() {
    return {
      running: this.builtinRunning,
      activeSessions: this.transports.size,
    };
  }

  startBuiltin() {
    this.builtinRunning = true;
    return this.getBuiltinStatus();
  }

  async stopBuiltin() {
    this.builtinRunning = false;
    const list = Array.from(this.transports.values());
    this.transports.clear();
    await Promise.allSettled(list.map((t) => t.close()));
    return { running: false, activeSessions: 0 };
  }

  isBuiltinRunning(): boolean {
    return this.builtinRunning;
  }

  async handleBuiltinRequest(
    sessionId: string | undefined,
    req: IncomingMessage,
    res: ServerResponse,
    body: unknown
  ): Promise<void> {
    if (sessionId && !this.transports.has(sessionId)) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          jsonrpc: '2.0',
          error: { code: -32001, message: 'MCP session not found; please re-initialize.' },
          id: null,
        })
      );
      return;
    }
    let transport = sessionId ? this.transports.get(sessionId) : undefined;
    if (!transport) {
      const [{ StreamableHTTPServerTransport }, { createDevForgeMcpServer }] =
        await Promise.all([
          import('@modelcontextprotocol/sdk/server/streamableHttp.js'),
          import('../devForgeMcpServer.js'),
        ]);
      transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => randomUUID(),
        onsessioninitialized: (sid) => {
          if (transport) this.transports.set(sid, transport);
        },
      });
      transport.onclose = () => {
        const sid = transport?.sessionId;
        if (sid) this.transports.delete(sid);
      };
      const mcpServer = createDevForgeMcpServer();
      await mcpServer.connect(transport);
    }
    await transport.handleRequest(req, res, body);
  }
}

export const mcpService = new McpService();
