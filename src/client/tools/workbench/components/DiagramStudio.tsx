import {
  Download,
  FileImage,
  FileText,
  FolderOpen,
  GitBranch,
  Maximize2,
  Minimize2,
  Plus,
  Save,
  Trash2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import mermaid from 'mermaid';
import {
  EditorFindReplaceBar,
  useEditorFindShortcut,
} from '../../../components/EditorFindReplaceBar';
import { ResizableSplit } from '../../../components/ResizableSplit';
import { useEffect, useRef, useState } from 'react';
import type { ApiFlow, ProjectData } from '../../../../shared/types';
import type { SavedDiagram } from '../../../../shared/workbenchTypes';
import { api } from '../../../api';
import { useToast } from '../../../components/ToastProvider';
import { workbenchApi } from '../workbenchApi';

const TEMPLATES: Array<{
  label: string;
  type: SavedDiagram['type'];
  code: string;
}> = [
  {
    label: 'Sequence (API Auth)',
    type: 'sequence',
    code: `sequenceDiagram
    autonumber
    participant C as Client App
    participant G as API Gateway
    participant A as Auth Service
    participant DB as Postgres DB
    C->>G: POST /api/login
    G->>A: Validate Credentials
    A->>DB: SELECT user WHERE email=?
    DB-->>A: User Record
    A-->>G: JWT Access + Refresh Token
    G-->>C: 200 OK (Set-Cookie)`,
  },
  {
    label: 'Flowchart (Service)',
    type: 'flowchart',
    code: `flowchart TD
    A[Incoming Request] --> B{Valid JWT?}
    B -- No --> C[401 Unauthorized]
    B -- Yes --> D{Cache Hit?}
    D -- Yes --> E[Return Cached JSON]
    D -- No --> F[Query Database]
    F --> G[Update Cache & Return 200]`,
  },
  {
    label: 'ER Diagram (Orders)',
    type: 'er',
    code: `erDiagram
    CUSTOMER ||--o{ ORDER : places
    ORDER ||--|{ LINE_ITEM : contains
    PRODUCT ||--o{ LINE_ITEM : "ordered in"
    CUSTOMER {
      string id PK
      string email
      string name
    }
    ORDER {
      string id PK
      string status
      datetime created_at
    }`,
  },
  {
    label: 'State Machine',
    type: 'state',
    code: `stateDiagram-v2
    [*] --> Draft
    Draft --> Submitted: submit()
    Submitted --> Approved: approve()
    Submitted --> Rejected: reject()
    Rejected --> Draft: revise()
    Approved --> [*]`,
  },
];

export function DiagramStudio({
  project,
  initialFlowId,
  seedKey,
}: {
  project: ProjectData;
  initialFlowId?: string;
  seedKey?: number;
}) {
  const { notify } = useToast();
  const [diagrams, setDiagrams] = useState<SavedDiagram[]>([]);
  const [flows, setFlows] = useState<ApiFlow[]>([]);
  const [activeId, setActiveId] = useState<string | undefined>(undefined);
  const [name, setName] = useState('API Architecture');
  const [type, setType] = useState<SavedDiagram['type']>('sequence');
  const [code, setCode] = useState(TEMPLATES[0].code);
  const [svg, setSvg] = useState('');
  const [renderError, setRenderError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);
  const [isLight, setIsLight] = useState(() =>
    typeof document !== 'undefined' && document.documentElement.classList.contains('light')
  );
  const svgContainerRef = useRef<HTMLDivElement>(null);
  const dslEditorRef = useRef<HTMLTextAreaElement>(null);
  const {
    findOpen,
    showReplace,
    seedQuery,
    openFind,
    toggleReplace,
    closeFind,
    onFindKeyDown,
  } = useEditorFindShortcut(dslEditorRef);

  useEffect(() => {
    const obs = new MutationObserver(() => {
      setIsLight(document.documentElement.classList.contains('light'));
    });
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    workbenchApi
      .listDiagrams(project.folderPath)
      .then((res) => setDiagrams(res.diagrams))
      .catch(() => {});
    api
      .getFlows(project.folderPath)
      .then((res) => setFlows(res.flows ?? []))
      .catch(() => {});
  }, [project.folderPath]);

  useEffect(() => {
    if (initialFlowId && flows.length > 0) {
      handleImportFlow(initialFlowId);
    }
  }, [initialFlowId, seedKey, flows.length]);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        mermaid.initialize({
          startOnLoad: false,
          theme: isLight ? 'default' : 'dark',
          securityLevel: 'strict',
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
        });
        const id = `mmd-${Date.now()}`;
        const { svg: rendered } = await mermaid.render(id, code);
        if (!cancelled) {
          setSvg(rendered);
          setRenderError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setRenderError(
            err instanceof Error ? err.message : 'Invalid Mermaid syntax'
          );
        }
      }
    }, 220);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [code, isLight]);

  const handleSave = async () => {
    try {
      const res = await workbenchApi.saveDiagram(project.folderPath, {
        id: activeId,
        name,
        type,
        code,
      });
      setActiveId(res.diagram.id);
      setDiagrams((prev) => {
        const exists = prev.some((d) => d.id === res.diagram.id);
        return exists
          ? prev.map((d) => (d.id === res.diagram.id ? res.diagram : d))
          : [res.diagram, ...prev];
      });
      notify(`Saved diagram "${res.diagram.name}"`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save diagram', 'error');
    }
  };

  const handleDelete = async (id: string) => {
    await workbenchApi.deleteDiagram(project.folderPath, id);
    setDiagrams((prev) => prev.filter((d) => d.id !== id));
    if (activeId === id) setActiveId(undefined);
    notify('Diagram deleted', 'info');
  };

  const handleImportFlow = (flowId: string) => {
    const flow = flows.find((f) => f.id === flowId);
    if (!flow) return;
    const lines = ['sequenceDiagram', '    autonumber', '    participant Runner as Flow Runner'];
    for (const step of flow.steps) {
      const kind = step.kind ?? 'http';
      if (kind === 'delay') {
        lines.push(`    Note over Runner: Delay ${step.delayMs ?? 0}ms`);
      } else if (kind === 'condition') {
        lines.push(`    Note over Runner: If ${step.conditionExpr ?? 'condition'}`);
      } else {
        const method = step.request?.method ?? 'HTTP';
        const label = `${step.name || 'Request'} (${method})`;
        lines.push(`    Runner->>API: ${label}`);
        if (step.extractions?.length) {
          lines.push(
            `    API-->>Runner: Extract ${step.extractions.map((e) => e.varName).join(', ')}`
          );
        } else {
          lines.push(`    API-->>Runner: Response`);
        }
      }
    }
    setActiveId(undefined);
    setName(`Flow: ${flow.name}`);
    setType('sequence');
    setCode(lines.join('\n'));
    notify(`Generated sequence diagram from "${flow.name}"`, 'success');
  };

  const downloadSvg = () => {
    if (!svg) return;
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${name.replace(/[^a-z0-9-_]+/gi, '_') || 'diagram'}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadPng = () => {
    const svgEl = svgContainerRef.current?.querySelector('svg');
    if (!svgEl) return;
    const serializer = new XMLSerializer();
    const svgStr = serializer.serializeToString(svgEl);
    const img = new Image();
    const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const scale = 2;
      canvas.width = (img.width || 900) * scale;
      canvas.height = (img.height || 600) * scale;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = isLight ? '#ffffff' : '#09090b';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.scale(scale, scale);
        ctx.drawImage(img, 0, 0);
        canvas.toBlob((pngBlob) => {
          if (!pngBlob) return;
          const pngUrl = URL.createObjectURL(pngBlob);
          const a = document.createElement('a');
          a.href = pngUrl;
          a.download = `${name.replace(/[^a-z0-9-_]+/gi, '_') || 'diagram'}.png`;
          a.click();
          URL.revokeObjectURL(pngUrl);
        });
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  return (
    <div className="flex flex-1 overflow-hidden">
      {/* Left Saved Diagrams Panel */}
      <aside className="flex w-60 shrink-0 flex-col border-r border-zinc-800 bg-zinc-950 p-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Saved Diagrams
          </span>
          <button
            type="button"
            onClick={() => {
              setActiveId(undefined);
              setName('New Diagram');
              setCode(TEMPLATES[1].code);
              setType('flowchart');
            }}
            className="flex items-center gap-1 rounded bg-indigo-600 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-indigo-500"
          >
            <Plus className="h-3 w-3" /> New
          </button>
        </div>

        <div className="flex-1 space-y-1 overflow-y-auto">
          {diagrams.length === 0 ? (
            <p className="py-4 text-center text-[11px] text-zinc-600">
              No saved diagrams yet.
            </p>
          ) : (
            diagrams.map((d) => (
              <div
                key={d.id}
                onClick={() => {
                  setActiveId(d.id);
                  setName(d.name);
                  setType(d.type);
                  setCode(d.code);
                }}
                className={`group flex cursor-pointer items-center justify-between rounded-md px-2 py-1.5 text-xs transition ${
                  activeId === d.id
                    ? 'bg-indigo-500/20 text-indigo-300'
                    : 'text-zinc-300 hover:bg-zinc-900'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{d.name}</div>
                  <div className="text-[10px] text-zinc-500">{d.type}</div>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDelete(d.id);
                  }}
                  className="rounded p-1 text-zinc-600 opacity-0 hover:bg-zinc-800 hover:text-rose-400 group-hover:opacity-100"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))
          )}
        </div>

        {/* Templates & Flow Import */}
        <div className="mt-3 space-y-2 border-t border-zinc-800 pt-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            Templates
          </div>
          <div className="flex flex-wrap gap-1">
            {TEMPLATES.map((t) => (
              <button
                key={t.label}
                type="button"
                onClick={() => {
                  setActiveId(undefined);
                  setName(t.label);
                  setType(t.type);
                  setCode(t.code);
                }}
                className="rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-[10px] text-zinc-300 hover:border-indigo-500/50 hover:text-white"
              >
                {t.label}
              </button>
            ))}
          </div>

          {flows.length > 0 && (
            <div className="pt-1">
              <label className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                <GitBranch className="h-3 w-3" /> Import API Flow
              </label>
              <select
                value=""
                onChange={(e) => {
                  if (e.target.value) handleImportFlow(e.target.value);
                }}
                className="w-full rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-200"
              >
                <option value="">Select a Flow...</option>
                {flows.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </aside>

      {/* Editor + Live SVG Canvas */}
      <div className="flex flex-1 flex-col overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-950 px-4 py-2">
          <div className="flex items-center gap-2">
            <FolderOpen className="h-4 w-4 text-zinc-500" />
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-56 rounded border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs font-medium text-zinc-100 focus:border-indigo-500 focus:outline-none"
            />
            <select
              value={type}
              onChange={(e) => setType(e.target.value as SavedDiagram['type'])}
              className="rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-300"
            >
              <option value="sequence">Sequence</option>
              <option value="flowchart">Flowchart</option>
              <option value="er">ER Diagram</option>
              <option value="state">State</option>
              <option value="class">Class</option>
              <option value="other">Other</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.4, +(z - 0.15).toFixed(2)))}
              title="Zoom Out"
              className="rounded border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-300 hover:bg-zinc-800"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span className="w-11 text-center font-mono text-[11px] text-zinc-400">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.5, +(z + 0.15).toFixed(2)))}
              title="Zoom In"
              className="rounded border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-300 hover:bg-zinc-800"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <label className="flex cursor-pointer items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-800">
              <Upload className="h-3.5 w-3.5" /> Load File
              <input
                type="file"
                accept=".mmd,.mermaid,.md,.txt"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  setCode(await f.text());
                  setName(f.name.replace(/\.[^.]+$/, ''));
                  e.target.value = '';
                }}
              />
            </label>
            <button
              type="button"
              onClick={downloadSvg}
              className="flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-800"
            >
              <Download className="h-3.5 w-3.5" /> SVG
            </button>
            <button
              type="button"
              onClick={downloadPng}
              className="flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-800"
            >
              <FileImage className="h-3.5 w-3.5" /> PNG
            </button>
            <button
              type="button"
              onClick={() => {
                if (!svg) return;
                const w = window.open('', '_blank', 'width=1000,height=750');
                if (!w) return;
                w.document.write(
                  `<!doctype html><html><head><title>${name}</title><style>body{margin:24px;font-family:system-ui,sans-serif;background:#fff;color:#111}h2{margin:0 0 16px}svg{max-width:100%;height:auto;background:#09090b;padding:16px;border-radius:8px}</style></head><body><h2>${name}</h2>${svg}<script>window.onload=()=>setTimeout(()=>window.print(),250)</script></body></html>`
                );
                w.document.close();
              }}
              className="flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-800"
            >
              <FileText className="h-3.5 w-3.5" /> PDF
            </button>
            <button
              type="button"
              onClick={() => setFullscreen((f) => !f)}
              title={fullscreen ? 'Show Editor' : 'Fullscreen Canvas'}
              className="flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-200 hover:bg-zinc-800"
            >
              {fullscreen ? (
                <Minimize2 className="h-3.5 w-3.5" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="flex items-center gap-1 rounded bg-indigo-600 px-3 py-1 text-xs font-medium text-white hover:bg-indigo-500"
            >
              <Save className="h-3.5 w-3.5" /> Save
            </button>
          </div>
        </div>

        <ResizableSplit
          storageKey="lp-split-diagram-studio"
          defaultRatio={45}
          hideLeft={fullscreen}
          left={
            <div className="flex h-full flex-col bg-zinc-950" onKeyDown={onFindKeyDown}>
              <div className="flex items-center justify-between border-b border-zinc-800/80 px-3 py-1.5 text-[11px] font-medium text-zinc-500">
                <span>Mermaid DSL (100% Offline)</span>
                <button
                  type="button"
                  onClick={openFind}
                  title="Find & Replace (Ctrl+F / Ctrl+H)"
                  className="rounded px-1.5 py-0.5 text-[10px] text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
                >
                  Ctrl+F
                </button>
              </div>
              <EditorFindReplaceBar
                open={findOpen}
                showReplace={showReplace}
                onToggleReplace={toggleReplace}
                onClose={closeFind}
                text={code}
                onChangeText={setCode}
                textareaRef={dslEditorRef}
                initialQuery={seedQuery}
              />
              <textarea
                ref={dslEditorRef}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                spellCheck={false}
                className="flex-1 resize-none bg-zinc-950 p-3 font-mono text-xs leading-relaxed text-zinc-200 focus:outline-none"
              />
            </div>
          }
          right={
            <div className="relative flex h-full flex-col overflow-auto bg-zinc-900/40 p-4">
            {renderError && (
              <div className="mb-3 rounded border border-rose-500/40 bg-rose-500/10 px-3 py-2 font-mono text-[11px] text-rose-300">
                {renderError}
              </div>
            )}
            <div
              ref={svgContainerRef}
              style={{ transform: `scale(${zoom})`, transformOrigin: 'top left' }}
              className="flex min-h-full items-start justify-center"
              dangerouslySetInnerHTML={{ __html: svg }}
            />
            </div>
          }
        />
      </div>
    </div>
  );
}
