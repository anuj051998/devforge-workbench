import type {
  AppSettings,
  AuthConfig,
  HttpRequestItem,
  ProjectSettings,
} from '../shared/types.js';
import { executeHttpRequest } from './httpRunner.js';

export interface RaceBarrierResult {
  total: number;
  durationMs: number;
  statusCounts: Record<string, number>;
  uniqueBodiesCount: number;
  multipleSuccesses: boolean;
  results: Array<{
    index: number;
    status: number;
    durationMs: number;
    bodySnippet: string;
  }>;
}

export interface FuzzProbeResult {
  name: string;
  category: 'auth' | 'boundary' | 'injection' | 'malformed';
  status: number;
  durationMs: number;
  severity: 'ok' | 'warn' | 'critical';
  finding: string;
}

export async function runRaceBarrierTest(options: {
  request: HttpRequestItem;
  vars: Record<string, string>;
  settings: ProjectSettings;
  inheritedAuth?: AuthConfig;
  appSettings?: AppSettings;
  folderPath?: string;
  concurrency?: number;
}): Promise<RaceBarrierResult> {
  const count = Math.min(50, Math.max(2, options.concurrency ?? 10));
  const startedAt = Date.now();

  const tasks = Array.from({ length: count }, (_, idx) =>
    executeHttpRequest(
      structuredClone(options.request),
      options.vars,
      options.settings,
      options.inheritedAuth,
      options.appSettings,
      options.folderPath
    ).then((res) => ({
      index: idx + 1,
      status: res.status,
      durationMs: res.durationMs,
      bodySnippet: res.body.slice(0, 140),
      fullBody: res.body,
    }))
  );

  const settled = await Promise.all(tasks);
  const statusCounts: Record<string, number> = {};
  const uniqueBodies = new Set<string>();
  let successCount = 0;

  for (const r of settled) {
    const k = String(r.status || 'ERR');
    statusCounts[k] = (statusCounts[k] ?? 0) + 1;
    uniqueBodies.add(r.fullBody);
    if (r.status >= 200 && r.status < 300) successCount++;
  }

  return {
    total: count,
    durationMs: Date.now() - startedAt,
    statusCounts,
    uniqueBodiesCount: uniqueBodies.size,
    multipleSuccesses: successCount > 1,
    results: settled.map(({ fullBody: _fb, ...rest }) => rest),
  };
}

export async function runSecurityFuzzProbe(options: {
  request: HttpRequestItem;
  vars: Record<string, string>;
  settings: ProjectSettings;
  inheritedAuth?: AuthConfig;
  appSettings?: AppSettings;
  folderPath?: string;
}): Promise<{ probes: FuzzProbeResult[] }> {
  const probes: FuzzProbeResult[] = [];

  const runVariant = async (
    name: string,
    category: FuzzProbeResult['category'],
    mutated: HttpRequestItem,
    authOverride?: AuthConfig
  ) => {
    const res = await executeHttpRequest(
      mutated,
      options.vars,
      options.settings,
      authOverride,
      options.appSettings,
      options.folderPath
    );

    const leakPattern = /(sql|syntaxerror|traceback|exception|stack|at\s+\w+\s+\()/i;
    const hasLeak = leakPattern.test(res.body);

    let severity: FuzzProbeResult['severity'] = 'ok';
    let finding = `Handled with HTTP ${res.status}`;

    if (category === 'auth' && res.status >= 200 && res.status < 300) {
      severity = 'critical';
      finding = `Returned ${res.status} OK without authentication`;
    } else if (res.status >= 500) {
      severity = hasLeak ? 'critical' : 'warn';
      finding = hasLeak
        ? `HTTP ${res.status} with potential stack/SQL leak`
        : `Unhandled server error HTTP ${res.status}`;
    } else if (hasLeak) {
      severity = 'warn';
      finding = `Response (${res.status}) contains error/stack keywords`;
    }

    probes.push({
      name,
      category,
      status: res.status,
      durationMs: res.durationMs,
      severity,
      finding,
    });
  };

  // 1. Auth Stripped Probe
  const noAuthReq = structuredClone(options.request);
  noAuthReq.auth = { type: 'none' };
  noAuthReq.headers = noAuthReq.headers.filter(
    (h) => !/^(authorization|x-api-key|cookie)$/i.test(h.key.trim())
  );
  await runVariant('Strip Auth & API Key Headers', 'auth', noAuthReq, { type: 'none' });

  // 2. JSON Body Probes
  if (options.request.body.mode === 'json' && options.request.body.raw?.trim()) {
    const malformed = structuredClone(options.request);
    malformed.body = { mode: 'json', raw: '{"__malformed": ' };
    await runVariant(
      'Malformed JSON Syntax',
      'malformed',
      malformed,
      options.inheritedAuth
    );

    try {
      const parsed = JSON.parse(options.request.body.raw) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const keys = Object.keys(parsed).slice(0, 4);
        for (const key of keys) {
          const nullMut = structuredClone(options.request);
          nullMut.body = {
            mode: 'json',
            raw: JSON.stringify({ ...parsed, [key]: null }),
          };
          await runVariant(
            `Null Field: ${key}`,
            'boundary',
            nullMut,
            options.inheritedAuth
          );

          const sqliMut = structuredClone(options.request);
          sqliMut.body = {
            mode: 'json',
            raw: JSON.stringify({ ...parsed, [key]: "' OR 1=1 --" }),
          };
          await runVariant(
            `Injection Probe: ${key}`,
            'injection',
            sqliMut,
            options.inheritedAuth
          );
        }
      }
    } catch {
      // ignore non-JSON body
    }
  }

  // 3. Query Param Boundary Probe
  if (options.request.params.some((p) => p.enabled)) {
    const negReq = structuredClone(options.request);
    negReq.params = negReq.params.map((p) =>
      p.enabled ? { ...p, value: '-999999999' } : p
    );
    await runVariant(
      'Negative / Extreme Query Values',
      'boundary',
      negReq,
      options.inheritedAuth
    );
  }

  return { probes };
}
