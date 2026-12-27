import {
  Bold,
  CheckSquare,
  Code,
  Heading1,
  Heading2,
  Italic,
  Link2,
  List,
  ListOrdered,
  Pin,
  Plus,
  Quote,
  Save,
  Search,
  StickyNote,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ProjectData } from '../../../shared/types';
import { ResizableSplit } from '../../components/ResizableSplit';
import { useToast } from '../../components/ToastProvider';
import { usePersistedToolState } from '../../state/toolStateStore';

interface SmartNote {
  id: string;
  title: string;
  content: string;
  tags: string[];
  pinned: boolean;
  updatedAt?: string;
}

export function SmartNotesPanel({ project }: { project?: ProjectData }) {
  const { notify } = useToast();
  const folderPath = project?.folderPath || 'default';
  const [notes, setNotes] = useState<SmartNote[]>([]);
  const [selectedId, setSelectedId] = usePersistedToolState<string | null>('smart-notes', 'selectedId', null);
  const [title, setTitle] = usePersistedToolState('smart-notes', 'title', 'API Debug Runbook');
  const [content, setContent] = usePersistedToolState(
    'smart-notes',
    'content',
    `# Service Debug Runbook\n\n- [ ] Verify health endpoint\n- [x] Check SQLite persistence\n\n\`\`\`bash\ncurl -s http://127.0.0.1:4310/api/health\n\`\`\`\n`
  );
  const [tagsText, setTagsText] = usePersistedToolState('smart-notes', 'tagsText', 'runbook, api');
  const [pinned, setPinned] = usePersistedToolState('smart-notes', 'pinned', false);
  const [filterText, setFilterText] = useState('');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [editorMode, setEditorMode] = useState<'split' | 'edit' | 'preview'>('split');
  const editorRef = useRef<HTMLTextAreaElement | null>(null);

  const applyFormat = (prefix: string, suffix = '', placeholder = 'text') => {
    const el = editorRef.current;
    if (!el) {
      setContent((prev) => `${prev}${prefix}${placeholder}${suffix}`);
      return;
    }
    const start = el.selectionStart ?? content.length;
    const end = el.selectionEnd ?? content.length;
    const selected = content.slice(start, end) || placeholder;
    const next = `${content.slice(0, start)}${prefix}${selected}${suffix}${content.slice(end)}`;
    setContent(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + prefix.length, start + prefix.length + selected.length);
    });
  };

  const loadNotes = useCallback(async () => {
    try {
      const res = await fetch(`/api/notes?folderPath=${encodeURIComponent(folderPath)}`);
      if (!res.ok) return;
      const data = (await res.json()) as { notes?: SmartNote[] };
      setNotes(data.notes ?? []);
    } catch {
      // ignore
    }
  }, [folderPath]);

  useEffect(() => {
    void loadNotes();
  }, [loadNotes]);

  const filtered = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return notes;
    return notes.filter(
      (n) =>
        n.title.toLowerCase().includes(q) ||
        n.content.toLowerCase().includes(q) ||
        n.tags.some((t) => t.toLowerCase().includes(q))
    );
  }, [notes, filterText]);

  const selectNote = (n: SmartNote) => {
    setSelectedId(n.id);
    setTitle(n.title);
    setContent(n.content);
    setTagsText(n.tags.join(', '));
    setPinned(n.pinned);
  };

  const handleNew = () => {
    setSelectedId(null);
    setTitle('Untitled Note');
    setContent('# New Note\n\n- [ ] Task 1\n');
    setTagsText('');
    setPinned(false);
  };

  const handleSave = async () => {
    const tags = tagsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const res = await fetch('/api/notes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        folderPath,
        note: { id: selectedId ?? undefined, title: title.trim() || 'Untitled Note', content, tags, pinned },
      }),
    });
    if (!res.ok) {
      notify('Failed to save note', 'error');
      return;
    }
    const { note } = (await res.json()) as { note: SmartNote };
    setSelectedId(note.id);
    await loadNotes();
    notify('Saved note to SQLite', 'success');
  };

  const handleDelete = async (id: string) => {
    await fetch(`/api/notes/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (selectedId === id) handleNew();
    await loadNotes();
    notify('Deleted note', 'info');
  };

  const checklistLines = useMemo(() => {
    return content
      .split(/\r?\n/)
      .map((line, idx) => ({ line, idx }))
      .filter((x) => /^\s*-\s+\[[ xX]\]\s+/.test(x.line));
  }, [content]);

  const toggleChecklistLine = (lineIdx: number) => {
    const lines = content.split(/\r?\n/);
    const target = lines[lineIdx] ?? '';
    lines[lineIdx] = /^\s*-\s+\[[xX]\]/.test(target)
      ? target.replace(/-\s+\[[xX]\]/, '- [ ]')
      : target.replace(/-\s+\[\s\]/, '- [x]');
    setContent(lines.join('\n'));
  };

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-zinc-950 [html.light_&]:bg-slate-50">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900/60 px-4 py-2.5 [html.light_&]:border-slate-200 [html.light_&]:bg-white">
        <div className="flex items-center gap-2">
          <StickyNote className="h-4 w-4 text-amber-400" />
          <span className="text-xs font-semibold text-zinc-100 [html.light_&]:text-slate-800">
            Smart Dev Notes &amp; Runbooks
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleNew}
            className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-800 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-700"
          >
            <Plus className="h-3.5 w-3.5" /> New Note
          </button>
          <button
            type="button"
            onClick={() => setPinned(!pinned)}
            className={`flex items-center gap-1 rounded border px-2.5 py-1 text-xs ${
              pinned
                ? 'border-amber-500/50 bg-amber-500/15 text-amber-300 [html.light_&]:text-amber-700'
                : 'border-zinc-700 bg-zinc-900 text-zinc-400 [html.light_&]:border-slate-300 [html.light_&]:bg-white'
            }`}
          >
            <Pin className="h-3.5 w-3.5" /> {pinned ? 'Pinned' : 'Pin'}
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            className="flex items-center gap-1 rounded bg-indigo-600 px-3 py-1 text-xs font-medium text-white hover:bg-indigo-500"
          >
            <Save className="h-3.5 w-3.5" /> Save
          </button>
        </div>
      </div>

      <ResizableSplit
        storageKey="lp-split-smart-notes"
        hideLeft={sidebarCollapsed}
        onToggleLeft={() => setSidebarCollapsed((c) => !c)}
        left={
          <div className="flex h-full flex-col overflow-hidden">
            <div className="border-b border-zinc-800 p-2 [html.light_&]:border-slate-200">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-zinc-500" />
                <input
                  type="text"
                  value={filterText}
                  onChange={(e) => setFilterText(e.target.value)}
                  placeholder="Search notes & tags..."
                  className="w-full rounded border border-zinc-800 bg-zinc-900 py-1 pl-8 pr-2 text-xs text-zinc-200 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-800"
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto">
              {filtered.length === 0 ? (
                <div className="p-6 text-center text-xs text-zinc-500">
                  No saved notes yet. Edit on the right and click Save.
                </div>
              ) : (
                filtered.map((n) => (
                  <div
                    key={n.id}
                    className={`flex items-center justify-between border-b border-zinc-900 px-3 py-2 text-xs [html.light_&]:border-slate-200 ${
                      selectedId === n.id
                        ? 'bg-indigo-600/15 [html.light_&]:bg-indigo-50'
                        : 'hover:bg-zinc-900/60 [html.light_&]:hover:bg-slate-100'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => selectNote(n)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex items-center gap-1.5 font-semibold text-zinc-100 [html.light_&]:text-slate-900">
                        {n.pinned && <Pin className="h-3 w-3 text-amber-400" />}
                        <span className="truncate">{n.title}</span>
                      </div>
                      {n.tags.length > 0 && (
                        <div className="mt-0.5 truncate text-[10px] text-zinc-500">
                          {n.tags.join(', ')}
                        </div>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(n.id)}
                      className="p-1 text-zinc-500 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        }
        right={
          <div className="flex h-full flex-col overflow-hidden p-3 space-y-2">
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Note title..."
                className="flex-1 rounded border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-zinc-100 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-900"
              />
              <input
                type="text"
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                placeholder="Tags (comma separated)"
                className="w-56 rounded border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-200 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-800"
              />
            </div>

            {checklistLines.length > 0 && (
              <div className="flex flex-wrap gap-2 rounded border border-zinc-800 bg-zinc-900/40 p-2 [html.light_&]:border-slate-200 [html.light_&]:bg-white">
                {checklistLines.map(({ line, idx }) => {
                  const checked = /^\s*-\s+\[[xX]\]/.test(line);
                  const label = line.replace(/^\s*-\s+\[[ xX]\]\s+/, '');
                  return (
                    <label
                      key={idx}
                      className="flex cursor-pointer items-center gap-1.5 rounded border border-zinc-800 px-2 py-0.5 text-[11px] text-zinc-300 [html.light_&]:border-slate-200 [html.light_&]:text-slate-700"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleChecklistLine(idx)}
                      />
                      <span className={checked ? 'line-through opacity-60' : ''}>{label}</span>
                    </label>
                  );
                })}
              </div>
            )}

            {/* Rich Text Formatting Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-zinc-800 bg-zinc-900/60 px-2 py-1 [html.light_&]:border-slate-200 [html.light_&]:bg-white">
              <div className="flex flex-wrap items-center gap-1">
                <button type="button" onClick={() => applyFormat('# ', '', 'Heading')} title="Heading 1" className="rounded p-1 text-zinc-300 hover:bg-zinc-800 [html.light_&]:text-slate-700 [html.light_&]:hover:bg-slate-100">
                  <Heading1 className="h-3.5 w-3.5" />
                </button>
                <button type="button" onClick={() => applyFormat('## ', '', 'Subheading')} title="Heading 2" className="rounded p-1 text-zinc-300 hover:bg-zinc-800 [html.light_&]:text-slate-700 [html.light_&]:hover:bg-slate-100">
                  <Heading2 className="h-3.5 w-3.5" />
                </button>
                <button type="button" onClick={() => applyFormat('**', '**', 'bold')} title="Bold" className="rounded p-1 text-zinc-300 hover:bg-zinc-800 [html.light_&]:text-slate-700 [html.light_&]:hover:bg-slate-100">
                  <Bold className="h-3.5 w-3.5" />
                </button>
                <button type="button" onClick={() => applyFormat('*', '*', 'italic')} title="Italic" className="rounded p-1 text-zinc-300 hover:bg-zinc-800 [html.light_&]:text-slate-700 [html.light_&]:hover:bg-slate-100">
                  <Italic className="h-3.5 w-3.5" />
                </button>
                <button type="button" onClick={() => applyFormat('`', '`', 'code')} title="Inline Code" className="rounded p-1 text-zinc-300 hover:bg-zinc-800 [html.light_&]:text-slate-700 [html.light_&]:hover:bg-slate-100">
                  <Code className="h-3.5 w-3.5" />
                </button>
                <button type="button" onClick={() => applyFormat('\n```\n', '\n```\n', 'code block')} title="Code Block" className="rounded px-1.5 py-0.5 font-mono text-[10px] text-zinc-300 hover:bg-zinc-800 [html.light_&]:text-slate-700 [html.light_&]:hover:bg-slate-100">
                  {'</>'}
                </button>
                <button type="button" onClick={() => applyFormat('\n- ', '', 'List item')} title="Bullet List" className="rounded p-1 text-zinc-300 hover:bg-zinc-800 [html.light_&]:text-slate-700 [html.light_&]:hover:bg-slate-100">
                  <List className="h-3.5 w-3.5" />
                </button>
                <button type="button" onClick={() => applyFormat('\n1. ', '', 'Step 1')} title="Numbered List" className="rounded p-1 text-zinc-300 hover:bg-zinc-800 [html.light_&]:text-slate-700 [html.light_&]:hover:bg-slate-100">
                  <ListOrdered className="h-3.5 w-3.5" />
                </button>
                <button type="button" onClick={() => applyFormat('\n- [ ] ', '', 'Task')} title="Checklist Item" className="rounded p-1 text-zinc-300 hover:bg-zinc-800 [html.light_&]:text-slate-700 [html.light_&]:hover:bg-slate-100">
                  <CheckSquare className="h-3.5 w-3.5" />
                </button>
                <button type="button" onClick={() => applyFormat('\n> ', '', 'Quote')} title="Quote" className="rounded p-1 text-zinc-300 hover:bg-zinc-800 [html.light_&]:text-slate-700 [html.light_&]:hover:bg-slate-100">
                  <Quote className="h-3.5 w-3.5" />
                </button>
                <button type="button" onClick={() => applyFormat('[', '](https://)', 'link text')} title="Link" className="rounded p-1 text-zinc-300 hover:bg-zinc-800 [html.light_&]:text-slate-700 [html.light_&]:hover:bg-slate-100">
                  <Link2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="flex items-center gap-1">
                {(['split', 'edit', 'preview'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setEditorMode(m)}
                    className={`rounded px-2 py-0.5 text-[11px] capitalize ${
                      editorMode === m
                        ? 'bg-indigo-600 text-white'
                        : 'text-zinc-400 hover:text-zinc-200 [html.light_&]:text-slate-600'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-1 gap-2 overflow-hidden">
              {editorMode !== 'preview' && (
                <textarea
                  ref={editorRef}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  spellCheck={false}
                  className="flex-1 resize-none rounded border border-zinc-800 bg-zinc-950 p-3 font-mono text-xs text-zinc-200 focus:outline-none [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-900"
                />
              )}
              {editorMode !== 'edit' && (
                <div className="flex-1 overflow-y-auto rounded border border-zinc-800 bg-zinc-900/40 p-3 text-xs leading-relaxed text-zinc-200 [html.light_&]:border-slate-200 [html.light_&]:bg-white [html.light_&]:text-slate-800">
                  {content.split(/\r?\n/).map((line, i) => {
                    if (/^###\s+/.test(line)) return <h3 key={i} className="mt-2 text-xs font-bold">{line.replace(/^###\s+/, '')}</h3>;
                    if (/^##\s+/.test(line)) return <h2 key={i} className="mt-2.5 text-sm font-bold">{line.replace(/^##\s+/, '')}</h2>;
                    if (/^#\s+/.test(line)) return <h1 key={i} className="mt-2 text-base font-bold text-indigo-300 [html.light_&]:text-indigo-700">{line.replace(/^#\s+/, '')}</h1>;
                    if (/^>\s+/.test(line)) return <blockquote key={i} className="my-1 border-l-2 border-indigo-500 pl-2.5 italic text-zinc-400 [html.light_&]:text-slate-600">{line.replace(/^>\s+/, '')}</blockquote>;
                    if (/^\s*-\s+\[[ xX]\]\s+/.test(line)) {
                      const checked = /^\s*-\s+\[[xX]\]/.test(line);
                      return (
                        <label key={i} className="my-0.5 flex cursor-pointer items-center gap-2">
                          <input type="checkbox" checked={checked} onChange={() => toggleChecklistLine(i)} />
                          <span className={checked ? 'line-through opacity-60' : ''}>{line.replace(/^\s*-\s+\[[ xX]\]\s+/, '')}</span>
                        </label>
                      );
                    }
                    if (/^\s*[-*]\s+/.test(line)) return <div key={i} className="pl-3">• {line.replace(/^\s*[-*]\s+/, '')}</div>;
                    if (/^\s*\d+\.\s+/.test(line)) return <div key={i} className="pl-3">{line}</div>;
                    if (/^```/.test(line)) return <div key={i} className="my-1 border-t border-zinc-800 [html.light_&]:border-slate-200" />;
                    if (!line.trim()) return <div key={i} className="h-2" />;
                    return <p key={i}>{line}</p>;
                  })}
                </div>
              )}
            </div>
          </div>
        }
      />
    </div>
  );
}
