import { randomUUID } from 'node:crypto';
import type {
  AuthConfig,
  CollectionFolder,
  ExecuteRequestPayload,
  ExecuteResponsePayload,
  HistoryEntry,
  HttpRequestItem,
  TestAssertionResult,
} from '../../shared/types.js';
import { pushConsoleLog } from '../consoleLog.js';
import { executeHttpRequest } from '../httpRunner.js';
import {
  ExecutionPipeline,
  type ProjectExecutionContext,
  resolveProjectContext,
} from '../pipelines/index.js';
import { validateJsonSchema } from '../schemaValidator.js';
import { runScriptAsync } from '../scriptRunner.js';
import { projectService } from './ProjectService.js';

interface HttpExecutionContext extends ProjectExecutionContext {
  payload: ExecuteRequestPayload;
  preLogs: string[];
  postLogs: string[];
  preUpdates: Record<string, string>;
  postUpdates: Record<string, string>;
  postTests: TestAssertionResult[];
  effectiveRequest?: HttpRequestItem;
  inheritedAuth?: AuthConfig;
  response?: ExecuteResponsePayload;
  history?: HistoryEntry[];
}

export class HttpStudioService {
  async executeRequest(
    payload: ExecuteRequestPayload
  ): Promise<{ response: ExecuteResponsePayload; history: HistoryEntry[] }> {
    const ctx: HttpExecutionContext = {
      folderPath: payload.projectFolderPath,
      collectionId: payload.collectionId,
      payload,
      preLogs: [],
      postLogs: [],
      preUpdates: {},
      postUpdates: {},
      postTests: [],
    };

    const pipeline = new ExecutionPipeline<HttpExecutionContext>()
      .use('resolve-context', async (c) => {
        await resolveProjectContext(c);
      })
      .use('pre-request-scripts', async (c) => {
        for (const script of [
          c.project!.preRequestScript,
          c.collection?.preRequestScript,
          c.payload.request.preRequestScript,
        ]) {
          const resPre = await runScriptAsync({
            code: script,
            phase: 'pre',
            vars: c.vars!,
            request: c.payload.request,
          });
          Object.assign(c.vars!, resPre.envUpdates);
          Object.assign(c.preUpdates, resPre.envUpdates);
          c.preLogs.push(...resPre.logs);
        }
      })
      .use('merge-headers-and-auth', (c) => {
        const folderChain: CollectionFolder[] = [];
        if (c.collection) {
          const walkChain = (folders: CollectionFolder[]): boolean => {
            for (const f of folders) {
              if (f.requests.some((r) => r.id === c.payload.request.id)) {
                folderChain.push(f);
                return true;
              }
              if (walkChain(f.folders)) {
                folderChain.unshift(f);
                return true;
              }
            }
            return false;
          };
          walkChain(c.collection.folders);
        }
        const folderHeaders = folderChain.flatMap((f) => f.headers ?? []);
        c.effectiveRequest = {
          ...c.payload.request,
          headers: [
            ...(c.project!.headers ?? []),
            ...(c.collection?.headers ?? []),
            ...folderHeaders,
            ...(c.payload.request.headers ?? []),
          ],
        };
        const folderChainAuth = [...folderChain]
          .reverse()
          .find((f) => f.auth && f.auth.type !== 'inherit')?.auth;

        c.inheritedAuth =
          c.payload.folderAuth && c.payload.folderAuth.type !== 'inherit'
            ? c.payload.folderAuth
            : folderChainAuth
              ? folderChainAuth
              : c.collection?.auth && c.collection.auth.type !== 'inherit'
                ? c.collection.auth
                : c.project!.auth;
      })
      .use('execute-http', async (c) => {
        c.response = await executeHttpRequest(
          c.effectiveRequest!,
          c.vars!,
          c.project!.settings,
          c.inheritedAuth,
          c.config!.settings,
          c.project!.folderPath
        );
      })
      .use('post-response-scripts', async (c) => {
        for (const script of [
          c.project!.postResponseScript,
          c.collection?.postResponseScript,
          c.payload.request.postResponseScript,
        ]) {
          const resPost = await runScriptAsync({
            code: script,
            phase: 'post',
            vars: c.vars!,
            request: c.effectiveRequest!,
            response: c.response!,
          });
          Object.assign(c.vars!, resPost.envUpdates);
          Object.assign(c.postUpdates, resPost.envUpdates);
          c.postLogs.push(...resPost.logs);
          c.postTests.push(...resPost.tests);
          if (resPost.visualizerHtml) {
            c.response!.visualizerHtml = resPost.visualizerHtml;
          }
        }

        const allEnvUpdates = { ...c.preUpdates, ...c.postUpdates };
        if (c.activeEnv && Object.keys(allEnvUpdates).length > 0) {
          const updatedVars = [...c.activeEnv.variables];
          for (const [k, v] of Object.entries(allEnvUpdates)) {
            const idx = updatedVars.findIndex((item) => item.key === k);
            if (idx >= 0) {
              updatedVars[idx] = { ...updatedVars[idx], value: v, enabled: true };
            } else {
              updatedVars.push({ id: randomUUID(), key: k, value: v, enabled: true });
            }
          }
          await projectService.saveEnvironment(c.project!.folderPath, {
            ...c.activeEnv,
            variables: updatedVars,
          });
        }
        if (Object.keys(allEnvUpdates).length > 0) {
          c.response!.envUpdates = allEnvUpdates;
        }
      })
      .use('validate-schema', (c) => {
        const req = c.effectiveRequest!;
        const res = c.response!;
        if (req.responseSchema?.trim() && res.body.trim()) {
          try {
            const schemaObj = JSON.parse(req.responseSchema) as Record<string, unknown>;
            const dataObj = JSON.parse(res.body);
            const schemaErrors = validateJsonSchema(dataObj, schemaObj);
            res.schemaErrors = schemaErrors;
            c.postTests.push({
              name: 'Response matches JSON Schema',
              passed: schemaErrors.length === 0,
              error: schemaErrors.length > 0 ? schemaErrors.slice(0, 3).join('; ') : undefined,
            });
          } catch (err) {
            const msg =
              err instanceof Error ? err.message : 'Invalid JSON for schema validation';
            res.schemaErrors = [msg];
            c.postTests.push({
              name: 'Response matches JSON Schema',
              passed: false,
              error: msg,
            });
          }
        }
        res.testResults = c.postTests;
        res.scriptLogs = [...c.preLogs, ...c.postLogs];
      })
      .use('persist-history', async (c) => {
        const res = c.response!;
        const httpDetail =
          res.error ||
          (!res.ok
            ? `${res.status} ${res.statusText}${res.body ? ` — ${res.body.slice(0, 300)}` : ''}`
            : undefined);

        pushConsoleLog(
          'http',
          res.ok ? 'info' : 'error',
          `${c.payload.request.method} ${res.resolvedUrl} → ${res.status || 'ERR'} (${res.durationMs}ms)`,
          httpDetail
        );
        for (const line of res.scriptLogs ?? []) {
          pushConsoleLog('script', 'info', line);
        }

        c.history = await projectService.appendHistory(
          c.project!.folderPath,
          {
            id: randomUUID(),
            timestamp: new Date().toISOString(),
            method: c.payload.request.method,
            url: c.payload.request.url,
            resolvedUrl: res.resolvedUrl,
            status: res.status,
            statusText: res.statusText,
            durationMs: res.durationMs,
            sizeBytes: res.sizeBytes,
            requestSnapshot: c.payload.request,
          },
          c.config!.settings?.historyLimit
        );
      });

    await pipeline.execute(ctx);
    return { response: ctx.response!, history: ctx.history! };
  }
}

export const httpStudioService = new HttpStudioService();
