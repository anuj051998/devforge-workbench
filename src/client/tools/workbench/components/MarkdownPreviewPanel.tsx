import { Copy, FileText, Printer, Upload } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import {
  EditorFindReplaceBar,
  useEditorFindShortcut,
} from '../../../components/EditorFindReplaceBar';
import { ResizableSplit } from '../../../components/ResizableSplit';
import { useToast } from '../../../components/ToastProvider';

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function renderInline(raw: string): string {
  let out = escapeHtml(raw);
  out = out.replace(/`([^`]+)`/g, '<code class="md-code">$1</code>');
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  out = out.replace(/~~([^~]+)~~/g, '<del>$1</del>');
  out = out.replace(
    /\[([^\]]+)\]\((https?:\/\/[^\s)]+|#[^\s)]*)\)/g,
    '<a href="$2" target="_blank" rel="noreferrer" class="md-link">$1</a>'
  );
  return out;
}

function markdownToHtml(md: string): string {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const html: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block
    if (line.trimStart().startsWith('```')) {
      const lang = line.trim().slice(3).trim();
      const buf: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trimStart().startsWith('```')) {
        buf.push(escapeHtml(lines[i]));
        i++;
      }
      html.push(
        `<pre class="md-pre">${lang ? `<div class="md-lang">${escapeHtml(lang)}</div>` : ''}<code>${buf.join('\n')}</code></pre>`
      );
      i++;
      continue;
    }

    // Table
    if (
      line.includes('|') &&
      i + 1 < lines.length &&
      /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])
    ) {
      const parseRow = (r: string) =>
        r
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => renderInline(c.trim()));
      const headers = parseRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) {
        rows.push(parseRow(lines[i]));
        i++;
      }
      html.push(
        `<table class="md-table"><thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`
      );
      continue;
    }

    // Headings
    const hMatch = line.match(/^(#{1,6})\s+(.*)$/);
    if (hMatch) {
      const lvl = hMatch[1].length;
      html.push(`<h${lvl} class="md-h${lvl}">${renderInline(hMatch[2])}</h${lvl}>`);
      i++;
      continue;
    }

    // Horizontal rule
    if (/^\s*(?:---|\*\*\*|___)\s*$/.test(line)) {
      html.push('<hr class="md-hr" />');
      i++;
      continue;
    }

    // Blockquote
    if (line.trimStart().startsWith('>')) {
      const qLines: string[] = [];
      while (i < lines.length && lines[i].trimStart().startsWith('>')) {
        qLines.push(renderInline(lines[i].replace(/^\s*>\s?/, '')));
        i++;
      }
      html.push(`<blockquote class="md-quote">${qLines.join('<br/>')}</blockquote>`);
      continue;
    }

    // Unordered / Task list
    if (/^\s*[-*+]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        const body = lines[i].replace(/^\s*[-*+]\s+/, '');
        if (/^\[[ xX]\]\s+/.test(body)) {
          const checked = /^\[[xX]\]/.test(body);
          items.push(
            `<li class="md-task"><input type="checkbox" disabled ${checked ? 'checked' : ''} /> <span>${renderInline(body.slice(4))}</span></li>`
          );
        } else {
          items.push(`<li>${renderInline(body)}</li>`);
        }
        i++;
      }
      html.push(`<ul class="md-ul">${items.join('')}</ul>`);
      continue;
    }

    // Ordered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(`<li>${renderInline(lines[i].replace(/^\s*\d+\.\s+/, ''))}</li>`);
        i++;
      }
      html.push(`<ol class="md-ol">${items.join('')}</ol>`);
      continue;
    }

    if (!line.trim()) {
      i++;
      continue;
    }

    html.push(`<p class="md-p">${renderInline(line)}</p>`);
    i++;
  }

  return html.join('\n');
}

const SAMPLE_MD = `# API Release Notes — v2.4

Offline **Markdown Preview** with GitHub-flavored tables, code blocks, and checklists.

## Endpoint Changes

| Method | Path | Status | Notes |
| --- | --- | --- | --- |
| POST | \`/api/orders\` | Ready | Validates \`sku\` and \`qty\` |
| GET | \`/api/orders/:id\` | Updated | Includes \`createdAt\` ISO date |

## Verification Checklist
- [x] Run Collection Runner against UAT
- [ ] Export C# DTOs for client team

> Note: Everything renders locally with zero network calls.
`;

export function MarkdownPreviewPanel() {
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
  const [md, setMd] = useState(SAMPLE_MD);

  const renderedHtml = useMemo(() => markdownToHtml(md), [md]);

  const handlePrintPdf = () => {
    const w = window.open('', '_blank', 'width=960,height=720');
    if (!w) return;
    w.document.write(
      `<!doctype html><html><head><title>Markdown Export</title><style>body{font-family:system-ui,sans-serif;max-width:820px;margin:32px auto;color:#111;line-height:1.6}pre{background:#f4f4f5;padding:12px;border-radius:6px;overflow:auto}code{font-family:monospace;background:#f4f4f5;padding:2px 4px;border-radius:4px}table{width:100%;border-collapse:collapse;margin:12px 0}th,td{border:1px solid #d4d4d8;padding:6px 10px;text-align:left}blockquote{border-left:3px solid #6366f1;margin:12px 0;padding-left:12px;color:#52525b}</style></head><body>${renderedHtml}<script>window.onload=()=>setTimeout(()=>window.print(),200)</script></body></html>`
    );
    w.document.close();
  };

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-zinc-950">
      <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-2">
        <div className="flex items-center gap-2">
          <FileText className="h-4 w-4 text-emerald-400" />
          <span className="text-xs font-semibold text-zinc-100">
            Markdown Preview (Offline)
          </span>
        </div>
        <div className="flex items-center gap-2">
          <label className="flex cursor-pointer items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-800">
            <Upload className="h-3.5 w-3.5" /> Load File
            <input
              type="file"
              accept=".md,.markdown,.txt"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                setMd(await f.text());
                notify(`Loaded ${f.name}`, 'success');
                e.target.value = '';
              }}
            />
          </label>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard.writeText(renderedHtml);
              notify('Copied rendered HTML', 'success');
            }}
            className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-800"
          >
            <Copy className="h-3.5 w-3.5" /> Copy HTML
          </button>
          <button
            type="button"
            onClick={handlePrintPdf}
            className="flex items-center gap-1 rounded bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-500"
          >
            <Printer className="h-3.5 w-3.5" /> Print / PDF
          </button>
        </div>
      </div>

      <ResizableSplit
        storageKey="lp-split-markdown-preview"
        left={
          <div className="flex h-full flex-col" onKeyDown={onFindKeyDown}>
            <div className="flex items-center justify-between bg-zinc-900/50 px-3 py-1.5 text-[11px] font-medium text-zinc-400">
              <span>Markdown Source</span>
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
              text={md}
              onChangeText={setMd}
              textareaRef={editorRef}
              initialQuery={seedQuery}
            />
            <textarea
              ref={editorRef}
              value={md}
              onChange={(e) => setMd(e.target.value)}
              spellCheck={false}
              className="flex-1 resize-none bg-zinc-950 p-4 font-mono text-xs leading-relaxed text-zinc-200 focus:outline-none"
            />
          </div>
        }
        right={
          <div className="flex h-full flex-col overflow-auto p-5">
          <style>{`
            .md-preview h1,.md-preview .md-h1{font-size:1.35rem;font-weight:700;margin:0 0 .75rem;border-bottom:1px solid rgba(113,113,122,.25);padding-bottom:.35rem}
            .md-preview .md-h2{font-size:1.1rem;font-weight:600;margin:1rem 0 .5rem}
            .md-preview .md-h3{font-size:.95rem;font-weight:600;margin:.75rem 0 .4rem}
            .md-preview .md-p{font-size:.82rem;line-height:1.6;margin:.4rem 0}
            .md-preview .md-code{font-family:monospace;font-size:.75rem;padding:1px 5px;border-radius:4px;background:rgba(99,102,241,.14);color:#818cf8}
            .md-preview .md-pre{font-family:monospace;font-size:.75rem;padding:12px;border-radius:8px;background:rgba(39,39,42,.45);border:1px solid rgba(113,113,122,.3);overflow:auto;margin:.6rem 0}
            .md-preview .md-lang{font-size:.65rem;text-transform:uppercase;opacity:.6;margin-bottom:4px}
            .md-preview .md-table{width:100%;border-collapse:collapse;font-size:.78rem;margin:.75rem 0}
            .md-preview .md-table th,.md-preview .md-table td{border:1px solid rgba(113,113,122,.35);padding:6px 10px;text-align:left}
            .md-preview .md-table th{background:rgba(99,102,241,.1);font-weight:600}
            .md-preview .md-quote{border-left:3px solid #6366f1;padding-left:12px;margin:.6rem 0;opacity:.85;font-size:.8rem}
            .md-preview .md-ul{list-style:disc;padding-left:1.25rem;font-size:.82rem;margin:.4rem 0}
            .md-preview .md-ol{list-style:decimal;padding-left:1.25rem;font-size:.82rem;margin:.4rem 0}
            .md-preview .md-task{list-style:none;margin-left:-1.1rem;display:flex;align-items:center;gap:6px}
            .md-preview .md-link{color:#6366f1;text-decoration:underline}
            .md-preview .md-hr{border:none;border-top:1px solid rgba(113,113,122,.3);margin:1rem 0}
          `}</style>
          <div
            className="md-preview text-zinc-200"
            dangerouslySetInnerHTML={{ __html: renderedHtml }}
          />
          </div>
        }
      />
    </div>
  );
}
