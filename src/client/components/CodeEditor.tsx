import { closeBrackets } from '@codemirror/autocomplete';
import { html } from '@codemirror/lang-html';
import { javascript } from '@codemirror/lang-javascript';
import { json } from '@codemirror/lang-json';
import { markdown } from '@codemirror/lang-markdown';
import { sql } from '@codemirror/lang-sql';
import { xml } from '@codemirror/lang-xml';
import { indentUnit } from '@codemirror/language';
import { linter, lintGutter, type Diagnostic } from '@codemirror/lint';
import { Compartment, EditorState, Prec } from '@codemirror/state';
import { oneDark } from '@codemirror/theme-one-dark';
import {
  Decoration,
  EditorView,
  hoverTooltip,
  keymap,
  lineNumbers,
  MatchDecorator,
  placeholder as cmPlaceholder,
  ViewPlugin,
  type DecorationSet,
  type ViewUpdate,
} from '@codemirror/view';
import { basicSetup } from 'codemirror';
import { AlertCircle } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { DYNAMIC_VAR_DESCRIPTIONS } from './shared/RichTooltip';

export interface CodeEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  rows?: number;
  className?: string;
  onSendShortcut?: () => void;
  ariaLabel?: string;
  tabSize?: number;
  showLineNumbers?: boolean;
  autoClosePairs?: boolean;
  language?: 'json' | 'text' | 'javascript' | 'graphql' | 'xml' | 'html' | 'sql' | 'markdown';
  availableVars?: Record<string, string>;
  fullHeight?: boolean;
}

function validateTemplatedJson(raw: string): { pos: number; line: number; message: string } | null {
  if (!raw.trim()) return null;
  const sanitized = raw
    .replace(/"[^"]*\{\{[^}]+\}\}[^"]*"/g, (m) => `"${'_'.repeat(Math.max(1, m.length - 2))}"`)
    .replace(/\{\{[^}]+\}\}/g, (m) => '0'.repeat(m.length));
  try {
    JSON.parse(sanitized);
    return null;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Invalid JSON';
    const posMatch = msg.match(/position\s+(\d+)/i);
    if (posMatch) {
      const pos = Math.min(raw.length, Number(posMatch[1]));
      const line = raw.slice(0, pos).split('\n').length;
      return { pos, line, message: msg };
    }
    const lineColMatch = msg.match(/line\s+(\d+)/i);
    const line = lineColMatch ? Number(lineColMatch[1]) : 1;
    return { pos: 0, line, message: msg };
  }
}

function getLangExtension(lang: CodeEditorProps['language']) {
  switch (lang) {
    case 'json':
      return json();
    case 'javascript':
      return javascript();
    case 'sql':
      return sql();
    case 'markdown':
      return markdown();
    case 'xml':
      return xml();
    case 'html':
      return html();
    default:
      return [];
  }
}

const lightThemeExtension = EditorView.theme(
  {
    '&': {
      backgroundColor: '#ffffff',
      color: '#0f172a',
    },
    '.cm-gutters': {
      backgroundColor: '#f8fafc',
      color: '#64748b',
      borderRight: '1px solid #e2e8f0',
    },
    '.cm-activeLine': {
      backgroundColor: '#f1f5f9',
    },
    '.cm-activeLineGutter': {
      backgroundColor: '#e2e8f0',
    },
    '.cm-cursor': {
      borderLeftColor: '#0f172a',
    },
  },
  { dark: false }
);

function buildVarExtension(varsRef: React.MutableRefObject<Record<string, string> | undefined>) {
  const decorator = new MatchDecorator({
    regexp: /\{\{([^}]+)\}\}/g,
    decoration: (match) => {
      const varName = match[1].trim();
      const vars = varsRef.current;
      const isDyn = varName.startsWith('$');
      const resolved =
        isDyn ||
        !vars ||
        (Object.prototype.hasOwnProperty.call(vars, varName) &&
          vars[varName] !== undefined &&
          vars[varName] !== '');
      return Decoration.mark({
        class: resolved
          ? 'cm-lp-var-ok'
          : 'cm-lp-var-missing',
      });
    },
  });

  const plugin = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.decorations = decorator.createDeco(view);
      }
      update(update: ViewUpdate) {
        if (update.docChanged || update.viewportChanged) {
          this.decorations = decorator.updateDeco(update, this.decorations);
        }
      }
    },
    { decorations: (v) => v.decorations }
  );

  const tooltip = hoverTooltip((view, pos) => {
    const vars = varsRef.current;
    if (!vars) return null;
    const line = view.state.doc.lineAt(pos);
    const rel = pos - line.from;
    for (const m of line.text.matchAll(/\{\{([^}]+)\}\}/g)) {
      const start = m.index ?? 0;
      const end = start + m[0].length;
      if (rel >= start && rel <= end) {
        const varName = m[1].trim();
        const isDyn = varName.startsWith('$');
        const hasVal =
          !isDyn &&
          Object.prototype.hasOwnProperty.call(vars, varName) &&
          vars[varName] !== undefined &&
          vars[varName] !== '';
        return {
          pos: line.from + start,
          end: line.from + end,
          above: true,
          create() {
            const dom = document.createElement('div');
            dom.className = 'cm-lp-tooltip';
            const badge = isDyn ? 'DYNAMIC' : hasVal ? 'RESOLVED' : 'UNRESOLVED';
            const desc = isDyn
              ? DYNAMIC_VAR_DESCRIPTIONS[varName] ?? 'Generated at send time'
              : hasVal
                ? vars[varName]
                : 'Not defined in active Project, Collection, or Env';
            const headEl = document.createElement('div');
            headEl.className = 'cm-lp-tip-head';
            const nameSpan = document.createElement('span');
            nameSpan.textContent = `{{${varName}}}`;
            const badgeSpan = document.createElement('span');
            badgeSpan.className = `cm-lp-tip-badge ${isDyn ? 'dyn' : hasVal ? 'ok' : 'err'}`;
            badgeSpan.textContent = badge;
            headEl.appendChild(nameSpan);
            headEl.appendChild(badgeSpan);

            const bodyEl = document.createElement('div');
            bodyEl.className = 'cm-lp-tip-body';
            bodyEl.textContent = desc;

            dom.appendChild(headEl);
            dom.appendChild(bodyEl);
            return { dom };
          },
        };
      }
    }
    return null;
  });

  return [plugin, tooltip];
}

export function CodeEditor({
  value,
  onChange,
  placeholder,
  rows = 7,
  className = '',
  onSendShortcut,
  ariaLabel = 'Code editor',
  tabSize = 2,
  showLineNumbers = true,
  autoClosePairs = true,
  language = 'text',
  availableVars,
  fullHeight = false,
}: CodeEditorProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onSendRef = useRef(onSendShortcut);
  onSendRef.current = onSendShortcut;
  const varsRef = useRef(availableVars);
  varsRef.current = availableVars;

  const [isLight, setIsLight] = useState(
    () => typeof document !== 'undefined' && document.documentElement.classList.contains('light')
  );

  const compartments = useMemo(
    () => ({
      lang: new Compartment(),
      theme: new Compartment(),
      tab: new Compartment(),
      gutter: new Compartment(),
      brackets: new Compartment(),
      lint: new Compartment(),
      ph: new Compartment(),
    }),
    []
  );

  useEffect(() => {
    const obs = new MutationObserver(() => {
      setIsLight(document.documentElement.classList.contains('light'));
    });
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);

  const jsonError = useMemo(
    () => (language === 'json' ? validateTemplatedJson(value) : null),
    [language, value]
  );

  const jsonLinterExt = useMemo(
    () =>
      language === 'json'
        ? [
            lintGutter(),
            linter((view): Diagnostic[] => {
              const err = validateTemplatedJson(view.state.doc.toString());
              if (!err) return [];
              const docLen = view.state.doc.length;
              const from = Math.max(0, Math.min(err.pos, docLen));
              const to = Math.min(docLen, Math.max(from + 1, from));
              return [
                {
                  from,
                  to,
                  severity: 'error',
                  message: err.message,
                },
              ];
            }),
          ]
        : [],
    [language]
  );

  const minHeightPx = Math.max(96, rows * 20);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const baseStyling = EditorView.theme({
      '&': {
        fontSize: '12px',
        minHeight: `${minHeightPx}px`,
        maxHeight: fullHeight ? 'none' : '420px',
        ...(fullHeight ? { height: '100%' } : {}),
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
      },
      '.cm-scroller': {
        overflow: 'auto',
        fontFamily: 'inherit',
      },
      '.cm-content': {
        padding: '8px 0',
      },
      '.cm-lp-var-ok': {
        backgroundColor: 'rgba(16, 185, 129, 0.18)',
        color: '#34d399',
        borderRadius: '3px',
        padding: '0 2px',
      },
      '.cm-lp-var-missing': {
        backgroundColor: 'rgba(244, 63, 94, 0.22)',
        color: '#fb7185',
        textDecoration: 'underline',
        borderRadius: '3px',
        padding: '0 2px',
      },
      '.cm-tooltip.cm-tooltip-hover': {
        border: '1px solid #3f3f46',
        backgroundColor: '#09090b',
        borderRadius: '8px',
        boxShadow: '0 10px 25px rgba(0,0,0,0.45)',
      },
      '.cm-lp-tooltip': {
        padding: '8px 10px',
        fontSize: '11px',
        maxWidth: '300px',
        color: '#f4f4f5',
      },
      '.cm-lp-tip-head': {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '8px',
        fontWeight: '600',
        fontFamily: 'ui-monospace, monospace',
      },
      '.cm-lp-tip-badge': {
        fontSize: '9px',
        padding: '1px 5px',
        borderRadius: '4px',
        fontWeight: '700',
      },
      '.cm-lp-tip-badge.ok': {
        backgroundColor: 'rgba(16, 185, 129, 0.2)',
        color: '#34d399',
      },
      '.cm-lp-tip-badge.err': {
        backgroundColor: 'rgba(244, 63, 94, 0.2)',
        color: '#fb7185',
      },
      '.cm-lp-tip-badge.dyn': {
        backgroundColor: 'rgba(245, 158, 11, 0.2)',
        color: '#fbbf24',
      },
      '.cm-lp-tip-body': {
        marginTop: '4px',
        fontFamily: 'ui-monospace, monospace',
        wordBreak: 'break-all',
        color: '#a1a1aa',
      },
    });

    const state = EditorState.create({
      doc: value,
      extensions: [
        basicSetup,
        baseStyling,
        EditorView.contentAttributes.of({ 'aria-label': ariaLabel }),
        Prec.highest(
          keymap.of([
            {
              key: 'Mod-Enter',
              run: () => {
                if (onSendRef.current) {
                  onSendRef.current();
                  return true;
                }
                return false;
              },
            },
          ])
        ),
        compartments.lang.of(getLangExtension(language)),
        compartments.theme.of(isLight ? lightThemeExtension : oneDark),
        compartments.tab.of([
          EditorState.tabSize.of(tabSize),
          indentUnit.of(' '.repeat(tabSize)),
        ]),
        compartments.gutter.of(showLineNumbers ? lineNumbers() : []),
        compartments.brackets.of(autoClosePairs ? closeBrackets() : []),
        compartments.lint.of(jsonLinterExt),
        compartments.ph.of(placeholder ? cmPlaceholder(placeholder) : []),
        ...buildVarExtension(varsRef),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            onChangeRef.current(update.state.doc.toString());
          }
        }),
      ],
    });

    const view = new EditorView({ state, parent: host });
    viewRef.current = view;
    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, []); // mount once; compartments handle dynamic updates

  // Sync external value changes
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (value !== current) {
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value },
      });
    }
  }, [value]);

  // Reconfigure dynamic compartments
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: [
        compartments.lang.reconfigure(getLangExtension(language)),
        compartments.theme.reconfigure(isLight ? lightThemeExtension : oneDark),
        compartments.tab.reconfigure([
          EditorState.tabSize.of(tabSize),
          indentUnit.of(' '.repeat(tabSize)),
        ]),
        compartments.gutter.reconfigure(showLineNumbers ? lineNumbers() : []),
        compartments.brackets.reconfigure(autoClosePairs ? closeBrackets() : []),
        compartments.lint.reconfigure(jsonLinterExt),
        compartments.ph.reconfigure(placeholder ? cmPlaceholder(placeholder) : []),
      ],
    });
  }, [
    language,
    isLight,
    tabSize,
    showLineNumbers,
    autoClosePairs,
    jsonLinterExt,
    placeholder,
    compartments,
  ]);

  return (
    <div
      className={`flex flex-col overflow-hidden rounded-md border border-zinc-800 focus-within:border-indigo-500 ${className}`}
    >
      <style>{`
        .cm-lp-tooltip {
          padding: 8px 10px;
          border-radius: 8px;
          background: #09090b;
          border: 1px solid #3f3f46;
          color: #f4f4f5;
          font-size: 11px;
          max-width: 280px;
          box-shadow: 0 10px 25px rgba(0,0,0,0.45);
        }
        .cm-lp-tip-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          font-family: monospace;
          font-weight: 600;
        }
        .cm-lp-tip-badge {
          font-size: 9px;
          padding: 1px 5px;
          border-radius: 4px;
        }
        .cm-lp-tip-badge.ok { background: rgba(16,185,129,0.2); color: #34d399; }
        .cm-lp-tip-badge.dyn { background: rgba(245,158,11,0.2); color: #fbbf24; }
        .cm-lp-tip-badge.err { background: rgba(244,63,94,0.2); color: #fb7185; }
        .cm-lp-tip-body {
          margin-top: 4px;
          font-family: monospace;
          color: #a1a1aa;
          word-break: break-all;
        }
      `}</style>
      <div ref={hostRef} className={fullHeight ? 'min-h-0 w-full flex-1' : 'w-full'} />
      {jsonError && (
        <div className="flex items-start gap-1.5 border-t border-rose-500/30 bg-rose-500/10 px-2.5 py-1 font-mono text-[11px] text-rose-300">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
          <span className="break-words">
            Line {jsonError.line}: {jsonError.message}
          </span>
        </div>
      )}
    </div>
  );
}
