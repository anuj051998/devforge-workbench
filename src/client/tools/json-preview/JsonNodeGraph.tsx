import { Download, Minus, Plus, RotateCcw } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';

interface GraphNode {
  id: string;
  title: string;
  path: string;
  entries: Array<{ key: string; val: string; kind: 'str' | 'num' | 'bool' | 'null' | 'ref' }>;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface GraphEdge {
  id: string;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  label?: string;
}

const NODE_WIDTH = 240;
const H_GAP = 72;
const V_GAP = 22;
const HEADER_H = 30;
const ROW_H = 22;
const MAX_NODES = 120;

function buildGraph(root: unknown): { nodes: GraphNode[]; edges: GraphEdge[]; truncated: boolean } {
  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  let truncated = false;
  let idSeq = 0;

  interface TempNode {
    id: string;
    title: string;
    path: string;
    entries: GraphNode['entries'];
    children: Array<{ child: TempNode; label: string }>;
    height: number;
    subtreeHeight: number;
  }

  const buildTemp = (label: string, val: unknown, jsonPath: string): TempNode => {
    const id = `n-${++idSeq}`;
    const entries: GraphNode['entries'] = [];
    const children: Array<{ child: TempNode; label: string }> = [];

    if (Array.isArray(val)) {
      val.forEach((item, idx) => {
        if (nodes.length + idSeq > MAX_NODES) {
          truncated = true;
          return;
        }
        const childPath = `${jsonPath}[${idx}]`;
        if (item !== null && typeof item === 'object') {
          const child = buildTemp(`[${idx}]`, item, childPath);
          children.push({ child, label: `[${idx}]` });
          entries.push({
            key: `[${idx}]`,
            val: Array.isArray(item) ? `Array(${item.length})` : `{${Object.keys(item).length}}`,
            kind: 'ref',
          });
        } else {
          entries.push({
            key: `[${idx}]`,
            val: JSON.stringify(item),
            kind:
              typeof item === 'string'
                ? 'str'
                : typeof item === 'number'
                  ? 'num'
                  : typeof item === 'boolean'
                    ? 'bool'
                    : 'null',
          });
        }
      });
    } else if (val !== null && typeof val === 'object') {
      for (const [k, fv] of Object.entries(val as Record<string, unknown>)) {
        const seg = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(k) ? `.${k}` : `[${JSON.stringify(k)}]`;
        const childPath = `${jsonPath}${seg}`;
        if (fv !== null && typeof fv === 'object') {
          if (idSeq >= MAX_NODES) {
            truncated = true;
            continue;
          }
          const child = buildTemp(k, fv, childPath);
          children.push({ child, label: k });
          entries.push({
            key: k,
            val: Array.isArray(fv) ? `Array(${fv.length})` : `{${Object.keys(fv).length}}`,
            kind: 'ref',
          });
        } else {
          entries.push({
            key: k,
            val: JSON.stringify(fv),
            kind:
              typeof fv === 'string'
                ? 'str'
                : typeof fv === 'number'
                  ? 'num'
                  : typeof fv === 'boolean'
                    ? 'bool'
                    : 'null',
          });
        }
      }
    } else {
      entries.push({
        key: label,
        val: JSON.stringify(val),
        kind:
          typeof val === 'string'
            ? 'str'
            : typeof val === 'number'
              ? 'num'
              : typeof val === 'boolean'
                ? 'bool'
                : 'null',
      });
    }

    const visibleRows = Math.max(1, Math.min(entries.length, 14));
    const height = HEADER_H + visibleRows * ROW_H + 10;
    return {
      id,
      title: label,
      path: jsonPath,
      entries: entries.slice(0, 14),
      children,
      height,
      subtreeHeight: height,
    };
  };

  const computeSubtree = (n: TempNode): number => {
    if (n.children.length === 0) {
      n.subtreeHeight = n.height;
      return n.subtreeHeight;
    }
    let total = 0;
    for (let i = 0; i < n.children.length; i++) {
      total += computeSubtree(n.children[i].child);
      if (i > 0) total += V_GAP;
    }
    n.subtreeHeight = Math.max(n.height, total);
    return n.subtreeHeight;
  };

  const layout = (n: TempNode, depth: number, topY: number) => {
    const x = 24 + depth * (NODE_WIDTH + H_GAP);
    const y = topY + (n.subtreeHeight - n.height) / 2;
    nodes.push({
      id: n.id,
      title: n.title,
      path: n.path,
      entries: n.entries,
      x,
      y,
      width: NODE_WIDTH,
      height: n.height,
    });

    let curY = topY;
    for (const { child, label } of n.children) {
      const childY = curY + (child.subtreeHeight - child.height) / 2;
      const childX = 24 + (depth + 1) * (NODE_WIDTH + H_GAP);
      edges.push({
        id: `${n.id}->${child.id}`,
        fromX: x + NODE_WIDTH,
        fromY: y + n.height / 2,
        toX: childX,
        toY: childY + child.height / 2,
        label,
      });
      layout(child, depth + 1, curY);
      curY += child.subtreeHeight + V_GAP;
    }
  };

  const tempRoot = buildTemp('root', root, '$');
  computeSubtree(tempRoot);
  layout(tempRoot, 0, 24);
  return { nodes, edges, truncated };
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function JsonNodeGraph({
  data,
  searchLower,
  onCopyPath,
}: {
  data: unknown;
  searchLower: string;
  onCopyPath: (path: string) => void;
}) {
  const [zoom, setZoom] = useState(1);
  const scrollRef = useRef<HTMLDivElement>(null);
  const panRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
  }>({ active: false, moved: false, startX: 0, startY: 0, scrollLeft: 0, scrollTop: 0 });
  const [panning, setPanning] = useState(false);

  const { nodes, edges, truncated } = useMemo(() => buildGraph(data), [data]);

  const bounds = useMemo(() => {
    let maxX = 600;
    let maxY = 400;
    for (const n of nodes) {
      maxX = Math.max(maxX, n.x + n.width + 48);
      maxY = Math.max(maxY, n.y + n.height + 48);
    }
    return { width: maxX, height: maxY };
  }, [nodes]);

  const valClass = (kind: GraphNode['entries'][number]['kind']) => {
    if (kind === 'str') return 'text-emerald-400 [html.light_&]:text-emerald-700';
    if (kind === 'num') return 'text-amber-300 [html.light_&]:text-amber-700';
    if (kind === 'bool') return 'text-sky-400 [html.light_&]:text-sky-700';
    if (kind === 'ref') return 'text-indigo-300 [html.light_&]:text-indigo-600';
    return 'text-zinc-500';
  };

  const handleExportSvg = () => {
    const edgePaths = edges
      .map((e) => {
        const midX = (e.fromX + e.toX) / 2;
        return `<path d="M ${e.fromX} ${e.fromY} C ${midX} ${e.fromY}, ${midX} ${e.toY}, ${e.toX} ${e.toY}" fill="none" stroke="#6366f1" stroke-opacity="0.65" stroke-width="1.75" />`;
      })
      .join('\n');

    const nodeBoxes = nodes
      .map((n) => {
        const rows = n.entries
          .map((e, i) => {
            const ry = n.y + 30 + 18 + i * 22;
            const color =
              e.kind === 'str'
                ? '#34d399'
                : e.kind === 'num'
                  ? '#fcd34d'
                  : e.kind === 'bool'
                    ? '#38bdf8'
                    : e.kind === 'ref'
                      ? '#a5b4fc'
                      : '#71717a';
            return `<text x="${n.x + 10}" y="${ry}" font-family="monospace" font-size="11" fill="#a1a1aa">${escapeXml(e.key.slice(0, 14))}:</text><text x="${n.x + n.width - 10}" y="${ry}" text-anchor="end" font-family="monospace" font-size="11" fill="${color}">${escapeXml(e.val.slice(0, 18))}</text>`;
          })
          .join('');
        return `<g><rect x="${n.x}" y="${n.y}" width="${n.width}" height="${n.height}" rx="8" fill="#18181b" stroke="#3f3f46" /><rect x="${n.x}" y="${n.y}" width="${n.width}" height="30" rx="8" fill="#27272a" /><text x="${n.x + 10}" y="${n.y + 19}" font-family="monospace" font-size="11" font-weight="600" fill="#a5b4fc">${escapeXml(n.title.slice(0, 24))}</text>${rows}</g>`;
      })
      .join('\n');

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${bounds.width}" height="${bounds.height}" viewBox="0 0 ${bounds.width} ${bounds.height}"><rect width="100%" height="100%" fill="#09090b" />${edgePaths}${nodeBoxes}</svg>`;
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `json-node-graph-${Date.now()}.svg`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="relative flex h-full min-h-0 flex-col overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950 [html.light_&]:border-slate-200 [html.light_&]:bg-slate-50">
      {/* Zoom Controls */}
      <div className="flex items-center justify-between border-b border-zinc-800 bg-zinc-900/50 px-3 py-1.5 text-[11px] [html.light_&]:border-slate-200 [html.light_&]:bg-white">
        <div className="flex items-center gap-2 text-zinc-400 [html.light_&]:text-slate-600">
          <span>{nodes.length} nodes</span>
          {truncated && (
            <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-400">
              Showing first {MAX_NODES} nodes
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.4, Number((z - 0.15).toFixed(2))))}
            title="Zoom out"
            className="rounded border border-zinc-800 p-1 text-zinc-300 hover:bg-zinc-800 [html.light_&]:border-slate-200 [html.light_&]:text-slate-700 [html.light_&]:hover:bg-slate-100"
          >
            <Minus className="h-3 w-3" />
          </button>
          <span className="w-11 text-center font-mono text-[10px] text-zinc-300 [html.light_&]:text-slate-700">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.8, Number((z + 0.15).toFixed(2))))}
            title="Zoom in"
            className="rounded border border-zinc-800 p-1 text-zinc-300 hover:bg-zinc-800 [html.light_&]:border-slate-200 [html.light_&]:text-slate-700 [html.light_&]:hover:bg-slate-100"
          >
            <Plus className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            title="Reset zoom"
            className="rounded border border-zinc-800 p-1 text-zinc-300 hover:bg-zinc-800 [html.light_&]:border-slate-200 [html.light_&]:text-slate-700 [html.light_&]:hover:bg-slate-100"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={handleExportSvg}
            title="Export Node Graph as SVG"
            className="ml-1 inline-flex items-center gap-1 rounded border border-zinc-800 px-2 py-0.5 text-[10px] text-zinc-300 hover:bg-zinc-800 [html.light_&]:border-slate-200 [html.light_&]:text-slate-700 [html.light_&]:hover:bg-slate-100"
          >
            <Download className="h-3 w-3" />
            SVG
          </button>
        </div>
      </div>

      {/* Scrollable SVG + Node Canvas (drag to pan) */}
      <div
        ref={scrollRef}
        onMouseDown={(e) => {
          const el = scrollRef.current;
          if (!el) return;
          panRef.current = {
            active: true,
            moved: false,
            startX: e.clientX,
            startY: e.clientY,
            scrollLeft: el.scrollLeft,
            scrollTop: el.scrollTop,
          };
          setPanning(true);
        }}
        onMouseMove={(e) => {
          const el = scrollRef.current;
          if (!panRef.current.active || !el) return;
          const dx = e.clientX - panRef.current.startX;
          const dy = e.clientY - panRef.current.startY;
          if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
            panRef.current.moved = true;
          }
          el.scrollLeft = panRef.current.scrollLeft - dx;
          el.scrollTop = panRef.current.scrollTop - dy;
        }}
        onMouseUp={() => {
          panRef.current.active = false;
          setPanning(false);
        }}
        onMouseLeave={() => {
          panRef.current.active = false;
          setPanning(false);
        }}
        className={`relative flex-1 overflow-auto select-none ${panning ? 'cursor-grabbing' : 'cursor-grab'}`}
      >
        <div
          style={{
            width: bounds.width * zoom,
            height: bounds.height * zoom,
            position: 'relative',
          }}
        >
          <div
            style={{
              width: bounds.width,
              height: bounds.height,
              transform: `scale(${zoom})`,
              transformOrigin: 'top left',
              position: 'relative',
            }}
          >
            <svg
              width={bounds.width}
              height={bounds.height}
              className="pointer-events-none absolute inset-0"
            >
              {edges.map((e) => {
                const midX = (e.fromX + e.toX) / 2;
                const d = `M ${e.fromX} ${e.fromY} C ${midX} ${e.fromY}, ${midX} ${e.toY}, ${e.toX} ${e.toY}`;
                return (
                  <path
                    key={e.id}
                    d={d}
                    fill="none"
                    stroke="#6366f1"
                    strokeOpacity={0.55}
                    strokeWidth={1.75}
                  />
                );
              })}
            </svg>

            {nodes.map((node) => {
              const matched =
                Boolean(searchLower) &&
                (node.title.toLowerCase().includes(searchLower) ||
                  node.entries.some(
                    (e) =>
                      e.key.toLowerCase().includes(searchLower) ||
                      e.val.toLowerCase().includes(searchLower)
                  ));
              return (
                <div
                  key={node.id}
                  onClick={() => {
                    if (!panRef.current.moved) onCopyPath(node.path);
                  }}
                  title={`Click to copy path: ${node.path}`}
                  style={{
                    left: node.x,
                    top: node.y,
                    width: node.width,
                    height: node.height,
                  }}
                  className={`absolute cursor-pointer overflow-hidden rounded-lg border shadow-md transition-colors ${
                    matched
                      ? 'border-amber-400 bg-zinc-900 ring-2 ring-amber-400/40 [html.light_&]:bg-white'
                      : 'border-zinc-700/80 bg-zinc-900/95 hover:border-indigo-500 [html.light_&]:border-slate-300 [html.light_&]:bg-white'
                  }`}
                >
                  <div className="flex h-[30px] items-center justify-between border-b border-zinc-800 bg-zinc-800/70 px-2.5 font-mono text-[11px] font-semibold text-indigo-300 [html.light_&]:border-slate-200 [html.light_&]:bg-slate-100 [html.light_&]:text-indigo-700">
                    <span className="truncate">{node.title}</span>
                    <span className="ml-2 truncate text-[9px] font-normal text-zinc-400">
                      {node.path}
                    </span>
                  </div>
                  <div className="px-2.5 py-1 font-mono text-[11px]">
                    {node.entries.map((e, idx) => (
                      <div key={idx} className="flex h-[22px] items-center justify-between gap-2">
                        <span className="truncate text-zinc-400 [html.light_&]:text-slate-600">
                          {e.key}:
                        </span>
                        <span className={`truncate font-medium ${valClass(e.kind)}`}>{e.val}</span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
