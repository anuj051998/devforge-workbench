import yaml from 'js-yaml';
import { ArrowLeftRight, Braces, ChevronDown, ChevronRight, Copy, Search, Upload, Wand2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  EditorFindReplaceBar,
  useEditorFindShortcut,
} from '../../components/EditorFindReplaceBar';
import { JsonHighlight } from '../../components/JsonHighlight';
import { ResizableSplit } from '../../components/ResizableSplit';
import { useToast } from '../../components/ToastProvider';
import { usePersistedToolState } from '../../state/toolStateStore';
import { type CodeToJsonLang, convertCodeToJson } from './codeToJson';

type CSharpAttrMode = 'system-text-json' | 'newtonsoft' | 'none';
type CSharpNamingMode = 'pascal' | 'camel' | 'original';
type CSharpIgnoreMode = 'none' | 'when-writing-null' | 'ignore-null-fields';

interface CSharpOptions {
  rootName: string;
  namespace: string;
  attrMode: CSharpAttrMode;
  naming: CSharpNamingMode;
  ignoreMode: CSharpIgnoreMode;
  useRecord: boolean;
  useSealed: boolean;
  useRequired: boolean;
  useArray: boolean;
  nullable: boolean;
  useInit: boolean;
  detectDatesGuids: boolean;
  docComments: boolean;
}

function evaluateSimplePath(data: unknown, expr: string): unknown {
  const clean = expr.trim().replace(/^\$\.?/, '');
  if (!clean) return data;
  const parts = clean
    .replace(/\[(\d+|\*)\]/g, '.$1')
    .split('.')
    .filter(Boolean);

  let current: unknown[] = [data];
  for (const part of parts) {
    const next: unknown[] = [];
    for (const item of current) {
      if (part === '*') {
        if (Array.isArray(item)) next.push(...item);
        else if (item && typeof item === 'object') {
          next.push(...Object.values(item as Record<string, unknown>));
        }
      } else if (Array.isArray(item) && /^\d+$/.test(part)) {
        const idx = Number(part);
        if (idx < item.length) next.push(item[idx]);
      } else if (item && typeof item === 'object' && part in item) {
        next.push((item as Record<string, unknown>)[part]);
      }
    }
    current = next;
  }
  return current.length === 1 ? current[0] : current;
}

function sampleHint(v: unknown): string {
  if (v === null || v === undefined) return 'nullable';
  if (Array.isArray(v)) return `array (${v.length} item${v.length === 1 ? '' : 's'})`;
  if (typeof v === 'object') return 'nested object';
  const s = JSON.stringify(v);
  return s.length > 36 ? `${s.slice(0, 33)}...` : s;
}

function generateTsInterface(val: unknown, name = 'RootObject', docComments = true): string {
  const lines: string[] = [];
  const seen = new Set<string>();

  const inferType = (v: unknown, hint: string): string => {
    if (v === null) return 'null';
    if (Array.isArray(v)) {
      if (v.length === 0) return 'unknown[]';
      const inner = inferType(v[0], `${hint}Item`);
      return `${inner}[]`;
    }
    if (typeof v === 'object') {
      const iface = hint.replace(/[^a-zA-Z0-9]/g, '') || 'SubObject';
      const pascal = iface.charAt(0).toUpperCase() + iface.slice(1);
      if (!seen.has(pascal)) {
        seen.add(pascal);
        const fields = Object.entries(v as Record<string, unknown>)
          .map(([k, fv]) => {
            const t = inferType(fv, k);
            const propName = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(k) ? k : JSON.stringify(k);
            const doc = docComments ? `  /** ${k} (${sampleHint(fv)}) */\n` : '';
            return `${doc}  ${propName}: ${t};`;
          })
          .join('\n');
        const clsDoc = docComments ? `/** Represents ${pascal} model. */\n` : '';
        lines.push(`${clsDoc}export interface ${pascal} {\n${fields}\n}`);
      }
      return pascal;
    }
    return typeof v;
  };

  inferType(val, name);
  return lines.reverse().join('\n\n');
}

function toCSharpIdentifier(
  raw: string,
  mode: CSharpNamingMode,
  fallback = 'Prop'
): string {
  if (mode === 'original') {
    const safe = raw.replace(/[^a-zA-Z0-9_]/g, '_');
    return /^\d/.test(safe) ? `_${safe}` : safe || fallback;
  }
  const pascal = raw
    .replace(/[^a-zA-Z0-9]+(.)/g, (_m, ch: string) => ch.toUpperCase())
    .replace(/[^a-zA-Z0-9]/g, '');
  if (!pascal) return fallback;
  const out =
    mode === 'camel'
      ? pascal.charAt(0).toLowerCase() + pascal.slice(1)
      : pascal.charAt(0).toUpperCase() + pascal.slice(1);
  return /^\d/.test(out) ? `_${out}` : out;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;

function generateCSharpClasses(val: unknown, opts: CSharpOptions): string {
  const classes: string[] = [];
  const seen = new Set<string>();
  const q = opts.nullable ? '?' : '';
  const setter = opts.useInit ? 'init' : 'set';
  const keyword = opts.useRecord ? 'record' : 'class';
  const sealedKw = opts.useSealed ? 'sealed ' : '';
  const reqKw = opts.useRequired ? 'required ' : '';
  let usesGuidOrDate = false;

  const inferType = (v: unknown, hint: string): string => {
    if (v === null || v === undefined) return 'object?';
    if (Array.isArray(v)) {
      if (v.length === 0) return opts.useArray ? 'object[]' : 'List<object>';
      const inner = inferType(v[0], `${hint}Item`);
      return opts.useArray ? `${inner}[]` : `List<${inner}>`;
    }
    if (typeof v === 'object') {
      const clsName = toCSharpIdentifier(hint, 'pascal', 'SubObject');
      if (!seen.has(clsName)) {
        seen.add(clsName);
        const props = Object.entries(v as Record<string, unknown>)
          .map(([k, fv]) => {
            const propName = toCSharpIdentifier(k, opts.naming);
            const csType = inferType(fv, toCSharpIdentifier(k, 'pascal'));
            const attrs: string[] = [];
            if (opts.attrMode === 'system-text-json') {
              attrs.push(`    [JsonPropertyName(${JSON.stringify(k)})]`);
            } else if (opts.attrMode === 'newtonsoft') {
              attrs.push(`    [JsonProperty(${JSON.stringify(k)})]`);
            }
            if (opts.ignoreMode === 'when-writing-null') {
              if (opts.attrMode === 'newtonsoft') {
                attrs.push('    [JsonProperty(NullValueHandling = NullValueHandling.Ignore)]');
              } else {
                attrs.push('    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]');
              }
            } else if (opts.ignoreMode === 'ignore-null-fields' && fv === null) {
              attrs.push('    [JsonIgnore]');
            }
            const attrBlock = attrs.length ? `${attrs.join('\n')}\n` : '';
            const xmlDoc = opts.docComments
              ? `    /// <summary>\n    /// Gets or sets ${k} (${sampleHint(fv)}).\n    /// </summary>\n`
              : '';
            return `${xmlDoc}${attrBlock}    public ${reqKw}${csType} ${propName} { get; ${setter}; }`;
          })
          .join('\n\n');
        const clsXml = opts.docComments
          ? `/// <summary>\n/// Represents ${clsName} model.\n/// </summary>\n`
          : '';
        classes.push(`${clsXml}public ${sealedKw}${keyword} ${clsName}\n{\n${props}\n}`);
      }
      return `${clsName}${q}`;
    }
    if (typeof v === 'boolean') return `bool${q}`;
    if (typeof v === 'number') return `${Number.isInteger(v) ? 'int' : 'double'}${q}`;
    if (typeof v === 'string' && opts.detectDatesGuids) {
      if (UUID_RE.test(v)) {
        usesGuidOrDate = true;
        return `Guid${q}`;
      }
      if (ISO_DATE_RE.test(v)) {
        usesGuidOrDate = true;
        return `DateTime${q}`;
      }
    }
    return `string${q}`;
  };

  const root = opts.rootName.trim() || 'RootObject';
  if (Array.isArray(val) && val.length > 0 && typeof val[0] === 'object') {
    inferType(val[0], root);
  } else {
    inferType(val, root);
  }

  const usings: string[] = [];
  if (usesGuidOrDate) usings.push('using System;');
  if (!opts.useArray) usings.push('using System.Collections.Generic;');
  if (
    opts.attrMode === 'system-text-json' ||
    opts.ignoreMode !== 'none'
  ) {
    if (opts.attrMode !== 'newtonsoft') {
      usings.push('using System.Text.Json.Serialization;');
    }
  }
  if (opts.attrMode === 'newtonsoft') {
    usings.push('using Newtonsoft.Json;');
  }

  const ns = opts.namespace.trim();
  const nsLine = ns ? `namespace ${ns};\n\n` : '';
  return `${usings.length ? `${usings.join('\n')}\n\n` : ''}${nsLine}${classes.reverse().join('\n\n')}`;
}

const CODE_TOKEN_RE =
  /(\/\/\/[^\n]*|\/\/[^\n]*|\/\*[\s\S]*?\*\/|#[^\n]*|"(?:\\.|[^"\\])*"|\b(?:using|namespace|public|private|protected|internal|sealed|required|class|record|struct|interface|export|type|get|set|init|string|int|double|bool|object|DateTime|Guid|number|boolean|unknown|null|void|List)\b|\[[A-Za-z0-9_]+(?:\([^\]]*\))?\]|\b[A-Z][A-Za-z0-9_]*\b|-?\d+(?:\.\d+)?)/g;

function CodeSyntaxHighlight({
  code,
  lang,
}: {
  code: string;
  lang: 'csharp' | 'ts' | 'yaml';
}) {
  const nodes = useMemo(() => {
    if (lang === 'yaml') {
      return code.split('\n').map((line, i) => {
        const idx = line.indexOf(':');
        if (idx > 0 && !line.trimStart().startsWith('-')) {
          return (
            <div key={i}>
              <span className="text-sky-400">{line.slice(0, idx + 1)}</span>
              <span className="text-emerald-300">{line.slice(idx + 1)}</span>
            </div>
          );
        }
        return (
          <div key={i} className="text-amber-300">
            {line || ' '}
          </div>
        );
      });
    }

    const parts: React.ReactNode[] = [];
    let last = 0;
    let m: RegExpExecArray | null;
    CODE_TOKEN_RE.lastIndex = 0;

    while ((m = CODE_TOKEN_RE.exec(code)) !== null) {
      if (m.index > last) {
        parts.push(
          <span key={`t-${last}`} className="text-zinc-300">
            {code.slice(last, m.index)}
          </span>
        );
      }
      const tok = m[0];
      let cls = 'text-zinc-200';
      if (tok.startsWith('//')) cls = 'text-zinc-500 italic';
      else if (tok.startsWith('"')) cls = 'text-emerald-400';
      else if (tok.startsWith('[')) cls = 'text-amber-300';
      else if (
        /^(using|namespace|public|private|protected|internal|sealed|required|class|record|struct|interface|export|type|get|set|init)$/.test(
          tok
        )
      ) {
        cls = 'text-violet-400 font-medium';
      } else if (
        /^(string|int|double|bool|object|DateTime|Guid|number|boolean|unknown|null|void|List)$/.test(
          tok
        )
      ) {
        cls = 'text-sky-400';
      } else if (/^-?\d/.test(tok)) {
        cls = 'text-amber-300';
      } else if (/^[A-Z]/.test(tok)) {
        cls = 'text-cyan-300';
      }

      parts.push(
        <span key={`k-${m.index}`} className={cls}>
          {tok}
        </span>
      );
      last = m.index + tok.length;
    }

    if (last < code.length) {
      parts.push(
        <span key={`e-${last}`} className="text-zinc-300">
          {code.slice(last)}
        </span>
      );
    }
    return parts;
  }, [code, lang]);

  return (
    <pre className="flex-1 overflow-auto rounded-lg border border-zinc-800 bg-zinc-900/40 p-3 font-mono text-xs leading-relaxed">
      {nodes}
    </pre>
  );
}

function TreeNode({
  label,
  value,
  depth = 0,
}: {
  label: string;
  value: unknown;
  depth?: number;
}) {
  const [open, setOpen] = useState(depth < 2);
  const isObject = value !== null && typeof value === 'object';

  if (!isObject) {
    const color =
      typeof value === 'string'
        ? 'text-emerald-300'
        : typeof value === 'number'
          ? 'text-amber-300'
          : typeof value === 'boolean'
            ? 'text-sky-300'
            : 'text-zinc-500';
    return (
      <div className="flex items-center gap-1.5 py-0.5 pl-4 font-mono text-xs">
        <span className="text-indigo-300">{label}:</span>
        <span className={color}>{JSON.stringify(value)}</span>
      </div>
    );
  }

  const entries = Array.isArray(value)
    ? value.map((v, i) => [String(i), v] as const)
    : Object.entries(value as Record<string, unknown>);

  return (
    <div className="font-mono text-xs">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-1 rounded px-1 py-0.5 text-left hover:bg-zinc-900"
      >
        {open ? (
          <ChevronDown className="h-3.5 w-3.5 text-zinc-500" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5 text-zinc-500" />
        )}
        <span className="text-indigo-300">{label}</span>
        <span className="text-zinc-500">
          {Array.isArray(value) ? `[${entries.length}]` : `{${entries.length}}`}
        </span>
      </button>
      {open && (
        <div className="ml-3 border-l border-zinc-800 pl-2">
          {entries.map(([k, v]) => (
            <TreeNode key={k} label={k} value={v} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  );
}

function generatePythonPydantic(val: unknown, rootName = 'RootObject', docComments = true): string {
  const classes: string[] = [];
  const seen = new Set<string>();
  const inferType = (v: unknown, hint: string): string => {
    if (v === null || v === undefined) return 'Optional[Any] = None';
    if (Array.isArray(v)) {
      return v.length ? `List[${inferType(v[0], `${hint}Item`)}]` : 'List[Any]';
    }
    if (typeof v === 'object') {
      const cls = toCSharpIdentifier(hint, 'pascal', 'SubObject');
      if (!seen.has(cls)) {
        seen.add(cls);
        const fields = Object.entries(v as Record<string, unknown>)
          .map(([k, fv]) => {
            const cmt = docComments ? `  # ${k} (${sampleHint(fv)})` : '';
            return `    ${k.replace(/[^a-zA-Z0-9_]/g, '_')}: ${inferType(fv, k)}${cmt}`;
          })
          .join('\n');
        const clsDoc = docComments ? `    """Represents ${cls} model."""\n` : '';
        classes.push(`class ${cls}(BaseModel):\n${clsDoc}${fields || '    pass'}`);
      }
      return cls;
    }
    if (typeof v === 'boolean') return 'bool';
    if (typeof v === 'number') return Number.isInteger(v) ? 'int' : 'float';
    return 'str';
  };
  inferType(Array.isArray(val) && val[0] ? val[0] : val, rootName);
  return `from typing import Any, List, Optional\nfrom pydantic import BaseModel\n\n${classes.join('\n\n')}`;
}

function generateGoStruct(val: unknown, rootName = 'RootObject', docComments = true): string {
  const structs: string[] = [];
  const seen = new Set<string>();
  const inferType = (v: unknown, hint: string): string => {
    if (v === null || v === undefined) return 'any';
    if (Array.isArray(v)) {
      return v.length ? `[]${inferType(v[0], `${hint}Item`)}` : '[]any';
    }
    if (typeof v === 'object') {
      const cls = toCSharpIdentifier(hint, 'pascal', 'SubObject');
      if (!seen.has(cls)) {
        seen.add(cls);
        const fields = Object.entries(v as Record<string, unknown>)
          .map(([k, fv]) => {
            const goName = toCSharpIdentifier(k, 'pascal');
            const cmt = docComments ? `\t// ${goName} represents ${k} (${sampleHint(fv)}).\n` : '';
            return `${cmt}\t${goName} ${inferType(fv, k)} \`json:"${k}"\``;
          })
          .join('\n');
        const clsDoc = docComments ? `// ${cls} represents the ${cls} model.\n` : '';
        structs.push(`${clsDoc}type ${cls} struct {\n${fields}\n}`);
      }
      return cls;
    }
    if (typeof v === 'boolean') return 'bool';
    if (typeof v === 'number') return Number.isInteger(v) ? 'int' : 'float64';
    return 'string';
  };
  inferType(Array.isArray(val) && val[0] ? val[0] : val, rootName);
  return structs.reverse().join('\n\n');
}

function generateJavaPojo(val: unknown, rootName = 'RootObject', docComments = true): string {
  const classes: string[] = [];
  const seen = new Set<string>();
  const inferType = (v: unknown, hint: string): string => {
    if (v === null || v === undefined) return 'Object';
    if (Array.isArray(v)) {
      return v.length ? `List<${inferType(v[0], `${hint}Item`)}>` : 'List<Object>';
    }
    if (typeof v === 'object') {
      const cls = toCSharpIdentifier(hint, 'pascal', 'SubObject');
      if (!seen.has(cls)) {
        seen.add(cls);
        const fields = Object.entries(v as Record<string, unknown>)
          .map(([k, fv]) => {
            const doc = docComments ? `    /** ${k} (${sampleHint(fv)}). */\n` : '';
            return `${doc}    private ${inferType(fv, k)} ${toCSharpIdentifier(k, 'camel')};`;
          })
          .join('\n');
        const clsDoc = docComments ? `/**\n * Represents ${cls} model.\n */\n` : '';
        classes.push(`${clsDoc}public class ${cls} {\n${fields}\n}`);
      }
      return cls;
    }
    if (typeof v === 'boolean') return 'boolean';
    if (typeof v === 'number') return Number.isInteger(v) ? 'int' : 'double';
    return 'String';
  };
  inferType(Array.isArray(val) && val[0] ? val[0] : val, rootName);
  return `import java.util.List;\n\n${classes.reverse().join('\n\n')}`;
}

function generateSqlCreateTable(val: unknown, tableName = 'root_table', docComments = true): string {
  const sample = Array.isArray(val) ? val[0] : val;
  if (!sample || typeof sample !== 'object') return '-- Provide a JSON object or array of objects';
  const entries = Object.entries(sample as Record<string, unknown>);
  const cols = entries.map(([k, v], idx) => {
    let sqlType = 'NVARCHAR(MAX)';
    if (typeof v === 'boolean') sqlType = 'BIT';
    else if (typeof v === 'number') sqlType = Number.isInteger(v) ? 'INT' : 'DECIMAL(18, 4)';
    else if (typeof v === 'string' && UUID_RE.test(v)) sqlType = 'UNIQUEIDENTIFIER';
    else if (typeof v === 'string' && ISO_DATE_RE.test(v)) sqlType = 'DATETIME2';
    const comma = idx < entries.length - 1 ? ',' : '';
    const cmt = docComments ? ` -- ${sampleHint(v)}` : '';
    return `  [${k}] ${sqlType} NULL${comma}${cmt}`;
  });
  const safeName = tableName.replace(/[^a-zA-Z0-9_]/g, '_');
  const header = docComments ? `-- Auto-generated schema for ${safeName}\n` : '';
  return `${header}CREATE TABLE [${safeName}] (\n${cols.join('\n')}\n);`;
}

export function JsonExplorer({
  initialJson,
  seedKey,
}: {
  initialJson?: string;
  seedKey?: number;
}) {
  const { notify } = useToast();
  const [input, setInput] = useState(
    initialJson ||
      '{\n  "service": "orders-api",\n  "version": 2,\n  "items": [\n    { "id": 1, "sku": "PRO-1", "price": 49.99 },\n    { "id": 2, "sku": "ENT-9", "price": 199.0 }\n  ]\n}'
  );

  useEffect(() => {
    if (initialJson) setInput(initialJson);
  }, [initialJson, seedKey]);

  const [direction, setDirection] = usePersistedToolState<'json-to-code' | 'code-to-json'>('json', 'direction', 'json-to-code');
  const [codeInput, setCodeInput] = usePersistedToolState(
    'json',
    'codeInput',
    `export interface UserProfile {\n  id: string;\n  name: string;\n  email: string;\n  isActive: boolean;\n  roles: string[];\n}`
  );
  const [codeLang, setCodeLang] = usePersistedToolState<CodeToJsonLang>('json', 'codeLang', 'auto');
  const [pathExpr, setPathExpr] = usePersistedToolState('json', 'pathExpr', '$.items[*].sku');
  const [viewMode, setViewMode] = usePersistedToolState<
    'csharp' | 'ts' | 'python' | 'go' | 'java' | 'sql' | 'yaml' | 'tree'
  >('json', 'viewMode', 'csharp');
  const [csOpts, setCsOpts] = useState<CSharpOptions>({
    rootName: 'RootObject',
    namespace: '',
    attrMode: 'system-text-json',
    naming: 'pascal',
    ignoreMode: 'none',
    useRecord: false,
    useSealed: false,
    useRequired: false,
    useArray: false,
    nullable: false,
    useInit: false,
    detectDatesGuids: true,
    docComments: true,
  });

  const highlightScrollRef = useRef<HTMLDivElement>(null);
  const inputEditorRef = useRef<HTMLTextAreaElement>(null);
  const {
    findOpen,
    showReplace,
    seedQuery,
    openFind,
    toggleReplace,
    closeFind,
    onFindKeyDown,
  } = useEditorFindShortcut(inputEditorRef);

  const { parsed, error } = useMemo(() => {
    try {
      return { parsed: JSON.parse(input), error: null };
    } catch {
      try {
        return { parsed: yaml.load(input), error: null };
      } catch (e) {
        return {
          parsed: null,
          error: e instanceof Error ? e.message : 'Invalid JSON / YAML',
        };
      }
    }
  }, [input]);

  const queryResult = useMemo(() => {
    if (parsed === null || parsed === undefined) return null;
    try {
      return evaluateSimplePath(parsed, pathExpr);
    } catch {
      return null;
    }
  }, [parsed, pathExpr]);

  const outputText = useMemo(() => {
    if (parsed === null || parsed === undefined) return '';
    if (viewMode === 'csharp') return generateCSharpClasses(parsed, csOpts);
    if (viewMode === 'ts') return generateTsInterface(parsed, csOpts.rootName, csOpts.docComments);
    if (viewMode === 'python') return generatePythonPydantic(parsed, csOpts.rootName, csOpts.docComments);
    if (viewMode === 'go') return generateGoStruct(parsed, csOpts.rootName, csOpts.docComments);
    if (viewMode === 'java') return generateJavaPojo(parsed, csOpts.rootName, csOpts.docComments);
    if (viewMode === 'sql') return generateSqlCreateTable(parsed, csOpts.rootName, csOpts.docComments);
    if (viewMode === 'yaml') return yaml.dump(parsed);
    return JSON.stringify(queryResult, null, 2);
  }, [parsed, viewMode, queryResult, csOpts]);

  const codeToJsonResult = useMemo(() => {
    if (direction !== 'code-to-json') {
      return { json: '', detectedLang: 'ts' as const, error: null };
    }
    return convertCodeToJson(codeInput, codeLang);
  }, [direction, codeInput, codeLang]);

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-zinc-950 [html.light_&]:bg-slate-50">
      {/* Primary Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 px-4 py-2 [html.light_&]:border-slate-200 [html.light_&]:bg-white">
        <div className="flex items-center gap-2">
          <Braces className="h-4 w-4 text-sky-400" />
          <div className="flex rounded border border-zinc-800 bg-zinc-900 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setDirection('json-to-code')}
              className={`rounded px-2 py-0.5 font-medium ${
                direction === 'json-to-code'
                  ? 'bg-indigo-600 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              JSON → Code
            </button>
            <button
              type="button"
              onClick={() => setDirection('code-to-json')}
              className={`rounded px-2 py-0.5 font-medium ${
                direction === 'code-to-json'
                  ? 'bg-indigo-600 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Code → JSON
            </button>
          </div>
          {direction === 'json-to-code' ? (
            <>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-zinc-500" />
                <input
                  type="text"
                  value={pathExpr}
                  onChange={(e) => setPathExpr(e.target.value)}
                  placeholder="JSONPath e.g. $.items[*].sku"
                  className="w-56 rounded border border-zinc-800 bg-zinc-900 py-1 pl-8 pr-2.5 font-mono text-xs text-zinc-100 focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  if (parsed !== null && parsed !== undefined) {
                    setInput(JSON.stringify(parsed, null, 2));
                  }
                }}
                className="flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-300 hover:bg-zinc-800"
              >
                <Wand2 className="h-3.5 w-3.5 text-indigo-400" /> Format
              </button>
              <label className="flex cursor-pointer items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-300 hover:bg-zinc-800">
                <Upload className="h-3.5 w-3.5 text-sky-400" />
                <span>Load</span>
                <input
                  type="file"
                  accept=".json,.yaml,.yml,.txt"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (file) setInput(await file.text());
                    e.target.value = '';
                  }}
                />
              </label>
            </>
          ) : (
            <>
              <select
                value={codeLang}
                onChange={(e) => setCodeLang(e.target.value as CodeToJsonLang)}
                className="rounded border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200"
              >
                <option value="auto">Auto-Detect ({codeToJsonResult.detectedLang.toUpperCase()})</option>
                <option value="ts">TypeScript</option>
                <option value="csharp">C#</option>
                <option value="python">Python (Pydantic)</option>
                <option value="go">Go Struct</option>
                <option value="java">Java POJO</option>
                <option value="sql">SQL Table</option>
              </select>
              <button
                type="button"
                onClick={() => {
                  if (codeToJsonResult.json) {
                    setInput(codeToJsonResult.json);
                    setDirection('json-to-code');
                    notify('Loaded generated JSON into JSON → Code', 'success');
                  }
                }}
                className="flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-300 hover:bg-zinc-800"
              >
                <ArrowLeftRight className="h-3.5 w-3.5 text-indigo-400" /> Use in JSON → Code
              </button>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {direction === 'json-to-code' &&
            (
              [
                ['csharp', 'C#'],
                ['ts', 'TS'],
                ['python', 'Python'],
                ['go', 'Go'],
                ['java', 'Java'],
                ['sql', 'SQL'],
                ['yaml', 'YAML'],
                ['tree', 'Tree'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setViewMode(id)}
                className={`rounded px-2.5 py-1 text-xs font-medium ${
                  viewMode === id
                    ? 'bg-indigo-600 text-white'
                    : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {label}
              </button>
            ))}
          <button
            type="button"
            onClick={() => {
              const txt = direction === 'code-to-json' ? codeToJsonResult.json : outputText;
              navigator.clipboard.writeText(txt);
              notify('Copied output', 'success');
            }}
            className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-800"
          >
            <Copy className="h-3.5 w-3.5" /> Copy
          </button>
        </div>
      </div>

      {/* C# Options Bar */}
      {direction === 'json-to-code' && viewMode === 'csharp' && (
        <div className="flex flex-wrap items-center gap-3 border-b border-zinc-800/80 bg-zinc-900/40 px-4 py-2 text-xs text-zinc-300">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-zinc-500">Root:</span>
            <input
              type="text"
              value={csOpts.rootName}
              onChange={(e) =>
                setCsOpts((o) => ({ ...o, rootName: e.target.value }))
              }
              className="w-24 rounded border border-zinc-800 bg-zinc-950 px-2 py-0.5 font-mono text-[11px] text-zinc-100"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-zinc-500">Namespace:</span>
            <input
              type="text"
              value={csOpts.namespace}
              onChange={(e) =>
                setCsOpts((o) => ({ ...o, namespace: e.target.value }))
              }
              placeholder="Optional"
              className="w-28 rounded border border-zinc-800 bg-zinc-950 px-2 py-0.5 font-mono text-[11px] text-zinc-100 placeholder-zinc-600"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-zinc-500">Attribute:</span>
            <select
              value={csOpts.attrMode}
              onChange={(e) =>
                setCsOpts((o) => ({
                  ...o,
                  attrMode: e.target.value as CSharpAttrMode,
                }))
              }
              className="rounded border border-zinc-800 bg-zinc-950 px-2 py-0.5 text-[11px] text-zinc-200"
            >
              <option value="system-text-json">[JsonPropertyName]</option>
              <option value="newtonsoft">[JsonProperty]</option>
              <option value="none">None</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-zinc-500">JsonIgnore:</span>
            <select
              value={csOpts.ignoreMode}
              onChange={(e) =>
                setCsOpts((o) => ({
                  ...o,
                  ignoreMode: e.target.value as CSharpIgnoreMode,
                }))
              }
              className="rounded border border-zinc-800 bg-zinc-950 px-2 py-0.5 text-[11px] text-zinc-200"
            >
              <option value="none">None</option>
              <option value="when-writing-null">WhenWritingNull</option>
              <option value="ignore-null-fields">[JsonIgnore] on null</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-zinc-500">Naming:</span>
            <select
              value={csOpts.naming}
              onChange={(e) =>
                setCsOpts((o) => ({
                  ...o,
                  naming: e.target.value as CSharpNamingMode,
                }))
              }
              className="rounded border border-zinc-800 bg-zinc-950 px-2 py-0.5 text-[11px] text-zinc-200"
            >
              <option value="pascal">PascalCase</option>
              <option value="camel">camelCase</option>
              <option value="original">Original</option>
            </select>
          </div>

          <label className="flex cursor-pointer items-center gap-1 text-[11px]">
            <input
              type="checkbox"
              checked={csOpts.useRecord}
              onChange={(e) =>
                setCsOpts((o) => ({ ...o, useRecord: e.target.checked }))
              }
            />
            <span>record</span>
          </label>

          <label className="flex cursor-pointer items-center gap-1 text-[11px]">
            <input
              type="checkbox"
              checked={csOpts.useSealed}
              onChange={(e) =>
                setCsOpts((o) => ({ ...o, useSealed: e.target.checked }))
              }
            />
            <span>sealed</span>
          </label>

          <label className="flex cursor-pointer items-center gap-1 text-[11px]">
            <input
              type="checkbox"
              checked={csOpts.useRequired}
              onChange={(e) =>
                setCsOpts((o) => ({ ...o, useRequired: e.target.checked }))
              }
            />
            <span>required</span>
          </label>

          <label className="flex cursor-pointer items-center gap-1 text-[11px]">
            <input
              type="checkbox"
              checked={csOpts.detectDatesGuids}
              onChange={(e) =>
                setCsOpts((o) => ({ ...o, detectDatesGuids: e.target.checked }))
              }
            />
            <span>DateTime/Guid</span>
          </label>

          <label className="flex cursor-pointer items-center gap-1 text-[11px]">
            <input
              type="checkbox"
              checked={csOpts.useArray}
              onChange={(e) =>
                setCsOpts((o) => ({ ...o, useArray: e.target.checked }))
              }
            />
            <span>T[] instead of List&lt;T&gt;</span>
          </label>

          <label className="flex cursor-pointer items-center gap-1 text-[11px]">
            <input
              type="checkbox"
              checked={csOpts.nullable}
              onChange={(e) =>
                setCsOpts((o) => ({ ...o, nullable: e.target.checked }))
              }
            />
            <span>Nullable (?)</span>
          </label>

          <label className="flex cursor-pointer items-center gap-1 text-[11px]">
            <input
              type="checkbox"
              checked={csOpts.useInit}
              onChange={(e) =>
                setCsOpts((o) => ({ ...o, useInit: e.target.checked }))
              }
            />
            <span>init setter</span>
          </label>

          <label className="flex cursor-pointer items-center gap-1 text-[11px]">
            <input
              type="checkbox"
              checked={csOpts.docComments}
              onChange={(e) =>
                setCsOpts((o) => ({ ...o, docComments: e.target.checked }))
              }
            />
            <span>XML / Doc Comments</span>
          </label>
        </div>
      )}

      {/* Split Editor + Highlighted Output */}
      {direction === 'code-to-json' ? (
        <ResizableSplit
          storageKey="lp-split-code-to-json"
          left={
            <div className="flex h-full flex-col overflow-hidden">
              <div className="flex items-center justify-between bg-zinc-900/50 px-3 py-1.5 text-[11px] font-medium text-zinc-400">
                <span>Input Code (TS / C# / Python / Go / Java / SQL)</span>
                <span className="text-[10px] text-zinc-500">
                  Detected: {codeToJsonResult.detectedLang.toUpperCase()}
                </span>
              </div>
              <textarea
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value)}
                spellCheck={false}
                className="flex-1 resize-none bg-zinc-950 p-3 font-mono text-xs leading-relaxed text-zinc-100 focus:outline-none"
              />
            </div>
          }
          right={
            <div className="flex h-full flex-col overflow-auto p-3">
              {codeToJsonResult.error ? (
                <div className="rounded border border-rose-500/40 bg-rose-500/10 p-3 font-mono text-xs text-rose-300">
                  {codeToJsonResult.error}
                </div>
              ) : (
                <JsonHighlight code={codeToJsonResult.json} fontSize={12} />
              )}
            </div>
          }
        />
      ) : (
      <ResizableSplit
        storageKey="lp-split-json-explorer"
        left={
          <div className="flex h-full flex-col overflow-hidden" onKeyDown={onFindKeyDown}>
            <div className="flex items-center justify-between bg-zinc-900/50 px-3 py-1.5 text-[11px] font-medium text-zinc-400">
              <span>Input JSON / YAML (Syntax Highlighted)</span>
              <button
                type="button"
                onClick={openFind}
                title="Find & Replace (Ctrl+F / Ctrl+H)"
                className="rounded px-1.5 py-0.5 text-[10px] text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
              >
                Ctrl+F Find / Replace
              </button>
            </div>
            <EditorFindReplaceBar
              open={findOpen}
              showReplace={showReplace}
              onToggleReplace={toggleReplace}
              onClose={closeFind}
              text={input}
              onChangeText={setInput}
              textareaRef={inputEditorRef}
              initialQuery={seedQuery}
            />
            <div className="relative flex-1 overflow-hidden bg-zinc-950">
              <div
                ref={highlightScrollRef}
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 overflow-hidden p-3"
              >
                <JsonHighlight code={input} fontSize={12} wordWrap={false} />
              </div>
              <textarea
                ref={inputEditorRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onScroll={(e) => {
                  if (highlightScrollRef.current) {
                    highlightScrollRef.current.scrollTop = e.currentTarget.scrollTop;
                    highlightScrollRef.current.scrollLeft = e.currentTarget.scrollLeft;
                  }
                }}
                spellCheck={false}
                className="relative z-10 h-full w-full resize-none bg-transparent p-3 font-mono text-xs leading-relaxed text-transparent caret-zinc-100 focus:outline-none"
              />
            </div>
          </div>
        }
        right={
          <div className="flex h-full flex-col overflow-auto p-3">
          {error ? (
            <div className="rounded border border-rose-500/40 bg-rose-500/10 p-3 font-mono text-xs text-rose-300">
              {error}
            </div>
          ) : viewMode === 'tree' ? (
            <div className="space-y-4">
              {pathExpr.trim() && (
                <div className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-3">
                  <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    Path Query Result ({pathExpr})
                  </div>
                  <JsonHighlight
                    code={JSON.stringify(queryResult, null, 2) ?? ''}
                    fontSize={12}
                  />
                </div>
              )}
              <div className="rounded-lg border border-zinc-800 bg-zinc-900/30 p-3">
                <TreeNode label="root" value={parsed} />
              </div>
            </div>
          ) : (
            <CodeSyntaxHighlight
              code={outputText}
              lang={viewMode === 'yaml' ? 'yaml' : viewMode === 'ts' ? 'ts' : 'csharp'}
            />
          )}
          </div>
        }
      />
      )}
    </div>
  );
}
