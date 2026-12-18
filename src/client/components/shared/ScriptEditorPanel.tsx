import { CodeEditor } from '../CodeEditor';

export interface ScriptSnippet {
  label: string;
  code: string;
}

const PRE_SNIPPETS: ScriptSnippet[] = [
  {
    label: 'Set Timestamp',
    code: `pm.environment.set("timestamp", String(Date.now()));`,
  },
  {
    label: 'Set Random Token',
    code: `pm.environment.set("nonce", Math.random().toString(36).slice(2));`,
  },
  {
    label: 'Log Request',
    code: `console.log("Sending request:", pm.request.method, pm.request.url);`,
  },
];

const POST_SNIPPETS: ScriptSnippet[] = [
  {
    label: 'Status 200',
    code: `pm.test("Status is 200", () => {\n  pm.expect(pm.response.status).toBe(200);\n});`,
  },
  {
    label: 'Response < 500ms',
    code: `pm.test("Response time < 500ms", () => {\n  pm.expect(pm.response.durationMs).toBeLessThan(500);\n});`,
  },
  {
    label: 'Save JSON Field',
    code: `const data = pm.response.json();\nif (data?.token) pm.environment.set("authToken", data.token);`,
  },
];

export function ScriptEditorPanel({
  phase,
  title,
  description,
  value,
  onChange,
  rows = 7,
  tabSize = 2,
  showLineNumbers = true,
  autoClosePairs = true,
}: {
  phase: 'pre' | 'post';
  title?: string;
  description?: string;
  value: string;
  onChange: (next: string) => void;
  rows?: number;
  tabSize?: number;
  showLineNumbers?: boolean;
  autoClosePairs?: boolean;
}) {
  const snippets = phase === 'pre' ? PRE_SNIPPETS : POST_SNIPPETS;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="font-semibold text-zinc-300">
            {title ?? (phase === 'pre' ? 'Pre-Request Script' : 'Post-Response Script')}
          </div>
          {description && <div className="text-[11px] text-zinc-500">{description}</div>}
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {snippets.map((s) => (
            <button
              key={s.label}
              type="button"
              onClick={() => onChange(value ? `${value}\n${s.code}` : s.code)}
              className="rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[10px] text-indigo-300 hover:border-indigo-500/40 hover:bg-zinc-800"
            >
              + {s.label}
            </button>
          ))}
        </div>
      </div>
      <CodeEditor
        rows={rows}
        value={value}
        onChange={onChange}
        tabSize={tabSize}
        showLineNumbers={showLineNumbers}
        autoClosePairs={autoClosePairs}
        className="text-amber-200"
      />
    </div>
  );
}
