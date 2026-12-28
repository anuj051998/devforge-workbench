import { randomUUID } from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import * as z from 'zod';
import type {
  ApiFlow,
  Collection,
  CollectionFolder,
  FlowStep,
  HttpMethod,
  HttpRequestItem,
  MockRouteConfig,
} from '../shared/types.js';
import { runCollection } from './collectionRunner.js';
import { resolveEffectiveRequest } from './requestInheritance.js';
import { checkContractDrift } from './controllers/contractGuardService.js';
import {
  buildAutoWiredFlowFromTraffic,
  generateSequenceDiagram,
} from './controllers/sequenceGeneratorService.js';
import { runShadowReplay } from './controllers/shadowReplayService.js';
import { queryJsonData } from './controllers/workbenchService.js';
import { runApiFlow } from './flowRunner.js';
import { executeHttpRequest } from './httpRunner.js';
import { parseCurlCommand, parseOpenApiSpec } from './importers.js';
import { runLoadTest } from './loadTester.js';
import { startMockServer, stopMockServer } from './mockServer.js';
import { exportCollectionAsOpenApi } from './openApiExporter.js';
import {
  getProxyStatus,
  startProxyCapture,
  stopProxyCapture,
} from './proxyCapture.js';
import { validateJsonSchema } from './schemaValidator.js';
import { runScriptAsync } from './scriptRunner.js';
import {
  deleteCollection,
  ensureProjectFolder,
  getActiveOrDefaultProject,
  getFlows,
  getGlobalConfig,
  saveCollection,
  saveEnvironment,
  saveFlows,
} from './storage.js';
import { buildVariableMap } from './variables.js';

function okText(data: unknown) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }],
  };
}

async function resolveProject(folderPath?: string) {
  const config = await getGlobalConfig();
  const project = folderPath
    ? await ensureProjectFolder(folderPath)
    : await getActiveOrDefaultProject();
  const activeEnv = project.environments.find(
    (e) => e.id === project.activeEnvironmentId
  );
  return { config, project, activeEnv };
}

export function createDevForgeMcpServer(): McpServer {
  const server = new McpServer({
    name: 'DevForgeWorkbench MCP Server',
    version: '0.1.0',
  });

  // 1. Project & Workspace Tools
  server.registerTool(
    'get_workspace',
    {
      description:
        'Inspect the active DevForgeWorkbench project (collections, requests, environments, and folder path).',
      inputSchema: {
        folderPath: z.string().optional().describe('Optional project folder path'),
      },
    },
    async ({ folderPath }) => {
      const { project } = await resolveProject(folderPath);
      return okText({
        id: project.id,
        name: project.name,
        folderPath: project.folderPath,
        activeEnvironmentId: project.activeEnvironmentId,
        environments: project.environments.map((e) => ({
          id: e.id,
          name: e.name,
          variableCount: e.variables.length,
        })),
        collections: project.collections.map((c) => ({
          id: c.id,
          name: c.name,
          requestCount: c.requests.length,
          folderCount: c.folders.length,
          requests: c.requests.map((r) => ({
            id: r.id,
            name: r.name,
            method: r.method,
            url: r.url,
          })),
        })),
      });
    }
  );

  // 2. Collections & Requests
  server.registerTool(
    'create_collection',
    {
      description: 'Create a new HTTP collection in the DevForgeWorkbench workspace.',
      inputSchema: {
        name: z.string().describe('Collection name'),
        description: z.string().optional(),
        folderPath: z.string().optional(),
      },
    },
    async ({ name, description, folderPath }) => {
      const { project } = await resolveProject(folderPath);
      const col: Collection = {
        id: randomUUID(),
        name,
        description,
        variables: [],
        folders: [],
        requests: [],
      };
      await saveCollection(project.folderPath, col);
      return okText({ created: true, collection: col });
    }
  );

  server.registerTool(
    'delete_collection',
    {
      description: 'Delete a collection by ID.',
      inputSchema: {
        collectionId: z.string(),
        folderPath: z.string().optional(),
      },
    },
    async ({ collectionId, folderPath }) => {
      const { project } = await resolveProject(folderPath);
      await deleteCollection(project.folderPath, collectionId);
      return okText({ deleted: true, collectionId });
    }
  );

  server.registerTool(
    'create_request',
    {
      description:
        'Create an HTTP request with optional headers, query params, JSON body, pm.test post-response script, and JSON Schema contract.',
      inputSchema: {
        collectionId: z.string().describe('Target collection ID'),
        name: z.string().describe('Request name'),
        method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']),
        url: z.string().describe('Request URL (supports {{vars}} and {{$guid}} mocks)'),
        headers: z
          .array(z.object({ key: z.string(), value: z.string() }))
          .optional(),
        params: z
          .array(z.object({ key: z.string(), value: z.string() }))
          .optional(),
        jsonBody: z.string().optional().describe('Raw JSON body string'),
        preRequestScript: z.string().optional(),
        postResponseScript: z
          .string()
          .optional()
          .describe('JavaScript using pm.test(...) / pm.expect(...)'),
        responseSchema: z
          .string()
          .optional()
          .describe('JSON Schema string for automatic contract validation'),
        folderPath: z.string().optional(),
      },
    },
    async (args) => {
      const { project } = await resolveProject(args.folderPath);
      const col = project.collections.find((c) => c.id === args.collectionId);
      if (!col) throw new Error(`Collection ${args.collectionId} not found`);

      const reqItem: HttpRequestItem = {
        id: randomUUID(),
        kind: 'http',
        name: args.name,
        method: args.method as HttpMethod,
        url: args.url,
        params: (args.params ?? []).map((p) => ({
          id: randomUUID(),
          key: p.key,
          value: p.value,
          enabled: true,
        })),
        pathParams: [],
        headers: (args.headers ?? []).map((h) => ({
          id: randomUUID(),
          key: h.key,
          value: h.value,
          enabled: true,
        })),
        auth: { type: 'inherit' },
        body: args.jsonBody
          ? { mode: 'json', raw: args.jsonBody }
          : { mode: 'none' },
        preRequestScript: args.preRequestScript,
        postResponseScript: args.postResponseScript,
        responseSchema: args.responseSchema,
      };

      const updated: Collection = {
        ...col,
        requests: [...col.requests, reqItem],
      };
      await saveCollection(project.folderPath, updated);
      return okText({ created: true, request: reqItem });
    }
  );

  // 3. Execution & Testing
  server.registerTool(
    'execute_http_request',
    {
      description:
        'Execute a saved request by collectionId + requestId OR an ad-hoc HTTP request, including pre/post pm.test scripts and JSON Schema validation.',
      inputSchema: {
        collectionId: z.string().optional(),
        requestId: z.string().optional(),
        method: z
          .enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'])
          .optional(),
        url: z.string().optional(),
        jsonBody: z.string().optional(),
        postResponseScript: z.string().optional(),
        responseSchema: z.string().optional(),
        folderPath: z.string().optional(),
      },
    },
    async (args) => {
      const { config, project, activeEnv } = await resolveProject(args.folderPath);
      let targetCol = args.collectionId
        ? project.collections.find((c) => c.id === args.collectionId)
        : undefined;
      let reqItem: HttpRequestItem | undefined;

      if (targetCol && args.requestId) {
        const findInFolders = (folders: CollectionFolder[]): HttpRequestItem | undefined => {
          for (const f of folders) {
            const direct = f.requests.find((r) => r.id === args.requestId);
            if (direct) return direct;
            const nested = findInFolders(f.folders);
            if (nested) return nested;
          }
          return undefined;
        };
        reqItem =
          targetCol.requests.find((r) => r.id === args.requestId) ??
          findInFolders(targetCol.folders);
        if (!reqItem) {
          throw new Error('Request not found');
        }
      }
      if (!reqItem) {
        if (args.collectionId && args.requestId) {
          throw new Error('Request not found');
        }
        if (!args.url) {
          throw new Error('Provide either (collectionId + requestId) or url');
        }
        reqItem = {
          id: randomUUID(),
          kind: 'http',
          name: 'MCP Ad-hoc Request',
          method: (args.method ?? 'GET') as HttpMethod,
          url: args.url,
          params: [],
          pathParams: [],
          headers: [],
          auth: { type: 'none' },
          body: args.jsonBody ? { mode: 'json', raw: args.jsonBody } : { mode: 'none' },
          postResponseScript: args.postResponseScript,
          responseSchema: args.responseSchema,
        };
      }

      const colEnv = targetCol?.environments?.find(
        (e) => e.id === targetCol.activeEnvironmentId
      );
      const vars = buildVariableMap(
        config.globalVariables,
        [...(project.variables ?? []), ...(activeEnv?.variables ?? [])],
        [...(targetCol?.variables ?? []), ...(colEnv?.variables ?? [])]
      );
      const resolved = resolveEffectiveRequest({
        project,
        collection: targetCol,
        request: reqItem,
      });

      const allPreLogs: string[] = [];
      for (const script of resolved.preRequestScripts) {
        const pre = await runScriptAsync({
          code: script,
          phase: 'pre',
          vars,
          request: resolved.effectiveRequest,
        });
        Object.assign(vars, pre.envUpdates);
        allPreLogs.push(...pre.logs);
      }

      const res = await executeHttpRequest(
        resolved.effectiveRequest,
        vars,
        project.settings,
        resolved.inheritedAuth,
        config.settings,
        project.folderPath
      );

      const allPostLogs: string[] = [];
      const tests: Array<{ name: string; passed: boolean; error?: string }> = [];
      for (const script of resolved.postResponseScripts) {
        const post = await runScriptAsync({
          code: script,
          phase: 'post',
          vars,
          request: resolved.effectiveRequest,
          response: res,
        });
        Object.assign(vars, post.envUpdates);
        allPostLogs.push(...post.logs);
        tests.push(...post.tests);
      }

      if (reqItem.responseSchema?.trim() && res.body.trim()) {
        try {
          const schemaObj = JSON.parse(reqItem.responseSchema) as Record<string, unknown>;
          const dataObj = JSON.parse(res.body);
          const errs = validateJsonSchema(dataObj, schemaObj);
          res.schemaErrors = errs;
          tests.push({
            name: 'Response matches JSON Schema',
            passed: errs.length === 0,
            error: errs.length > 0 ? errs.slice(0, 3).join('; ') : undefined,
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Schema check failed';
          res.schemaErrors = [msg];
          tests.push({ name: 'Response matches JSON Schema', passed: false, error: msg });
        }
      }

      res.testResults = tests;
      res.scriptLogs = [...allPreLogs, ...allPostLogs];
      return okText(res);
    }
  );

  server.registerTool(
    'run_collection',
    {
      description:
        'Run an entire DevForgeWorkbench collection (or folder) and return pass/fail test counts and per-request timings.',
      inputSchema: {
        collectionId: z.string(),
        folderId: z.string().optional(),
        iterations: z.number().min(1).max(50).optional(),
        folderPath: z.string().optional(),
      },
    },
    async ({ collectionId, folderId, iterations, folderPath }) => {
      const { config, project, activeEnv } = await resolveProject(folderPath);
      const col = project.collections.find((c) => c.id === collectionId);
      if (!col) throw new Error(`Collection ${collectionId} not found`);
      const vars = buildVariableMap(
        config.globalVariables,
        activeEnv?.variables ?? [],
        col.variables ?? []
      );
      const result = await runCollection({
        collection: col,
        project,
        folderId,
        vars,
        settings: project.settings,
        iterations,
      });
      return okText(result);
    }
  );

  // 4. API Flows
  server.registerTool(
    'list_flows',
    {
      description: 'List all saved API Flows in the active project.',
      inputSchema: {
        folderPath: z.string().optional(),
      },
    },
    async ({ folderPath }) => {
      const { project } = await resolveProject(folderPath);
      const flows = await getFlows(project.folderPath);
      return okText({ flows });
    }
  );

  const flowStepSchema: z.ZodType<Record<string, unknown>> = z.lazy(() =>
    z.object({
      name: z.string(),
      kind: z
        .enum(['request', 'delay', 'loop', 'parallel', 'condition'])
        .optional(),
      method: z
        .enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'])
        .optional(),
      url: z.string().optional(),
      jsonBody: z.string().optional(),
      postResponseScript: z.string().optional(),
      delayMs: z.number().optional(),
      loopCount: z.number().optional(),
      loopOverVar: z.string().optional(),
      conditionExpr: z.string().optional(),
      extractions: z
        .array(
          z.object({
            varName: z.string(),
            source: z.enum(['body', 'header', 'status']),
            path: z.string(),
          })
        )
        .optional(),
      branches: z.array(flowStepSchema).optional(),
      children: z.array(flowStepSchema).optional(),
      thenSteps: z.array(flowStepSchema).optional(),
      elseSteps: z.array(flowStepSchema).optional(),
    })
  );

  server.registerTool(
    'create_flow',
    {
      description:
        'Create a multi-step API Flow (supports request, delay, loop, parallel, and condition steps with nested branches/children/thenSteps/elseSteps and variable extractions).',
      inputSchema: {
        name: z.string(),
        description: z.string().optional(),
        steps: z.array(flowStepSchema),
        folderPath: z.string().optional(),
      },
    },
    async ({ name, description, steps, folderPath }) => {
      const { project } = await resolveProject(folderPath);
      const existing = await getFlows(project.folderPath);
      const mapStep = (raw: Record<string, unknown>): FlowStep => {
        const extractions = Array.isArray(raw.extractions)
          ? (
            raw.extractions as Array<{
              varName: string;
              source: 'body' | 'header' | 'status';
              path: string;
            }>
          ).map((ex) => ({
            id: randomUUID(),
            varName: ex.varName,
            source: ex.source,
            path: ex.path,
          }))
          : [];
        return {
          id: randomUUID(),
          kind: (raw.kind as FlowStep['kind']) ?? 'request',
          name: String(raw.name ?? 'Step'),
          delayMs: typeof raw.delayMs === 'number' ? raw.delayMs : undefined,
          loopCount: typeof raw.loopCount === 'number' ? raw.loopCount : undefined,
          loopOverVar: typeof raw.loopOverVar === 'string' ? raw.loopOverVar : undefined,
          conditionExpr: typeof raw.conditionExpr === 'string' ? raw.conditionExpr : undefined,
          stopOnError: true,
          extractions,
          branches: Array.isArray(raw.branches)
            ? (raw.branches as Record<string, unknown>[]).map(mapStep)
            : undefined,
          children: Array.isArray(raw.children)
            ? (raw.children as Record<string, unknown>[]).map(mapStep)
            : undefined,
          thenSteps: Array.isArray(raw.thenSteps)
            ? (raw.thenSteps as Record<string, unknown>[]).map(mapStep)
            : undefined,
          elseSteps: Array.isArray(raw.elseSteps)
            ? (raw.elseSteps as Record<string, unknown>[]).map(mapStep)
            : undefined,
          request: {
            id: randomUUID(),
            kind: 'http',
            name: String(raw.name ?? 'Step'),
            method: (raw.method as HttpMethod) ?? 'GET',
            url: String(raw.url ?? ''),
            params: [],
            pathParams: [],
            headers: [],
            auth: { type: 'none' },
            body:
              typeof raw.jsonBody === 'string'
                ? { mode: 'json', raw: raw.jsonBody }
                : { mode: 'none' },
            postResponseScript:
              typeof raw.postResponseScript === 'string' ? raw.postResponseScript : undefined,
          },
        };
      };
      const mappedSteps: FlowStep[] = steps.map(mapStep);
      const flow: ApiFlow = {
        id: randomUUID(),
        name,
        description,
        steps: mappedSteps,
      };
      await saveFlows(project.folderPath, [...existing, flow]);
      return okText({ created: true, flow });
    }
  );

  server.registerTool(
    'run_flow',
    {
      description: 'Execute a saved API Flow by flowId and return step-by-step results.',
      inputSchema: {
        flowId: z.string(),
        folderPath: z.string().optional(),
      },
    },
    async ({ flowId, folderPath }) => {
      const { config, project, activeEnv } = await resolveProject(folderPath);
      const flows = await getFlows(project.folderPath);
      const flow = flows.find((f) => f.id === flowId);
      if (!flow) throw new Error(`Flow ${flowId} not found`);
      const vars = buildVariableMap(config.globalVariables, activeEnv?.variables ?? []);
      const result = await runApiFlow({ flow, vars, settings: project.settings });
      return okText(result);
    }
  );

  // 5. Environments & Variables
  server.registerTool(
    'set_environment_variable',
    {
      description: 'Set or update a variable in the active (or specified) environment.',
      inputSchema: {
        key: z.string(),
        value: z.string(),
        environmentId: z.string().optional(),
        folderPath: z.string().optional(),
      },
    },
    async ({ key, value, environmentId, folderPath }) => {
      const { project, activeEnv } = await resolveProject(folderPath);
      const targetEnv = environmentId
        ? project.environments.find((e) => e.id === environmentId)
        : activeEnv ?? project.environments[0];
      if (!targetEnv) throw new Error('No environment found in project');

      const nextVars = [...targetEnv.variables];
      const idx = nextVars.findIndex((v) => v.key === key);
      if (idx >= 0) nextVars[idx] = { ...nextVars[idx], value, enabled: true };
      else nextVars.push({ id: randomUUID(), key, value, enabled: true });

      const saved = await saveEnvironment(project.folderPath, {
        ...targetEnv,
        variables: nextVars,
      });
      return okText({ updated: true, environment: saved });
    }
  );

  // 6. Importers & OpenAPI Export
  server.registerTool(
    'import_curl',
    {
      description: 'Parse a cURL command and optionally save it into a collection.',
      inputSchema: {
        curlCommand: z.string(),
        collectionId: z.string().optional(),
        folderPath: z.string().optional(),
      },
    },
    async ({ curlCommand, collectionId, folderPath }) => {
      const reqItem = parseCurlCommand(curlCommand);
      if (collectionId) {
        const { project } = await resolveProject(folderPath);
        const col = project.collections.find((c) => c.id === collectionId);
        if (!col) throw new Error(`Collection ${collectionId} not found`);
        await saveCollection(project.folderPath, {
          ...col,
          requests: [...col.requests, reqItem],
        });
      }
      return okText({ request: reqItem });
    }
  );

  server.registerTool(
    'import_openapi',
    {
      description: 'Import an OpenAPI / Swagger JSON/YAML spec into a new collection.',
      inputSchema: {
        specText: z.string(),
        folderPath: z.string().optional(),
      },
    },
    async ({ specText, folderPath }) => {
      const { project } = await resolveProject(folderPath);
      const col = parseOpenApiSpec(specText);
      await saveCollection(project.folderPath, col);
      return okText({ imported: true, collection: col });
    }
  );

  server.registerTool(
    'export_openapi',
    {
      description: 'Export a DevForgeWorkbench collection as an OpenAPI 3.0.3 JSON specification.',
      inputSchema: {
        collectionId: z.string(),
        folderPath: z.string().optional(),
      },
    },
    async ({ collectionId, folderPath }) => {
      const { project } = await resolveProject(folderPath);
      const col = project.collections.find((c) => c.id === collectionId);
      if (!col) throw new Error(`Collection ${collectionId} not found`);
      return okText(exportCollectionAsOpenApi(col));
    }
  );

  // 7. Mock Server & Load Testing
  server.registerTool(
    'configure_mock_route',
    {
      description:
        'Add or update a mock route with method, path, status, responseBody, and optional JS validationScript, then optionally start the mock server.',
      inputSchema: {
        collectionId: z.string(),
        method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS', '*']),
        path: z.string(),
        status: z.number().optional(),
        responseBody: z.string(),
        validationScript: z.string().optional(),
        startServer: z.boolean().optional(),
        port: z.number().optional(),
        folderPath: z.string().optional(),
      },
    },
    async (args) => {
      const { project } = await resolveProject(args.folderPath);
      const col = project.collections.find((c) => c.id === args.collectionId);
      if (!col) throw new Error(`Collection ${args.collectionId} not found`);

      const route: MockRouteConfig = {
        id: randomUUID(),
        enabled: true,
        name: `${args.method} ${args.path}`,
        method: args.method,
        path: args.path,
        status: args.status ?? 200,
        headers: [{ id: randomUUID(), key: 'Content-Type', value: 'application/json', enabled: true }],
        responseBody: args.responseBody,
        validationScript: args.validationScript,
      };
      const updated: Collection = {
        ...col,
        mockRoutes: [...(col.mockRoutes ?? []), route],
      };
      await saveCollection(project.folderPath, updated);
      let serverStatus = null;
      if (args.startServer) {
        serverStatus = await startMockServer(updated, args.port ?? 4311);
      }
      return okText({ route, serverStatus });
    }
  );

  server.registerTool(
    'stop_mock_server',
    {
      description: 'Stop the running DevForgeWorkbench mock server.',
      inputSchema: {},
    },
    async () => {
      await stopMockServer();
      return okText({ stopped: true });
    }
  );

  server.registerTool(
    'run_load_test',
    {
      description: 'Run a concurrent HTTP load test against a URL and return RPS and latency percentiles.',
      inputSchema: {
        url: z.string(),
        method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']).optional(),
        concurrency: z.number().min(1).max(50).optional(),
        totalRequests: z.number().min(1).max(2000).optional(),
        folderPath: z.string().optional(),
      },
    },
    async ({ url, method, concurrency, totalRequests, folderPath }) => {
      const { config, project, activeEnv } = await resolveProject(folderPath);
      const vars = buildVariableMap(config.globalVariables, activeEnv?.variables ?? []);
      const reqItem: HttpRequestItem = {
        id: randomUUID(),
        kind: 'http',
        name: 'MCP Load Test',
        method: (method ?? 'GET') as HttpMethod,
        url,
        params: [],
        pathParams: [],
        headers: [],
        auth: { type: 'none' },
        body: { mode: 'none' },
      };
      const result = await runLoadTest({
        request: reqItem,
        vars,
        settings: project.settings,
        concurrency: concurrency ?? 5,
        totalRequests: totalRequests ?? 25,
      });
      return okText(result);
    }
  );

  server.registerTool(
    'run_shadow_replay',
    {
      description: 'Replay requests against two base URLs concurrently and diff responses for parity/drift/breaking changes',
      inputSchema: {
        baseUrlA: z.string(),
        baseUrlB: z.string(),
        ignoreFields: z.array(z.string()).optional(),
        requests: z.array(
          z.object({
            id: z.string().optional(),
            name: z.string().optional(),
            method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']).default('GET'),
            urlOrPath: z.string(),
            body: z.string().optional(),
          })
        ),
      },
    },
    async ({ baseUrlA, baseUrlB, ignoreFields, requests }) => {
      const result = await runShadowReplay({
        baseUrlA,
        baseUrlB,
        ignoreFields,
        requests: requests.map((r, i) => ({
          id: r.id ?? `req-${i}`,
          name: r.name ?? `${r.method} ${r.urlOrPath}`,
          method: r.method,
          urlOrPath: r.urlOrPath,
          body: r.body,
        })),
      });
      return okText(result);
    }
  );

  server.registerTool(
    'check_contract_drift',
    {
      description: 'Check target JSON or live URL against a baseline JSON schema for breaking changes',
      inputSchema: {
        baselineJson: z.string(),
        baselineStatus: z.number().optional(),
        targetJson: z.string().optional(),
        targetUrl: z.string().optional(),
        method: z.string().optional(),
      },
    },
    async (args) => okText(await checkContractDrift(args))
  );

  server.registerTool(
    'query_json',
    {
      description: 'Query JSON payloads using SQL-over-JSON (table data + auto child tables) or JSONPath',
      inputSchema: {
        jsonText: z.string(),
        mode: z.enum(['sql', 'jsonpath']).default('sql'),
        queryExpr: z.string(),
      },
    },
    async ({ jsonText, mode, queryExpr }) =>
      okText(queryJsonData(jsonText, mode, queryExpr))
  );

  server.registerTool(
    'generate_sequence_diagram',
    {
      description: 'Generate a Mermaid sequenceDiagram from captured or provided HTTP traffic items',
      inputSchema: {
        groupBy: z.enum(['host', 'prefix']).optional(),
        clientLabel: z.string().optional(),
        items: z
          .array(
            z.object({
              id: z.string().optional(),
              method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']),
              url: z.string(),
              status: z.number(),
              durationMs: z.number().default(0),
            })
          )
          .optional(),
      },
    },
    async ({ groupBy, clientLabel, items }) => {
      const sourceItems =
        items && items.length > 0
          ? items.map((x, i) => ({ ...x, id: x.id ?? `item-${i}` }))
          : [...getProxyStatus().entries].reverse();
      return okText(
        generateSequenceDiagram({ items: sourceItems, groupBy, clientLabel })
      );
    }
  );

  server.registerTool(
    'traffic_to_flow',
    {
      description: 'Convert captured proxy or provided HTTP traffic into an auto-wired ApiFlow and save to project',
      inputSchema: {
        flowName: z.string().optional(),
        folderPath: z.string().optional(),
        saveToProject: z.boolean().optional(),
        items: z
          .array(
            z.object({
              id: z.string().optional(),
              method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']),
              url: z.string(),
              status: z.number().default(200),
              durationMs: z.number().default(0),
              requestBody: z.string().optional(),
              responseBody: z.string().optional(),
            })
          )
          .optional(),
      },
    },
    async ({ flowName, folderPath, saveToProject, items }) => {
      const sourceItems =
        items && items.length > 0
          ? items.map((x, i) => ({ ...x, id: x.id ?? `item-${i}` }))
          : [...getProxyStatus().entries].reverse();
      const flow = buildAutoWiredFlowFromTraffic(sourceItems, flowName);
      if (saveToProject) {
        const { project } = await resolveProject(folderPath);
        const existing = await getFlows(project.folderPath);
        await saveFlows(project.folderPath, [...existing, flow]);
      }
      return okText({ flow });
    }
  );

  server.registerTool(
    'start_proxy_capture',
    {
      description: 'Start the local HTTP capture & chaos proxy on a localhost port',
      inputSchema: { port: z.number().optional() },
    },
    async ({ port }) => okText(await startProxyCapture(port ?? 8888))
  );

  server.registerTool(
    'stop_proxy_capture',
    {
      description: 'Stop the local HTTP capture proxy and return captured entries',
      inputSchema: {},
    },
    async () => okText(await stopProxyCapture())
  );

  return server;
}
