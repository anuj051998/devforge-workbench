import yaml from 'js-yaml';
import { Copy, Sparkles, Upload, Wand2 } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import {
  EditorFindReplaceBar,
  useEditorFindShortcut,
} from '../../components/EditorFindReplaceBar';
import { ResizableSplit } from '../../components/ResizableSplit';
import { useToast } from '../../components/ToastProvider';
import { usePersistedToolState } from '../../state/toolStateStore';

export type FormatterLanguage = 'json' | 'sql' | 'xml' | 'css' | 'yaml';
type IndentStyle = '2' | '4' | 'tab';

const SAMPLES: Record<FormatterLanguage, string> = {
  json: '{"service":"orders-api","version":2,"healthy":true,"endpoints":["/orders","/orders/:id"],"limits":{"timeoutMs":5000,"retries":3}}',
  sql: 'select u.id, u.email, count(o.id) as order_count from users u left join orders o on o.user_id = u.id where u.active = 1 and o.amount > 50 group by u.id, u.email order by order_count desc limit 25;',
  xml: '<service name="orders-api"><version>2</version><endpoints><endpoint method="GET">/orders</endpoint><endpoint method="POST">/orders</endpoint></endpoints></service>',
  css: '.card{display:flex;flex-direction:column;gap:8px;padding:16px;border-radius:8px;background:#18181b;color:#f4f4f5}.card:hover{border-color:#6366f1}',
  yaml: 'service: orders-api\nversion: 2\nendpoints:\n  - /orders\n  - /orders/:id\nlimits:\n  timeoutMs: 5000\n  retries: 3\n',
};

function getIndentUnit(indent: IndentStyle): string {
  if (indent === '4') return '    ';
  if (indent === 'tab') return '\t';
  return '  ';
}

function formatSqlQuery(sql: string, indentUnit: string, minify: boolean): string {
  const collapsed = sql.replace(/\s+/g, ' ').trim();
  if (minify) return collapsed;

  const keywords = [
    'SELECT',
    'FROM',
    'WHERE',
    'INNER JOIN',
    'LEFT JOIN',
    'RIGHT JOIN',
    'FULL JOIN',
    'CROSS JOIN',
    'JOIN',
    'ON',
    'GROUP BY',
    'HAVING',
    'ORDER BY',
    'LIMIT',
    'OFFSET',
    'INSERT INTO',
    'VALUES',
    'UPDATE',
    'SET',
    'DELETE FROM',
    'UNION ALL',
    'UNION',
  ];
  let out = collapsed;
  for (const kw of keywords) {
    const re = new RegExp(`\\b${kw}\\b`, 'gi');
    out = out.replace(re, `\n${kw}`);
  }
  return out
    .replace(/^\n+/, '')
    .replace(/,\s*/g, `,\n${indentUnit}`)
    .replace(/\b(AND|OR)\b/gi, (m) => `\n${indentUnit}${m.toUpperCase()}`);
}

function formatXml(xml: string, indentUnit: string, minify: boolean): string {
  const clean = xml.replace(/>\s+</g, '><').trim();
  if (minify) return clean;

  const tokens = clean.replace(/(>)(<)(\/*)/g, '$1\n$2$3').split('\n');
  let depth = 0;
  const lines: string[] = [];
  for (const raw of tokens) {
    const token = raw.trim();
    if (!token) continue;
    if (/^<\/\w/.test(token)) {
      depth = Math.max(0, depth - 1);
    }
    lines.push(`${indentUnit.repeat(depth)}${token}`);
    if (
      /^<\w[^>]*[^/]>$/.test(token) &&
      !/^<\?/.test(token) &&
      !/^<!/.test(token) &&
      !token.includes('</')
    ) {
      depth += 1;
    }
  }
  return lines.join('\n');
}

function formatCss(css: string, indentUnit: string, minify: boolean): string {
  const clean = css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s*([{:;,}])\s*/g, '$1')
    .trim();
  if (minify) return clean.replace(/;}/g, '}');

  let out = '';
  let depth = 0;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (ch === '{') {
      depth += 1;
      out += ` {\n${indentUnit.repeat(depth)}`;
    } else if (ch === '}') {
      depth = Math.max(0, depth - 1);
      out = out.trimEnd() + `\n${indentUnit.repeat(depth)}}\n`;
      if (depth === 0) out += '\n';
    } else if (ch === ';') {
      out += `;\n${indentUnit.repeat(depth)}`;
    } else if (ch === ':' && depth > 0) {
      out += ': ';
    } else {
      out += ch;
    }
  }
  return out.trim();
}

export function CodeFormatter() {
  const { notify } = useToast();
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const {
    findOpen,
    showReplace,
    seedQuery,
    openFind,
    toggleReplace,
    closeFind,
    onFindKeyDown,
  } = useEditorFindShortcut(editorRef);

  const [lang, setLang] = usePersistedToolState<FormatterLanguage>('code-formatter', 'lang', 'json');
  const [action, setAction] = usePersistedToolState<'format' | 'minify'>('code-formatter', 'action', 'format');
  const [indent, setIndent] = usePersistedToolState<IndentStyle>('code-formatter', 'indent', '2');
  const [input, setInput] = usePersistedToolState('code-formatter', 'input', SAMPLES.json);

  const { output, error } = useMemo(() => {
    const unit = getIndentUnit(indent);
    const minify = action === 'minify';
    try {
      if (lang === 'json') {
        const parsed = JSON.parse(input);
        return {
          output: minify
            ? JSON.stringify(parsed)
            : JSON.stringify(parsed, null, indent === 'tab' ? '\t' : Number(indent)),
          error: null,
        };
      }
      if (lang === 'sql') {
        return { output: formatSqlQuery(input, unit, minify), error: null };
      }
      if (lang === 'xml') {
        return { output: formatXml(input, unit, minify), error: null };
      }
      if (lang === 'css') {
        return { output: formatCss(input, unit, minify), error: null };
      }
      const parsedYaml = yaml.load(input);
      if (minify) {
        return { output: JSON.stringify(parsedYaml), error: null };
      }
      return {
        output: yaml.dump(parsedYaml, {
          indent: indent === 'tab' ? 2 : Number(indent),
          lineWidth: 120,
        }),
        error: null,
      };
    } catch (err) {
      return {
        output: '',
        error: err instanceof Error ? err.message : `Invalid ${lang.toUpperCase()} input`,
      };
    }
  }, [input, lang, action, indent]);

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-zinc-950 [html.light_&]:bg-slate-50">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 px-4 py-2 [html.light_&]:border-slate-200 [html.light_&]:bg-white">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-indigo-400" />
          <span className="text-xs font-semibold text-zinc-100 [html.light_&]:text-slate-800">
            Code &amp; Data Formatter
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 p-0.5 text-xs [html.light_&]:border-slate-200 [html.light_&]:bg-slate-100">
            {(
              [
                ['json', 'JSON'],
                ['sql', 'SQL'],
                ['xml', 'XML/HTML'],
                ['css', 'CSS'],
                ['yaml', 'YAML'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setLang(id);
                  setInput(SAMPLES[id]);
                }}
                className={`rounded px-2.5 py-1 font-medium ${
                  lang === id
                    ? 'bg-indigo-600 text-white'
                    : 'text-zinc-400 hover:text-zinc-200 [html.light_&]:text-slate-600 [html.light_&]:hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 p-0.5 text-xs [html.light_&]:border-slate-200 [html.light_&]:bg-slate-100">
            {(['format', 'minify'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setAction(m)}
                className={`rounded px-2.5 py-1 font-medium capitalize ${
                  action === m
                    ? 'bg-emerald-600 text-white'
                    : 'text-zinc-400 hover:text-zinc-200 [html.light_&]:text-slate-600'
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          <select
            aria-label="Indentation"
            value={indent}
            onChange={(e) => setIndent(e.target.value as IndentStyle)}
            disabled={action === 'minify'}
            className="rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-200 disabled:opacity-40 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-800"
          >
            <option value="2">2 spaces</option>
            <option value="4">4 spaces</option>
            <option value="tab">Tab</option>
          </select>

          <label className="flex cursor-pointer items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-800 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-700">
            <Upload className="h-3.5 w-3.5" /> Load File
            <input
              type="file"
              accept=".json,.sql,.xml,.html,.css,.yaml,.yml,.txt"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                setInput(await f.text());
                notify(`Loaded ${f.name}`, 'success');
                e.target.value = '';
              }}
            />
          </label>

          <button
            type="button"
            onClick={() => {
              navigator.clipboard.writeText(output);
              notify('Copied formatted output', 'success');
            }}
            disabled={!output}
            className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-40 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-700"
          >
            <Copy className="h-3.5 w-3.5" /> Copy
          </button>
        </div>
      </div>

      <ResizableSplit
        storageKey="lp-split-code-formatter"
        left={
          <div className="flex h-full flex-col" onKeyDown={onFindKeyDown}>
            <div className="flex items-center justify-between bg-zinc-900/50 px-3 py-1.5 text-[11px] font-medium text-zinc-400 [html.light_&]:bg-slate-100 [html.light_&]:text-slate-600">
              <span>Input ({lang.toUpperCase()})</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={openFind}
                  title="Find & Replace (Ctrl+F / Ctrl+H)"
                  className="rounded px-1.5 py-0.5 text-[10px] text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 [html.light_&]:hover:bg-slate-200"
                >
                  Ctrl+F
                </button>
                <span className="flex items-center gap-1 text-[10px] text-zinc-500">
                  <Wand2 className="h-3 w-3" /> Live format
                </span>
              </div>
            </div>
            <EditorFindReplaceBar
              open={findOpen}
              showReplace={showReplace}
              onToggleReplace={toggleReplace}
              onClose={closeFind}
              text={input}
              onChangeText={setInput}
              textareaRef={editorRef}
              initialQuery={seedQuery}
            />
            <textarea
              ref={editorRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              spellCheck={false}
              className="flex-1 resize-none bg-zinc-950 p-3 font-mono text-xs text-zinc-200 focus:outline-none [html.light_&]:bg-white [html.light_&]:text-slate-900"
            />
          </div>
        }
        right={
          <div className="flex h-full flex-col overflow-auto p-3">
            {error ? (
              <div className="rounded border border-rose-500/40 bg-rose-500/10 p-3 font-mono text-xs text-rose-300 [html.light_&]:text-rose-700">
                {error}
              </div>
            ) : (
              <pre className="flex-1 overflow-auto rounded-lg border border-zinc-800 bg-zinc-900/40 p-3 font-mono text-xs text-emerald-300 [html.light_&]:border-slate-200 [html.light_&]:bg-white [html.light_&]:text-emerald-800">
                {output}
              </pre>
            )}
          </div>
        }
      />
    </div>
  );
}
