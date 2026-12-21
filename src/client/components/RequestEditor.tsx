import { Braces, Code2, Copy, Gauge, KeyRound, Play, Save, Sparkles, Upload } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { HttpMethod, HttpRequestItem } from '../../shared/types';
import { requestToHttpBlock } from '../../shared/httpFileExporter';
import { api } from '../api';
import { CodeEditor } from './CodeEditor';
import { KeyValueEditor } from './KeyValueEditor';
import { InfoHint } from './shared/InfoHint';
import { VariableInput } from './shared/VariableInput';
import { useToast } from './ToastProvider';

const METHODS: HttpMethod[] = [
  'GET',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'HEAD',
  'OPTIONS',
];

const COMMON_HEADERS = [
  'Accept',
  'Accept-Encoding',
  'Accept-Language',
  'Authorization',
  'Cache-Control',
  'Connection',
  'Content-Type',
  'Cookie',
  'Host',
  'If-Modified-Since',
  'If-None-Match',
  'Origin',
  'Pragma',
  'Range',
  'Referer',
  'User-Agent',
  'X-API-Key',
  'X-Correlation-ID',
  'X-Forwarded-For',
  'X-Request-ID',
  'X-Requested-With',
];

const PRE_SCRIPT_SNIPPETS: Array<{ label: string; desc: string; code: string }> = [
  {
    label: 'Set Env Variable',
    desc: 'Sets an environment variable before the request is sent.',
    code: 'pm.environment.set("apiKey", "my-secret-value");',
  },
  {
    label: 'Timestamp & Request ID',
    desc: 'Generates a fresh timestamp and random requestId for this call.',
    code: 'pm.environment.set("timestamp", Date.now());\npm.environment.set("requestId", "req_" + Math.floor(Math.random() * 100000));',
  },
  {
    label: 'Read Env & Log',
    desc: 'Reads an environment variable and prints it to the Response Console.',
    code: 'const host = pm.environment.get("baseUrl");\nconsole.log("Sending to:", host);',
  },
];

const POST_SCRIPT_SNIPPETS: Array<{ label: string; desc: string; code: string }> = [
  {
    label: 'Status Code is 200',
    desc: 'Asserts that the HTTP status code equals 200 OK.',
    code: 'pm.test("Status code is 200", () => {\n  pm.expect(pm.response.code).to.equal(200);\n});',
  },
  {
    label: 'Response Time < 500ms',
    desc: 'Asserts that the request completed in under 500 milliseconds.',
    code: 'pm.test("Response time < 500ms", () => {\n  pm.expect(pm.response.responseTime).to.be.below(500);\n});',
  },
  {
    label: 'JSON is Object',
    desc: 'Parses the response body as JSON and checks that it is an object.',
    code: 'pm.test("Response is JSON object", () => {\n  const data = pm.response.json();\n  pm.expect(data).to.be.an("object");\n});',
  },
  {
    label: 'JSON Field Exists',
    desc: 'Checks that a specific property exists on the JSON response.',
    code: 'pm.test("Has id field", () => {\n  const data = pm.response.json();\n  pm.expect(data).to.have.property("id");\n});',
  },
  {
    label: 'Extract Token to Env',
    desc: 'Saves a token from the JSON response into the active Environment.',
    code: 'const data = pm.response.json();\nif (data.token) {\n  pm.environment.set("token", data.token);\n  console.log("Saved token to environment");\n}',
  },
];

interface RequestEditorProps {
  request: HttpRequestItem;
  isDirty: boolean;
  isSending: boolean;
  canSave: boolean;
  folderPath?: string;
  availableVars?: Record<string, string>;
  tabSize?: number;
  showLineNumbers?: boolean;
  autoClosePairs?: boolean;
  appDefaultHeaders?: Array<{ key: string; value: string; enabled: boolean }>;
  inheritedHeaders?: Array<{ source: string; key: string; value: string }>;
  onChange: (updated: HttpRequestItem) => void;
  onSend: () => void;
  onSave: () => void;
  onOpenLoadTest: () => void;
  onPasteCurl: (curl: string) => void;
}

export function RequestEditor({
  request,
  isDirty,
  isSending,
  canSave,
  folderPath,
  availableVars = {},
  tabSize = 2,
  showLineNumbers = true,
  autoClosePairs = true,
  appDefaultHeaders = [],
  inheritedHeaders = [],
  onChange,
  onSend,
  onSave,
  onOpenLoadTest,
  onPasteCurl,
}: RequestEditorProps) {
  const [subTab, setSubTab] = useState<
    'params' | 'path' | 'auth' | 'headers' | 'body' | 'scripts' | 'schema'
  >(
    'params'
  );
  const [scriptTab, setScriptTab] = useState<'pre' | 'post'>('pre');
  const [copiedCurl, setCopiedCurl] = useState(false);
  const [showMocks, setShowMocks] = useState(false);
  const [showCodeGen, setShowCodeGen] = useState(false);
  const [codeLang, setCodeLang] = useState<
    'curl' | 'fetch' | 'axios' | 'python' | 'go' | 'http' | 'playwright' | 'vitest' | 'xunit'
  >('fetch');
  const [mockVars, setMockVars] = useState<Array<{ name: string; description: string }>>([]);
  const [fetchingOAuth, setFetchingOAuth] = useState(false);
  const [urlFocused, setUrlFocused] = useState(false);
  const [autoIdx, setAutoIdx] = useState(0);
  const [hoveredSnippetDesc, setHoveredSnippetDesc] = useState<string>('');
  const [gqlSchema, setGqlSchema] = useState<{
    queries: Array<{ name: string }>;
    mutations: Array<{ name: string }>;
    types: Array<{ name: string; kind: string; fieldCount: number }>;
  } | null>(null);
  const [fetchingSchema, setFetchingSchema] = useState(false);
  const { notify } = useToast();

  useEffect(() => {
    if (mockVars.length === 0) {
      api.dynamicVariables().then((res) => setMockVars(res.variables)).catch(() => {});
    }
  }, [mockVars.length]);

  const urlVarQuery = useMemo(() => {
    const match = request.url.match(/\{\{([^}]*)$/);
    return match ? match[1].trim().toLowerCase() : null;
  }, [request.url]);

  const autocompleteItems = useMemo(() => {
    if (urlVarQuery === null) return [];
    const entries: Array<{ name: string; preview: string; isCustom?: boolean }> = [
      ...Object.entries(availableVars).map(([k, v]) => ({
        name: k,
        preview: v || '(empty)',
        isCustom: true,
      })),
      ...mockVars.map((m) => ({
        name: m.name,
        preview: m.description,
        isCustom: false,
      })),
    ];
    return entries
      .filter((e) => e.name.toLowerCase().includes(urlVarQuery))
      .slice(0, 30);
  }, [urlVarQuery, availableVars, mockVars]);

  useEffect(() => {
    setAutoIdx(0);
  }, [urlVarQuery, autocompleteItems.length]);

  const insertUrlVar = (varName: string) => {
    const replaced = request.url.replace(/\{\{[^}]*$/, `{{${varName}}}`);
    onChange({ ...request, url: replaced });
  };

  const handleUrlChange = (val: string) => {
    if (val.trim().toLowerCase().startsWith('curl ')) {
      onPasteCurl(val);
      return;
    }

    // Sync query params from URL when user types ?a=1&b=2
    let nextParams = request.params;
    const qIdx = val.indexOf('?');
    if (qIdx !== -1) {
      const sp = new URLSearchParams(val.slice(qIdx + 1));
      const parsed: typeof request.params = [];
      sp.forEach((v, k) => {
        parsed.push({ id: crypto.randomUUID(), key: k, value: v, enabled: true });
      });
      if (parsed.length > 0) nextParams = parsed;
    }

    // Auto-detect :param or {param} path variables (strictly ignoring {{envVar}}, even while typing)
    const pathOnly = (qIdx !== -1 ? val.slice(0, qIdx) : val)
      .replace(/\{\{[^}]*\}\}?/g, '')
      .replace(/\{\{[^}]*$/g, '');
    const detectedKeys = new Set<string>();
    for (const m of pathOnly.matchAll(/:([a-zA-Z_][a-zA-Z0-9_]*)/g)) detectedKeys.add(m[1]);
    for (const m of pathOnly.matchAll(/(?<!\{)\{([a-zA-Z_][a-zA-Z0-9_]*)\}(?!\})/g)) {
      detectedKeys.add(m[1]);
    }

    let nextPathParams = request.pathParams;
    if (detectedKeys.size > 0) {
      const existingMap = new Map(request.pathParams.map((p) => [p.key, p]));
      nextPathParams = Array.from(detectedKeys).map(
        (k) => existingMap.get(k) ?? { id: crypto.randomUUID(), key: k, value: '', enabled: true }
      );
    }

    onChange({
      ...request,
      url: val,
      params: nextParams,
      pathParams: nextPathParams,
    });
  };

  const autoContentType =
    request.body.mode === 'json' || request.body.mode === 'graphql'
      ? 'application/json'
      : request.body.mode === 'urlencoded'
        ? 'application/x-www-form-urlencoded'
        : request.body.mode === 'formdata'
          ? 'multipart/form-data'
          : request.body.mode === 'binary'
            ? request.body.binaryMime || 'application/octet-stream'
            : request.body.mode === 'raw'
              ? request.body.rawLanguage === 'xml'
                ? 'application/xml'
                : request.body.rawLanguage === 'html'
                  ? 'text/html'
                  : request.body.rawLanguage === 'json'
                    ? 'application/json'
                    : 'text/plain'
              : null;

  const handleFetchOAuth2 = async () => {
    if (!request.auth.oauth2TokenUrl?.trim()) return;
    setFetchingOAuth(true);
    try {
      const res = await api.fetchOAuth2Token({
        folderPath,
        tokenUrl: request.auth.oauth2TokenUrl,
        clientId: request.auth.oauth2ClientId ?? '',
        clientSecret: request.auth.oauth2ClientSecret ?? '',
        scope: request.auth.oauth2Scope,
      });
      onChange({
        ...request,
        auth: { ...request.auth, bearerToken: res.accessToken },
      });
      notify('Fetched OAuth 2.0 access token', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'OAuth 2.0 failed', 'error');
    } finally {
      setFetchingOAuth(false);
    }
  };

  const generateCodeSnippet = (lang: typeof codeLang): string => {
    const hdrObj: Record<string, string> = {};
    for (const h of request.headers) {
      if (h.enabled && h.key.trim()) hdrObj[h.key.trim()] = h.value;
    }
    const bodyStr =
      request.body.mode === 'graphql'
        ? JSON.stringify({
            query: request.body.graphqlQuery ?? '',
            variables: (() => {
              try {
                return JSON.parse(request.body.graphqlVariables || '{}');
              } catch {
                return {};
              }
            })(),
          })
        : request.body.mode === 'json' || request.body.mode === 'raw'
          ? request.body.raw ?? ''
          : '';

    if (lang === 'http') {
      return requestToHttpBlock(request);
    }
    if (lang === 'curl') {
      const parts = [`curl -X ${request.method} "${request.url}"`];
      for (const [k, v] of Object.entries(hdrObj)) parts.push(`-H "${k}: ${v}"`);
      if (bodyStr) parts.push(`-d '${bodyStr.replace(/'/g, "'\\''")}'`);
      return parts.join(' \\\n  ');
    }
    if (lang === 'fetch') {
      return `const res = await fetch(${JSON.stringify(request.url)}, {\n  method: ${JSON.stringify(request.method)},\n  headers: ${JSON.stringify(hdrObj, null, 2)}${bodyStr ? `,\n  body: ${JSON.stringify(bodyStr)}` : ''}\n});\nconst data = await res.json();\nconsole.log(data);`;
    }
    if (lang === 'axios') {
      return `import axios from "axios";\n\nconst { data } = await axios({\n  method: ${JSON.stringify(request.method)},\n  url: ${JSON.stringify(request.url)},\n  headers: ${JSON.stringify(hdrObj, null, 2)}${bodyStr ? `,\n  data: ${bodyStr}` : ''}\n});\nconsole.log(data);`;
    }
    if (lang === 'python') {
      return `import requests\n\nres = requests.request(\n    ${JSON.stringify(request.method)},\n    ${JSON.stringify(request.url)},\n    headers=${JSON.stringify(hdrObj, null, 4)}${bodyStr ? `,\n    data=${JSON.stringify(bodyStr)}` : ''}\n)\nprint(res.status_code, res.text)`;
    }
    if (lang === 'playwright') {
      return `import { test, expect } from '@playwright/test';\n\ntest(${JSON.stringify(request.name || request.url)}, async ({ request }) => {\n  const res = await request.fetch(${JSON.stringify(request.url)}, {\n    method: ${JSON.stringify(request.method)},\n    headers: ${JSON.stringify(hdrObj, null, 4)}${bodyStr ? `,\n    data: ${JSON.stringify(bodyStr)}` : ''}\n  });\n  expect(res.ok()).toBeTruthy();\n  const body = await res.json();\n  expect(body).toBeDefined();\n});`;
    }
    if (lang === 'vitest') {
      return `import { describe, it, expect } from 'vitest';\n\ndescribe(${JSON.stringify(request.name || 'API Test')}, () => {\n  it('returns expected response', async () => {\n    const res = await fetch(${JSON.stringify(request.url)}, {\n      method: ${JSON.stringify(request.method)},\n      headers: ${JSON.stringify(hdrObj, null, 6)}${bodyStr ? `,\n      body: ${JSON.stringify(bodyStr)}` : ''}\n    });\n    expect(res.status).toBeLessThan(400);\n    const data = await res.json();\n    expect(data).toBeTruthy();\n  });\n});`;
    }
    if (lang === 'xunit') {
      const csharpMethod =
        request.method === 'GET'
          ? 'HttpMethod.Get'
          : request.method === 'POST'
            ? 'HttpMethod.Post'
            : request.method === 'PUT'
              ? 'HttpMethod.Put'
              : request.method === 'DELETE'
                ? 'HttpMethod.Delete'
                : `new HttpMethod(${JSON.stringify(request.method)})`;
      const hdrLines = Object.entries(hdrObj)
        .map(([k, v]) => `        req.Headers.TryAddWithoutValidation(${JSON.stringify(k)}, ${JSON.stringify(v)});`)
        .join('\n');
      const contentLine = bodyStr
        ? `\n        req.Content = new StringContent(${JSON.stringify(bodyStr)}, System.Text.Encoding.UTF8, "application/json");`
        : '';
      return `using System.Net.Http;\nusing System.Threading.Tasks;\nusing Xunit;\n\npublic class ApiTests\n{\n    [Fact]\n    public async Task TestEndpoint()\n    {\n        using var client = new HttpClient();\n        using var req = new HttpRequestMessage(${csharpMethod}, ${JSON.stringify(request.url)});\n${hdrLines}${contentLine}\n        var res = await client.SendAsync(req);\n        Assert.True(res.IsSuccessStatusCode);\n    }\n}`;
    }
    return `package main\n\nimport (\n\t"fmt"\n\t"io"\n\t"net/http"\n)\n\nfunc main() {\n\treq, _ := http.NewRequest(${JSON.stringify(request.method)}, ${JSON.stringify(request.url)}, nil)\n\tres, _ := http.DefaultClient.Do(req)\n\tdefer res.Body.Close()\n\tbody, _ := io.ReadAll(res.Body)\n\tfmt.Println(string(body))\n}`;
  };

  useEffect(() => {
    if (showMocks && mockVars.length === 0) {
      api.dynamicVariables().then((res) => setMockVars(res.variables)).catch(() => {});
    }
  }, [showMocks, mockVars.length]);

  const beautifyJson = () => {
    try {
      const parsed = JSON.parse(request.body.raw ?? '');
      onChange({
        ...request,
        body: { ...request.body, raw: JSON.stringify(parsed, null, 2) },
      });
    } catch {
      // Ignore invalid JSON on beautify click
    }
  };

  const copyAsCurl = async () => {
    const parts = [`curl -X ${request.method} "${request.url}"`];
    for (const h of request.headers) {
      if (h.enabled && h.key.trim()) {
        parts.push(`-H "${h.key}: ${h.value}"`);
      }
    }
    if (request.body.mode === 'json' || request.body.mode === 'raw') {
      if (request.body.raw) {
        parts.push(`-d '${request.body.raw.replace(/'/g, "'\\''")}'`);
      }
    }
    await navigator.clipboard.writeText(parts.join(' \\\n  '));
    setCopiedCurl(true);
    notify('Copied cURL command to clipboard', 'success');
    setTimeout(() => setCopiedCurl(false), 1500);
  };

  const jsonValidationError = (() => {
    if (request.body.mode !== 'json' || !request.body.raw?.trim()) return null;
    try {
      JSON.parse(request.body.raw);
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : 'Invalid JSON';
    }
  })();

  const hasScripts = Boolean(
    request.preRequestScript?.trim() || request.postResponseScript?.trim()
  );

  const enabledParamsCount = request.params.filter((p) => p.enabled && p.key).length;
  const enabledPathCount = request.pathParams.filter((p) => p.enabled && p.key).length;
  const enabledHeadersCount = request.headers.filter((h) => h.enabled && h.key).length;

  return (
    <div className="flex flex-col border-b border-zinc-800 bg-zinc-950">
      {/* Compact Title + Quick Actions Row */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-zinc-800/70 px-3 py-1">
        <input
          type="text"
          value={request.name}
          onChange={(e) => onChange({ ...request, name: e.target.value })}
          className="min-w-[140px] flex-1 bg-transparent text-xs font-semibold text-zinc-200 focus:outline-none"
          placeholder="Request Name"
        />
        <div className="relative flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => setShowMocks((v) => !v)}
            className="inline-flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[11px] text-zinc-300 hover:bg-zinc-800"
            title="View dynamic per-request mock variables"
          >
            <Braces className="h-3 w-3 text-emerald-400" />
            <span className="hidden sm:inline">Mocks</span>
          </button>
          <button
            type="button"
            onClick={onOpenLoadTest}
            disabled={!request.url.trim()}
            className="inline-flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[11px] text-amber-300 hover:bg-zinc-800 disabled:opacity-50"
            title="Run concurrent load test on this request"
          >
            <Gauge className="h-3 w-3" />
            <span className="hidden sm:inline">Load</span>
          </button>
          <button
            type="button"
            onClick={() => setShowCodeGen((v) => !v)}
            className="inline-flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[11px] text-zinc-300 hover:bg-zinc-800"
            title="Generate code snippet"
          >
            <Code2 className="h-3 w-3 text-sky-400" />
            <span className="hidden sm:inline">Code</span>
          </button>
          <button
            type="button"
            onClick={copyAsCurl}
            className="inline-flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[11px] text-zinc-300 hover:bg-zinc-800"
            title="Copy as cURL"
          >
            <Copy className="h-3 w-3" />
            <span className="hidden sm:inline">{copiedCurl ? 'Copied!' : 'cURL'}</span>
          </button>
          {canSave && (
            <button
              type="button"
              onClick={onSave}
              className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium transition ${
                isDirty
                  ? 'border-indigo-500/60 bg-indigo-500/15 text-indigo-300 hover:bg-indigo-500/25'
                  : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:bg-zinc-800'
              }`}
              title="Ctrl+S"
            >
              <Save className="h-3 w-3" />
              Save{isDirty ? ' *' : ''}
            </button>
          )}

          {showMocks && (
            <div className="absolute right-0 top-8 z-30 w-80 rounded-lg border border-zinc-800 bg-zinc-950 p-2.5 shadow-xl">
              <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold text-zinc-200">
                <span>Dynamic Mock Variables (per request)</span>
                <button
                  type="button"
                  onClick={() => setShowMocks(false)}
                  className="text-zinc-500 hover:text-zinc-200"
                >
                  Close
                </button>
              </div>
              <div className="max-h-60 overflow-y-auto">
                {mockVars.map((mv) => (
                  <button
                    key={mv.name}
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(`{{${mv.name}}}`);
                      setShowMocks(false);
                    }}
                    className="flex w-full items-center justify-between rounded px-2 py-1 text-left text-[11px] hover:bg-zinc-900"
                  >
                    <code className="text-emerald-400">{`{{${mv.name}}}`}</code>
                    <span className="truncate pl-2 text-zinc-500">{mv.description}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {showCodeGen && (
            <div className="absolute right-0 top-8 z-30 w-[520px] rounded-lg border border-zinc-800 bg-zinc-950 p-3 shadow-xl">
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1 text-[11px]">
                  {(['fetch', 'axios', 'curl', 'python', 'go', 'http', 'playwright', 'vitest', 'xunit'] as const).map((lang) => (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => setCodeLang(lang)}
                      className={`rounded px-2 py-0.5 font-medium uppercase ${
                        codeLang === lang
                          ? 'bg-indigo-600 text-white'
                          : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {lang}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setShowCodeGen(false)}
                  className="text-[11px] text-zinc-500 hover:text-zinc-200"
                >
                  Close
                </button>
              </div>
              <pre className="max-h-60 overflow-auto rounded border border-zinc-800 bg-zinc-900/70 p-2 font-mono text-[11px] text-zinc-200">
                {generateCodeSnippet(codeLang)}
              </pre>
              <div className="mt-2 flex justify-end gap-2">
                {codeLang === 'http' && (
                  <button
                    type="button"
                    onClick={() => {
                      const blob = new Blob([generateCodeSnippet('http') + '\n'], { type: 'text/plain' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `${request.name.replace(/[^a-z0-9-_]+/gi, '_') || 'request'}.http`;
                      a.click();
                      URL.revokeObjectURL(url);
                      notify('Downloaded .http file', 'success');
                    }}
                    className="rounded border border-zinc-700 bg-zinc-900 px-3 py-1 text-[11px] font-medium text-zinc-200 hover:bg-zinc-800"
                  >
                    Download .http
                  </button>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(generateCodeSnippet(codeLang));
                    notify(`Copied ${codeLang} snippet`, 'success');
                  }}
                  className="rounded bg-indigo-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-indigo-500"
                >
                  Copy Snippet
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* URL Bar */}
      <div className="flex items-center gap-2 p-3">
        <select
          value={request.method}
          onChange={(e) => onChange({ ...request, method: e.target.value as HttpMethod })}
          className="rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-2 font-mono text-xs font-bold text-zinc-100 focus:border-indigo-500 focus:outline-none"
        >
          {METHODS.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>

        <div className="relative flex-1">
          <VariableInput
            aria-label="Request URL"
            value={request.url}
            availableVars={availableVars}
            pathParams={request.pathParams}
            onFocus={() => setUrlFocused(true)}
            onBlur={() => setTimeout(() => setUrlFocused(false), 150)}
            onChangeValue={handleUrlChange}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                onSend();
                return;
              }
              if (urlFocused && autocompleteItems.length > 0) {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setAutoIdx((i) => (i + 1) % autocompleteItems.length);
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setAutoIdx((i) => (i - 1 + autocompleteItems.length) % autocompleteItems.length);
                } else if (e.key === 'Enter' || e.key === 'Tab') {
                  e.preventDefault();
                  const picked = autocompleteItems[autoIdx];
                  if (picked) insertUrlVar(picked.name);
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  setUrlFocused(false);
                }
              }
            }}
            placeholder="https://api.example.com/v1/users or type {{ for variables..."
          />

          {urlFocused && autocompleteItems.length > 0 && (
            <div className="absolute left-0 top-10 z-40 max-h-72 w-96 overflow-y-auto rounded-lg border border-zinc-800 bg-zinc-950 p-1.5 shadow-xl">
              <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                Insert Variable
              </div>
              {autocompleteItems.map((item, idx) => (
                <button
                  key={item.name}
                  type="button"
                  onMouseEnter={() => setAutoIdx(idx)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    insertUrlVar(item.name);
                  }}
                  className={`flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-xs ${
                    idx === autoIdx
                      ? 'bg-indigo-500/20 ring-1 ring-indigo-500/40'
                      : 'hover:bg-zinc-900'
                  }`}
                >
                  <code className={item.isCustom ? 'text-emerald-400' : 'text-indigo-400'}>
                    {`{{${item.name}}}`}
                  </code>
                  <span className="max-w-48 truncate font-mono text-[10px] text-zinc-500">
                    {item.preview}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onSend}
          disabled={isSending || !request.url.trim()}
          className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
          title="Send (Ctrl+Enter)"
        >
          <Play className="h-3.5 w-3.5 fill-current" />
          {isSending ? 'Sending...' : 'Send'}
        </button>
      </div>

      {/* Sub-tabs */}
      <div className="flex items-center gap-1 overflow-x-auto whitespace-nowrap border-b border-zinc-800 px-3 text-xs">
        {(
          [
            ['params', `Params${enabledParamsCount ? ` (${enabledParamsCount})` : ''}`],
            ['path', `Path Vars${enabledPathCount ? ` (${enabledPathCount})` : ''}`],
            ['auth', `Auth${request.auth.type !== 'none' && request.auth.type !== 'inherit' ? ' •' : ''}`],
            ['headers', `Headers${enabledHeadersCount ? ` (${enabledHeadersCount})` : ''}`],
            ['body', `Body${request.body.mode !== 'none' ? ` (${request.body.mode})` : ''}`],
            ['scripts', `Scripts${hasScripts ? ' •' : ''}`],
            ['schema', `Schema${request.responseSchema?.trim() ? ' •' : ''}`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setSubTab(key)}
            className={`border-b-2 px-3 py-2 font-medium transition ${
              subTab === key
                ? 'border-indigo-500 text-zinc-100'
                : 'border-transparent text-zinc-500 hover:text-zinc-300'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Sub-tab Body */}
      <div className="max-h-64 overflow-y-auto p-3">
        {subTab === 'params' && (
          <KeyValueEditor
            items={request.params}
            onChange={(params) => {
              const baseUrl = request.url.split('?')[0];
              const active = params.filter((p) => p.enabled && p.key.trim());
              const qs = active
                .map((p) => `${encodeURIComponent(p.key.trim())}=${encodeURIComponent(p.value)}`)
                .join('&');
              onChange({
                ...request,
                params,
                url: qs ? `${baseUrl}?${qs}` : baseUrl,
              });
            }}
            keyPlaceholder="Query Param"
            valuePlaceholder="Value"
            availableVars={availableVars}
            showDescription
          />
        )}

        {subTab === 'path' && (
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-1.5 text-[11px] text-zinc-500">
              <span>
                Replaces <code className="text-zinc-300">:param</code> or{' '}
                <code className="text-zinc-300">{'{param}'}</code> placeholders in the URL.
              </span>
              <InfoHint
                title="Auto Path Parameters"
                align="left"
                description="Type :id or {orderId} directly in the URL bar and rows appear here automatically. Double-brace {{envVar}} tokens are left for environment substitution."
                example={'https://api.example.com/users/:userId/orders/{orderId}'}
              />
            </div>
            <KeyValueEditor
              items={request.pathParams}
              onChange={(pathParams) => onChange({ ...request, pathParams })}
              keyPlaceholder="Path Variable"
              valuePlaceholder="Value"
              availableVars={availableVars}
              showDescription
            />
            {request.auth.type === 'oauth2' && (
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-3">
                  <label className="w-28 text-zinc-400">Token URL</label>
                  <input
                    type="text"
                    value={request.auth.oauth2TokenUrl ?? ''}
                    placeholder="https://auth.example.com/oauth/token"
                    onChange={(e) =>
                      onChange({
                        ...request,
                        auth: { ...request.auth, oauth2TokenUrl: e.target.value },
                      })
                    }
                    className="flex-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div className="flex items-center gap-3">
                  <label className="w-28 text-zinc-400">Auth URL (PKCE)</label>
                  <input
                    type="text"
                    value={request.auth.oauth2AuthUrl ?? ''}
                    placeholder="https://auth.example.com/oauth/authorize (optional for PKCE)"
                    onChange={(e) =>
                      onChange({
                        ...request,
                        auth: { ...request.auth, oauth2AuthUrl: e.target.value },
                      })
                    }
                    className="flex-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2 pl-31">
                  <input
                    type="text"
                    value={request.auth.oauth2ClientId ?? ''}
                    placeholder="Client ID"
                    onChange={(e) =>
                      onChange({
                        ...request,
                        auth: { ...request.auth, oauth2ClientId: e.target.value },
                      })
                    }
                    className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100"
                  />
                  <input
                    type="password"
                    value={request.auth.oauth2ClientSecret ?? ''}
                    placeholder="Client Secret"
                    onChange={(e) =>
                      onChange({
                        ...request,
                        auth: { ...request.auth, oauth2ClientSecret: e.target.value },
                      })
                    }
                    className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100"
                  />
                  <input
                    type="text"
                    value={request.auth.oauth2Scope ?? ''}
                    placeholder="Scope (optional)"
                    onChange={(e) =>
                      onChange({
                        ...request,
                        auth: { ...request.auth, oauth2Scope: e.target.value },
                      })
                    }
                    className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100"
                  />
                </div>
                <div className="flex items-center gap-2 pl-31">
                  <button
                    type="button"
                    disabled={fetchingOAuth || !request.auth.oauth2TokenUrl?.trim()}
                    onClick={handleFetchOAuth2}
                    className="inline-flex items-center gap-1 rounded bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                  >
                    <KeyRound className="h-3 w-3" />
                    {fetchingOAuth ? 'Fetching...' : 'Client Credentials'}
                  </button>
                  <button
                    type="button"
                    disabled={
                      fetchingOAuth ||
                      !request.auth.oauth2AuthUrl?.trim() ||
                      !request.auth.oauth2TokenUrl?.trim()
                    }
                    onClick={async () => {
                      if (!request.auth.oauth2AuthUrl || !request.auth.oauth2TokenUrl) return;
                      setFetchingOAuth(true);
                      try {
                        const { state } = await api.startOAuth2Pkce({
                          folderPath,
                          authUrl: request.auth.oauth2AuthUrl,
                          tokenUrl: request.auth.oauth2TokenUrl,
                          clientId: request.auth.oauth2ClientId ?? '',
                          clientSecret: request.auth.oauth2ClientSecret,
                          scope: request.auth.oauth2Scope,
                        });
                        notify('Complete login in browser tab...', 'info');
                        for (let i = 0; i < 60; i++) {
                          await new Promise((r) => setTimeout(r, 1500));
                          const st = await api.getOAuth2PkceStatus(state);
                          if (st.status === 'success' && st.accessToken) {
                            onChange({
                              ...request,
                              auth: { ...request.auth, bearerToken: st.accessToken },
                            });
                            notify('PKCE login succeeded!', 'success');
                            return;
                          }
                          if (st.status === 'error') {
                            throw new Error(st.error || 'PKCE login failed');
                          }
                        }
                        throw new Error('PKCE login timed out');
                      } catch (err) {
                        notify(err instanceof Error ? err.message : 'PKCE failed', 'error');
                      } finally {
                        setFetchingOAuth(false);
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded border border-indigo-500/40 bg-indigo-500/15 px-3 py-1.5 font-semibold text-indigo-300 hover:bg-indigo-500/25 disabled:opacity-50"
                  >
                    Browser Login (PKCE)
                  </button>
                  {request.auth.bearerToken && (
                    <span className="truncate font-mono text-[11px] text-emerald-400">
                      Token ready ({request.auth.bearerToken.slice(0, 18)}...)
                    </span>
                  )}
                </div>
              </div>
            )}

            {request.auth.type === 'awsv4' && (
              <div className="flex flex-col gap-2">
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={request.auth.awsAccessKeyId ?? ''}
                    placeholder="Access Key ID"
                    onChange={(e) =>
                      onChange({
                        ...request,
                        auth: { ...request.auth, awsAccessKeyId: e.target.value },
                      })
                    }
                    className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100"
                  />
                  <input
                    type="password"
                    value={request.auth.awsSecretAccessKey ?? ''}
                    placeholder="Secret Access Key"
                    onChange={(e) =>
                      onChange({
                        ...request,
                        auth: { ...request.auth, awsSecretAccessKey: e.target.value },
                      })
                    }
                    className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={request.auth.awsRegion ?? 'us-east-1'}
                    placeholder="Region (us-east-1)"
                    onChange={(e) =>
                      onChange({
                        ...request,
                        auth: { ...request.auth, awsRegion: e.target.value },
                      })
                    }
                    className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100"
                  />
                  <input
                    type="text"
                    value={request.auth.awsService ?? 'execute-api'}
                    placeholder="Service (execute-api)"
                    onChange={(e) =>
                      onChange({
                        ...request,
                        auth: { ...request.auth, awsService: e.target.value },
                      })
                    }
                    className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100"
                  />
                  <input
                    type="text"
                    value={request.auth.awsSessionToken ?? ''}
                    placeholder="Session Token (optional)"
                    onChange={(e) =>
                      onChange({
                        ...request,
                        auth: { ...request.auth, awsSessionToken: e.target.value },
                      })
                    }
                    className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100"
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {subTab === 'headers' && (
          <div className="flex flex-col gap-2">
            <details className="rounded border border-zinc-800/80 bg-zinc-900/30 px-2.5 py-1.5 text-[11px]">
              <summary className="cursor-pointer font-medium text-zinc-400">
                Auto-Generated Default Headers (sent automatically unless overridden)
              </summary>
              <div className="mt-1.5 grid grid-cols-2 gap-1 font-mono text-[10px] text-zinc-400">
                <span>Accept: */*</span>
                <span>User-Agent: DevForge/0.1.0 (configurable in Settings)</span>
                {autoContentType && <span>Content-Type: {autoContentType}</span>}
                {appDefaultHeaders
                  .filter((h) => h.enabled && h.key.trim())
                  .map((h, i) => (
                    <span key={`${h.key}-${i}`} className="truncate text-indigo-300">
                      {h.key}: {h.value} (App Default)
                    </span>
                  ))}
                {inheritedHeaders.map((h, i) => (
                  <span key={`inh-${h.key}-${i}`} className="truncate text-emerald-300">
                    {h.key}: {h.value} ({h.source})
                  </span>
                ))}
              </div>
            </details>
            <KeyValueEditor
              items={request.headers}
              onChange={(headers) => onChange({ ...request, headers })}
              keyPlaceholder="Header"
              valuePlaceholder="Value"
              keySuggestions={COMMON_HEADERS}
              showDescription
            />
          </div>
        )}

        {subTab === 'auth' && (
          <div className="flex flex-col gap-3 text-xs">
            <div className="flex items-center gap-3">
              <label className="w-28 text-zinc-400">Auth Type</label>
              <select
                value={request.auth.type}
                onChange={(e) =>
                  onChange({
                    ...request,
                    auth: {
                      ...request.auth,
                      type: e.target.value as HttpRequestItem['auth']['type'],
                    },
                  })
                }
                className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-zinc-100 focus:border-indigo-500 focus:outline-none"
              >
                <option value="inherit">Inherit from Collection</option>
                <option value="none">No Auth</option>
                <option value="bearer">Bearer Token</option>
                <option value="basic">Basic Auth</option>
                <option value="apikey">API Key</option>
                <option value="oauth2">OAuth 2.0 (Client Credentials)</option>
                <option value="awsv4">AWS Signature v4</option>
              </select>
            </div>

            {request.auth.type === 'bearer' && (
              <div className="flex items-center gap-3">
                <label className="w-28 text-zinc-400">Token</label>
                <input
                  type="text"
                  value={request.auth.bearerToken ?? ''}
                  onChange={(e) =>
                    onChange({
                      ...request,
                      auth: { ...request.auth, bearerToken: e.target.value },
                    })
                  }
                  placeholder="{{API_TOKEN}} or raw JWT"
                  className="flex-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100 focus:border-indigo-500 focus:outline-none"
                />
              </div>
            )}

            {request.auth.type === 'basic' && (
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-3">
                  <label className="w-28 text-zinc-400">Username</label>
                  <input
                    type="text"
                    value={request.auth.basicUsername ?? ''}
                    onChange={(e) =>
                      onChange({
                        ...request,
                        auth: { ...request.auth, basicUsername: e.target.value },
                      })
                    }
                    className="flex-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div className="flex items-center gap-3">
                  <label className="w-28 text-zinc-400">Password</label>
                  <input
                    type="password"
                    value={request.auth.basicPassword ?? ''}
                    onChange={(e) =>
                      onChange({
                        ...request,
                        auth: { ...request.auth, basicPassword: e.target.value },
                      })
                    }
                    className="flex-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>
            )}

            {request.auth.type === 'apikey' && (
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-3">
                  <label className="w-28 text-zinc-400">Key</label>
                  <input
                    type="text"
                    value={request.auth.apiKeyName ?? ''}
                    placeholder="X-API-Key"
                    onChange={(e) =>
                      onChange({
                        ...request,
                        auth: { ...request.auth, apiKeyName: e.target.value },
                      })
                    }
                    className="flex-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div className="flex items-center gap-3">
                  <label className="w-28 text-zinc-400">Value</label>
                  <input
                    type="text"
                    value={request.auth.apiKeyValue ?? ''}
                    onChange={(e) =>
                      onChange({
                        ...request,
                        auth: { ...request.auth, apiKeyValue: e.target.value },
                      })
                    }
                    className="flex-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div className="flex items-center gap-3">
                  <label className="w-28 text-zinc-400">Add to</label>
                  <select
                    value={request.auth.apiKeyIn ?? 'header'}
                    onChange={(e) =>
                      onChange({
                        ...request,
                        auth: {
                          ...request.auth,
                          apiKeyIn: e.target.value as 'header' | 'query',
                        },
                      })
                    }
                    className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-zinc-100 focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="header">Header</option>
                    <option value="query">Query Params</option>
                  </select>
                </div>
              </div>
            )}
            {request.auth.type === 'oauth2' && (
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-3">
                  <label className="w-28 text-zinc-400">Token URL</label>
                  <input
                    type="text"
                    value={request.auth.oauth2TokenUrl ?? ''}
                    placeholder="https://auth.example.com/oauth/token"
                    onChange={(e) =>
                      onChange({
                        ...request,
                        auth: { ...request.auth, oauth2TokenUrl: e.target.value },
                      })
                    }
                    className="flex-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div className="flex items-center gap-3">
                  <label className="w-28 text-zinc-400">Auth URL (PKCE)</label>
                  <input
                    type="text"
                    value={request.auth.oauth2AuthUrl ?? ''}
                    placeholder="https://auth.example.com/oauth/authorize (optional for PKCE)"
                    onChange={(e) =>
                      onChange({
                        ...request,
                        auth: { ...request.auth, oauth2AuthUrl: e.target.value },
                      })
                    }
                    className="flex-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2 pl-31">
                  <input
                    type="text"
                    value={request.auth.oauth2ClientId ?? ''}
                    placeholder="Client ID"
                    onChange={(e) =>
                      onChange({
                        ...request,
                        auth: { ...request.auth, oauth2ClientId: e.target.value },
                      })
                    }
                    className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100"
                  />
                  <input
                    type="password"
                    value={request.auth.oauth2ClientSecret ?? ''}
                    placeholder="Client Secret"
                    onChange={(e) =>
                      onChange({
                        ...request,
                        auth: { ...request.auth, oauth2ClientSecret: e.target.value },
                      })
                    }
                    className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100"
                  />
                  <input
                    type="text"
                    value={request.auth.oauth2Scope ?? ''}
                    placeholder="Scope (optional)"
                    onChange={(e) =>
                      onChange({
                        ...request,
                        auth: { ...request.auth, oauth2Scope: e.target.value },
                      })
                    }
                    className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100"
                  />
                </div>
                <div className="flex items-center gap-2 pl-31">
                  <button
                    type="button"
                    disabled={fetchingOAuth || !request.auth.oauth2TokenUrl?.trim()}
                    onClick={handleFetchOAuth2}
                    className="inline-flex items-center gap-1 rounded bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                  >
                    <KeyRound className="h-3 w-3" />
                    {fetchingOAuth ? 'Fetching...' : 'Client Credentials'}
                  </button>
                  <button
                    type="button"
                    disabled={
                      fetchingOAuth ||
                      !request.auth.oauth2AuthUrl?.trim() ||
                      !request.auth.oauth2TokenUrl?.trim()
                    }
                    onClick={async () => {
                      if (!request.auth.oauth2AuthUrl || !request.auth.oauth2TokenUrl) return;
                      setFetchingOAuth(true);
                      try {
                        const { state } = await api.startOAuth2Pkce({
                          folderPath,
                          authUrl: request.auth.oauth2AuthUrl,
                          tokenUrl: request.auth.oauth2TokenUrl,
                          clientId: request.auth.oauth2ClientId ?? '',
                          clientSecret: request.auth.oauth2ClientSecret,
                          scope: request.auth.oauth2Scope,
                        });
                        notify('Complete login in browser tab...', 'info');
                        for (let i = 0; i < 60; i++) {
                          await new Promise((r) => setTimeout(r, 1500));
                          const st = await api.getOAuth2PkceStatus(state);
                          if (st.status === 'success' && st.accessToken) {
                            onChange({
                              ...request,
                              auth: { ...request.auth, bearerToken: st.accessToken },
                            });
                            notify('PKCE login succeeded!', 'success');
                            return;
                          }
                          if (st.status === 'error') {
                            throw new Error(st.error || 'PKCE login failed');
                          }
                        }
                        throw new Error('PKCE login timed out');
                      } catch (err) {
                        notify(err instanceof Error ? err.message : 'PKCE failed', 'error');
                      } finally {
                        setFetchingOAuth(false);
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded border border-indigo-500/40 bg-indigo-500/15 px-3 py-1.5 font-semibold text-indigo-300 hover:bg-indigo-500/25 disabled:opacity-50"
                  >
                    Browser Login (PKCE)
                  </button>
                  {request.auth.bearerToken && (
                    <span className="truncate font-mono text-[11px] text-emerald-400">
                      Token ready ({request.auth.bearerToken.slice(0, 18)}...)
                    </span>
                  )}
                </div>
              </div>
            )}

            {request.auth.type === 'awsv4' && (
              <div className="flex flex-col gap-2">
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={request.auth.awsAccessKeyId ?? ''}
                    placeholder="Access Key ID"
                    onChange={(e) =>
                      onChange({
                        ...request,
                        auth: { ...request.auth, awsAccessKeyId: e.target.value },
                      })
                    }
                    className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100"
                  />
                  <input
                    type="password"
                    value={request.auth.awsSecretAccessKey ?? ''}
                    placeholder="Secret Access Key"
                    onChange={(e) =>
                      onChange({
                        ...request,
                        auth: { ...request.auth, awsSecretAccessKey: e.target.value },
                      })
                    }
                    className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={request.auth.awsRegion ?? 'us-east-1'}
                    placeholder="Region (us-east-1)"
                    onChange={(e) =>
                      onChange({
                        ...request,
                        auth: { ...request.auth, awsRegion: e.target.value },
                      })
                    }
                    className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100"
                  />
                  <input
                    type="text"
                    value={request.auth.awsService ?? 'execute-api'}
                    placeholder="Service (execute-api)"
                    onChange={(e) =>
                      onChange({
                        ...request,
                        auth: { ...request.auth, awsService: e.target.value },
                      })
                    }
                    className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100"
                  />
                  <input
                    type="text"
                    value={request.auth.awsSessionToken ?? ''}
                    placeholder="Session Token (optional)"
                    onChange={(e) =>
                      onChange({
                        ...request,
                        auth: { ...request.auth, awsSessionToken: e.target.value },
                      })
                    }
                    className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-zinc-100"
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {subTab === 'body' && (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <select
                aria-label="Body type"
                value={request.body.mode}
                onChange={(e) =>
                  onChange({
                    ...request,
                    body: {
                      ...request.body,
                      mode: e.target.value as HttpRequestItem['body']['mode'],
                    },
                  })
                }
                className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs font-medium text-zinc-200 focus:border-indigo-500 focus:outline-none"
              >
                <option value="none">None</option>
                <option value="json">JSON (application/json)</option>
                <option value="raw">Raw Text</option>
                <option value="urlencoded">x-www-form-urlencoded</option>
                <option value="formdata">Form-Data (multipart)</option>
                <option value="binary">Binary File</option>
                <option value="graphql">GraphQL</option>
              </select>

              {request.body.mode === 'raw' && (
                <select
                  aria-label="Raw body language"
                  value={request.body.rawLanguage ?? 'text'}
                  onChange={(e) =>
                    onChange({
                      ...request,
                      body: {
                        ...request.body,
                        rawLanguage: e.target.value as NonNullable<
                          HttpRequestItem['body']['rawLanguage']
                        >,
                      },
                    })
                  }
                  className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-200"
                >
                  <option value="text">Text (text/plain)</option>
                  <option value="json">JSON (application/json)</option>
                  <option value="xml">XML (application/xml)</option>
                  <option value="html">HTML (text/html)</option>
                  <option value="javascript">JavaScript</option>
                </select>
              )}

              {request.body.mode === 'json' && (
                <div className="flex items-center gap-2">
                  {jsonValidationError ? (
                    <span className="text-[11px] text-rose-400">Invalid JSON</span>
                  ) : request.body.raw?.trim() ? (
                    <span className="text-[11px] text-emerald-400">Valid JSON</span>
                  ) : null}
                  <button
                    type="button"
                    onClick={beautifyJson}
                    className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] text-indigo-400 hover:bg-zinc-800"
                  >
                    <Sparkles className="h-3 w-3" />
                    Beautify JSON
                  </button>
                </div>
              )}
            </div>

            {(request.body.mode === 'json' || request.body.mode === 'raw') && (
              <CodeEditor
                rows={7}
                ariaLabel="Request body"
                tabSize={tabSize}
                showLineNumbers={showLineNumbers}
                autoClosePairs={autoClosePairs}
                language={
                  request.body.mode === 'json' ||
                  (request.body.mode === 'raw' && request.body.rawLanguage === 'json')
                    ? 'json'
                    : 'text'
                }
                availableVars={availableVars}
                value={request.body.raw ?? ''}
                onChange={(raw) =>
                  onChange({
                    ...request,
                    body: { ...request.body, raw },
                  })
                }
                onSendShortcut={onSend}
                placeholder={
                  request.body.mode === 'json'
                    ? '{\n  "key": "value"\n}'
                    : 'Raw request body...'
                }
              />
            )}

            {request.body.mode === 'urlencoded' && (
              <KeyValueEditor
                items={request.body.urlencoded ?? []}
                onChange={(urlencoded) =>
                  onChange({ ...request, body: { ...request.body, urlencoded } })
                }
              />
            )}

            {request.body.mode === 'formdata' && (
              <KeyValueEditor
                items={request.body.formdata ?? []}
                showTypeToggle
                onChange={(formdata) =>
                  onChange({ ...request, body: { ...request.body, formdata } })
                }
              />
            )}

            {request.body.mode === 'binary' && (
              <div className="flex items-center gap-3 rounded-md border border-zinc-800 bg-zinc-900/40 p-3 text-xs">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-zinc-100 hover:bg-zinc-700">
                  <Upload className="h-3.5 w-3.5 text-indigo-400" />
                  Choose Binary File
                  <input
                    type="file"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const buf = await f.arrayBuffer();
                      const bytes = new Uint8Array(buf);
                      let bin = '';
                      for (let i = 0; i < bytes.length; i++) {
                        bin += String.fromCharCode(bytes[i]);
                      }
                      onChange({
                        ...request,
                        body: {
                          ...request.body,
                          binaryFileName: f.name,
                          binaryMime: f.type || 'application/octet-stream',
                          binaryBase64: btoa(bin),
                        },
                      });
                    }}
                  />
                </label>
                <span className="font-mono text-zinc-400">
                  {request.body.binaryFileName
                    ? `${request.body.binaryFileName} (${request.body.binaryMime})`
                    : 'No file selected'}
                </span>
              </div>
            )}

            {request.body.mode === 'graphql' && (
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-zinc-400">
                    GraphQL Query &amp; Variables
                  </span>
                  <button
                    type="button"
                    disabled={fetchingSchema || !request.url.trim()}
                    onClick={async () => {
                      setFetchingSchema(true);
                      try {
                        const schema = await api.introspectGraphql(
                          folderPath ?? '',
                          request.url,
                          request.headers
                        );
                        setGqlSchema(schema);
                        notify(
                          `Loaded schema: ${schema.queries.length} queries, ${schema.mutations.length} mutations`,
                          'success'
                        );
                      } catch (err) {
                        notify(
                          err instanceof Error ? err.message : 'Introspection failed',
                          'error'
                        );
                      } finally {
                        setFetchingSchema(false);
                      }
                    }}
                    className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] text-sky-300 hover:bg-zinc-800 disabled:opacity-50"
                  >
                    {fetchingSchema ? 'Fetching Schema...' : 'Fetch Schema'}
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <CodeEditor
                    rows={7}
                    ariaLabel="GraphQL Query"
                    value={request.body.graphqlQuery ?? ''}
                    onChange={(graphqlQuery) =>
                      onChange({
                        ...request,
                        body: { ...request.body, graphqlQuery },
                      })
                    }
                    onSendShortcut={onSend}
                    placeholder={'query {\n  users {\n    id\n    name\n  }\n}'}
                    className="text-sky-300"
                  />
                  <CodeEditor
                    rows={7}
                    ariaLabel="GraphQL Variables"
                    value={request.body.graphqlVariables ?? ''}
                    onChange={(graphqlVariables) =>
                      onChange({
                        ...request,
                        body: { ...request.body, graphqlVariables },
                      })
                    }
                    onSendShortcut={onSend}
                    placeholder={'{\n  "limit": 10\n}'}
                    className="text-emerald-300"
                  />
                </div>
                {gqlSchema && (
                  <div className="max-h-28 overflow-y-auto rounded border border-zinc-800 bg-zinc-900/50 p-2 text-[11px]">
                    <span className="font-semibold text-sky-300">Queries: </span>
                    <span className="font-mono text-zinc-300">
                      {gqlSchema.queries.map((q) => q.name).join(', ') || 'none'}
                    </span>
                    <span className="ml-3 font-semibold text-amber-300">Mutations: </span>
                    <span className="font-mono text-zinc-300">
                      {gqlSchema.mutations.map((m) => m.name).join(', ') || 'none'}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {subTab === 'scripts' && (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1 text-xs">
                <button
                  type="button"
                  onClick={() => setScriptTab('pre')}
                  title="JavaScript that runs before the HTTP request is sent"
                  className={`rounded px-2.5 py-1 font-medium ${
                    scriptTab === 'pre'
                      ? 'bg-zinc-800 text-zinc-100'
                      : 'text-zinc-500 hover:text-zinc-300'
                  }`}
                >
                  Pre-Request{request.preRequestScript?.trim() ? ' •' : ''}
                </button>
                <button
                  type="button"
                  onClick={() => setScriptTab('post')}
                  title="JavaScript assertions (pm.test) that run after the response arrives"
                  className={`rounded px-2.5 py-1 font-medium ${
                    scriptTab === 'post'
                      ? 'bg-zinc-800 text-zinc-100'
                      : 'text-zinc-500 hover:text-zinc-300'
                  }`}
                >
                  Post-Response (Tests){request.postResponseScript?.trim() ? ' •' : ''}
                </button>
              </div>
              {hoveredSnippetDesc && (
                <span className="truncate text-[11px] text-indigo-300">
                  {hoveredSnippetDesc}
                </span>
              )}
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <CodeEditor
                  rows={6}
                  ariaLabel={scriptTab === 'pre' ? 'Pre-request script' : 'Post-response script'}
                  tabSize={tabSize}
                  showLineNumbers={showLineNumbers}
                  autoClosePairs={autoClosePairs}
                  value={
                    scriptTab === 'pre'
                      ? (request.preRequestScript ?? '')
                      : (request.postResponseScript ?? '')
                  }
                  onChange={(val) =>
                    onChange(
                      scriptTab === 'pre'
                        ? { ...request, preRequestScript: val }
                        : { ...request, postResponseScript: val }
                    )
                  }
                  onSendShortcut={onSend}
                  placeholder={
                    scriptTab === 'pre'
                      ? '// Runs before request is sent\n// pm.environment.set("token", "abc");'
                      : '// Runs after response arrives\n// pm.test("Status is 200", () => pm.expect(pm.response.code).to.equal(200));'
                  }
                  className="text-amber-200"
                />
              </div>

              <div className="flex flex-col gap-1 rounded-md border border-zinc-800 bg-zinc-900/40 p-2">
                <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  Example Snippets (click to insert)
                </div>
                {(scriptTab === 'pre' ? PRE_SCRIPT_SNIPPETS : POST_SCRIPT_SNIPPETS).map(
                  (snip) => (
                    <button
                      key={snip.label}
                      type="button"
                      title={snip.desc}
                      onMouseEnter={() => setHoveredSnippetDesc(snip.desc)}
                      onMouseLeave={() => setHoveredSnippetDesc('')}
                      onClick={() =>
                        onChange(
                          scriptTab === 'pre'
                            ? {
                                ...request,
                                preRequestScript:
                                  (request.preRequestScript
                                    ? request.preRequestScript + '\n\n'
                                    : '') + snip.code,
                              }
                            : {
                                ...request,
                                postResponseScript:
                                  (request.postResponseScript
                                    ? request.postResponseScript + '\n\n'
                                    : '') + snip.code,
                              }
                        )
                      }
                      className="rounded border border-zinc-800/80 bg-zinc-950/60 px-2 py-1.5 text-left text-[11px] text-zinc-300 hover:border-indigo-500/50 hover:bg-zinc-900"
                    >
                      <div className="font-medium text-indigo-300">+ {snip.label}</div>
                      <div className="truncate text-[10px] text-zinc-500">{snip.desc}</div>
                    </button>
                  )
                )}
              </div>
            </div>
          </div>
        )}

        {subTab === 'schema' && (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 text-zinc-400">
                JSON Schema Contract Validation (automatically checks JSON response bodies on Send)
                <InfoHint
                  title="JSON Schema Validation"
                  align="left"
                  description="Checks response type, required keys, nested objects, and arrays on every Send. Tip: Send once and click 'Generate Schema' in the Response toolbar to auto-create one."
                  example={'{\n  "type": "object",\n  "required": ["id", "email"],\n  "properties": { "id": { "type": "string" } }\n}'}
                />
              </span>
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...request,
                    responseSchema: JSON.stringify(
                      {
                        type: 'object',
                        required: ['url'],
                        properties: {
                          url: { type: 'string' },
                        },
                      },
                      null,
                      2
                    ),
                  })
                }
                className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] text-indigo-300 hover:bg-zinc-800"
              >
                Insert Sample Schema
              </button>
            </div>
            <CodeEditor
              rows={7}
              value={request.responseSchema ?? ''}
              onChange={(responseSchema) => onChange({ ...request, responseSchema })}
              tabSize={tabSize}
              showLineNumbers={showLineNumbers}
              autoClosePairs={autoClosePairs}
              placeholder='{\n  "type": "object",\n  "required": ["id"],\n  "properties": { "id": { "type": "string" } }\n}'
              className="text-sky-200"
            />
          </div>
        )}
      </div>
    </div>
  );
}
