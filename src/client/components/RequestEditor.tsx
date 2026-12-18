import { Braces, Code2, Copy, Gauge, KeyRound, Play, Save, Sparkles } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { HttpMethod, HttpRequestItem } from '../../shared/types';
import { api } from '../api';
import { CodeEditor } from './CodeEditor';
import { KeyValueEditor } from './KeyValueEditor';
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

interface RequestEditorProps {
  request: HttpRequestItem;
  isDirty: boolean;
  isSending: boolean;
  canSave: boolean;
  folderPath?: string;
  availableVars?: Record<string, string>;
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
  onChange,
  onSend,
  onSave,
  onOpenLoadTest,
  onPasteCurl,
}: RequestEditorProps) {
  const [subTab, setSubTab] = useState<'params' | 'path' | 'auth' | 'headers' | 'body' | 'scripts'>(
    'params'
  );
  const [scriptTab, setScriptTab] = useState<'pre' | 'post'>('pre');
  const [copiedCurl, setCopiedCurl] = useState(false);
  const [showMocks, setShowMocks] = useState(false);
  const [showCodeGen, setShowCodeGen] = useState(false);
  const [codeLang, setCodeLang] = useState<'curl' | 'fetch' | 'axios' | 'python' | 'go'>('fetch');
  const [mockVars, setMockVars] = useState<Array<{ name: string; description: string }>>([]);
  const [fetchingOAuth, setFetchingOAuth] = useState(false);
  const [urlFocused, setUrlFocused] = useState(false);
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
    const entries: Array<{ name: string; preview: string }> = [
      ...Object.entries(availableVars).map(([k, v]) => ({ name: k, preview: v || '(empty)' })),
      ...mockVars.map((m) => ({ name: m.name, preview: m.description })),
    ];
    return entries
      .filter((e) => e.name.toLowerCase().includes(urlVarQuery))
      .slice(0, 10);
  }, [urlVarQuery, availableVars, mockVars]);

  const insertUrlVar = (varName: string) => {
    const replaced = request.url.replace(/\{\{[^}]*$/, `{{${varName}}}`);
    onChange({ ...request, url: replaced });
  };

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
      {/* Top Title + Save/cURL Row */}
      <div className="flex items-center justify-between gap-3 border-b border-zinc-800/80 px-3 py-1.5">
        <input
          type="text"
          value={request.name}
          onChange={(e) => onChange({ ...request, name: e.target.value })}
          className="min-w-0 flex-1 bg-transparent text-xs font-semibold text-zinc-200 focus:outline-none"
          placeholder="Request Name"
        />
        <div className="relative flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowMocks((v) => !v)}
            className="inline-flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800"
            title="View dynamic per-request mock variables"
          >
            <Braces className="h-3 w-3 text-emerald-400" />
            Mock Vars
          </button>
          <button
            type="button"
            onClick={onOpenLoadTest}
            disabled={!request.url.trim()}
            className="inline-flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-amber-300 hover:bg-zinc-800 disabled:opacity-50"
            title="Run concurrent load test on this request"
          >
            <Gauge className="h-3 w-3" />
            Load Test
          </button>
          <button
            type="button"
            onClick={() => setShowCodeGen((v) => !v)}
            className="inline-flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800"
            title="Generate code snippet"
          >
            <Code2 className="h-3 w-3 text-sky-400" />
            Code
          </button>
          <button
            type="button"
            onClick={copyAsCurl}
            className="inline-flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800"
          >
            <Copy className="h-3 w-3" />
            {copiedCurl ? 'Copied!' : 'Copy cURL'}
          </button>
          {canSave && (
            <button
              type="button"
              onClick={onSave}
              className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 text-[11px] font-medium transition ${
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
            <div className="absolute right-0 top-8 z-30 w-[440px] rounded-lg border border-zinc-800 bg-zinc-950 p-3 shadow-xl">
              <div className="mb-2 flex items-center justify-between">
                <div className="flex gap-1 text-[11px]">
                  {(['fetch', 'axios', 'curl', 'python', 'go'] as const).map((lang) => (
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
              <div className="mt-2 flex justify-end">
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
          <input
            type="text"
            aria-label="Request URL"
            value={request.url}
            onFocus={() => setUrlFocused(true)}
            onBlur={() => setTimeout(() => setUrlFocused(false), 150)}
            onChange={(e) => {
              const val = e.target.value;
              if (val.trim().toLowerCase().startsWith('curl ')) {
                onPasteCurl(val);
              } else {
                onChange({ ...request, url: val });
              }
            }}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                onSend();
              }
            }}
            placeholder="https://api.example.com/v1/users or type {{ for variables..."
            className="w-full rounded-md border border-zinc-700 bg-zinc-900/70 px-3 py-2 font-mono text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-indigo-500 focus:outline-none"
          />

          {urlFocused && autocompleteItems.length > 0 && (
            <div className="absolute left-0 top-10 z-40 w-96 rounded-lg border border-zinc-800 bg-zinc-950 p-1.5 shadow-xl">
              <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                Insert Variable
              </div>
              {autocompleteItems.map((item) => (
                <button
                  key={item.name}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    insertUrlVar(item.name);
                  }}
                  className="flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-xs hover:bg-zinc-900"
                >
                  <code className="text-indigo-400">{`{{${item.name}}}`}</code>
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
      <div className="flex items-center gap-1 border-b border-zinc-800 px-3 text-xs">
        {(
          [
            ['params', `Params${enabledParamsCount ? ` (${enabledParamsCount})` : ''}`],
            ['path', `Path Vars${enabledPathCount ? ` (${enabledPathCount})` : ''}`],
            ['auth', `Auth${request.auth.type !== 'none' && request.auth.type !== 'inherit' ? ' •' : ''}`],
            ['headers', `Headers${enabledHeadersCount ? ` (${enabledHeadersCount})` : ''}`],
            ['body', `Body${request.body.mode !== 'none' ? ` (${request.body.mode})` : ''}`],
            ['scripts', `Scripts${hasScripts ? ' •' : ''}`],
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
            onChange={(params) => onChange({ ...request, params })}
            keyPlaceholder="Query Param"
            valuePlaceholder="Value"
            showDescription
          />
        )}

        {subTab === 'path' && (
          <div className="flex flex-col gap-2">
            <p className="text-[11px] text-zinc-500">
              Replaces <code className="text-zinc-300">:param</code> or{' '}
              <code className="text-zinc-300">{'{param}'}</code> placeholders in the URL.
            </p>
            <KeyValueEditor
              items={request.pathParams}
              onChange={(pathParams) => onChange({ ...request, pathParams })}
              keyPlaceholder="Path Variable"
              valuePlaceholder="Value"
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
                    {fetchingOAuth ? 'Fetching...' : 'Fetch Access Token'}
                  </button>
                  {request.auth.bearerToken && (
                    <span className="truncate font-mono text-[11px] text-emerald-400">
                      Token ready ({request.auth.bearerToken.slice(0, 18)}...)
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {subTab === 'headers' && (
          <KeyValueEditor
            items={request.headers}
            onChange={(headers) => onChange({ ...request, headers })}
            keyPlaceholder="Header"
            valuePlaceholder="Value"
            showDescription
          />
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
                    {fetchingOAuth ? 'Fetching...' : 'Fetch Access Token'}
                  </button>
                  {request.auth.bearerToken && (
                    <span className="truncate font-mono text-[11px] text-emerald-400">
                      Token ready ({request.auth.bearerToken.slice(0, 18)}...)
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {subTab === 'body' && (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3 text-xs">
                {(['none', 'json', 'raw', 'urlencoded', 'formdata', 'graphql'] as const).map(
                  (mode) => (
                    <label
                      key={mode}
                      className="inline-flex cursor-pointer items-center gap-1.5 text-zinc-300"
                    >
                      <input
                        type="radio"
                        name="bodyMode"
                        checked={request.body.mode === mode}
                        onChange={() =>
                          onChange({
                            ...request,
                            body: { ...request.body, mode },
                          })
                        }
                        className="accent-indigo-500"
                      />
                      <span className="uppercase">{mode}</span>
                    </label>
                  )
                )}
              </div>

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
                onChange={(formdata) =>
                  onChange({ ...request, body: { ...request.body, formdata } })
                }
              />
            )}

            {request.body.mode === 'graphql' && (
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
                    {fetchingOAuth ? 'Fetching...' : 'Fetch Access Token'}
                  </button>
                  {request.auth.bearerToken && (
                    <span className="truncate font-mono text-[11px] text-emerald-400">
                      Token ready ({request.auth.bearerToken.slice(0, 18)}...)
                    </span>
                  )}
                </div>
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
                  className={`rounded px-2.5 py-1 font-medium ${
                    scriptTab === 'post'
                      ? 'bg-zinc-800 text-zinc-100'
                      : 'text-zinc-500 hover:text-zinc-300'
                  }`}
                >
                  Post-Response (Tests){request.postResponseScript?.trim() ? ' •' : ''}
                </button>
              </div>

              <div className="flex items-center gap-1.5 text-[11px]">
                {scriptTab === 'pre' ? (
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        ...request,
                        preRequestScript:
                          (request.preRequestScript ? request.preRequestScript + '\n' : '') +
                          'pm.environment.set("timestamp", Date.now());\nconsole.log("Pre-request ran");',
                      })
                    }
                    className="rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-zinc-300 hover:bg-zinc-800"
                  >
                    + Set Env Var
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        onChange({
                          ...request,
                          postResponseScript:
                            (request.postResponseScript ? request.postResponseScript + '\n' : '') +
                            'pm.test("Status code is 200", () => {\n  pm.expect(pm.response.code).to.equal(200);\n});',
                        })
                      }
                      className="rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-zinc-300 hover:bg-zinc-800"
                    >
                      + Status 200 Test
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onChange({
                          ...request,
                          postResponseScript:
                            (request.postResponseScript ? request.postResponseScript + '\n' : '') +
                            'pm.test("Response is JSON object", () => {\n  const data = pm.response.json();\n  pm.expect(data).to.be.an("object");\n});',
                        })
                      }
                      className="rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-zinc-300 hover:bg-zinc-800"
                    >
                      + JSON Test
                    </button>
                  </>
                )}
              </div>
            </div>

            <CodeEditor
              rows={6}
              ariaLabel={scriptTab === 'pre' ? 'Pre-request script' : 'Post-response script'}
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
                    {fetchingOAuth ? 'Fetching...' : 'Fetch Access Token'}
                  </button>
                  {request.auth.bearerToken && (
                    <span className="truncate font-mono text-[11px] text-emerald-400">
                      Token ready ({request.auth.bearerToken.slice(0, 18)}...)
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
