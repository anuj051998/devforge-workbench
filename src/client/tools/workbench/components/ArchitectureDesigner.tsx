import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignStartVertical,
  ArrowDownToLine,
  ArrowUpFromLine,
  Copy,
  Download,
  FileCode2,
  FileJson,
  Grid,
  Hand,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Maximize2,
  MousePointer2,
  Play,
  Plus,
  Redo2,
  Save,
  Search,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  Workflow,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ProjectData } from '../../../../shared/types';
import { useToast } from '../../../components/ToastProvider';
import { ICON_OPTIONS, PaletteIcon, SvgIconPaths, SvgNodeShape, dashArrayFor } from './arch/archIcons';
import {
  COLOR_SWATCHES,
  NODE_CATALOG,
  TEMPLATES,
  computeEdgePath,
  getBestPorts,
  getPortPoint,
  type ArchCategory,
  type ArchDesign,
  type ArchEdge,
  type ArchIconId,
  type ArchLayer,
  type ArchNode,
  type ArchNodeStatus,
  type ArchPage,
  type ArchShape,
  type ArrowStyle,
  type EdgeRouting,
  type LineStyle,
  type PortSide,
} from './arch/archTypes';
import { autoLayoutGraph, exportDrawioXml, importDrawioXml, parseMermaidFlowchart } from './arch/archUtils';

const CATEGORIES: ArchCategory[] = [
  'Azure',
  'AWS',
  'GCP & DevOps',
  'General',
  'Compute & APIs',
  'Data & Messaging',
  'Security & Infra',
];
const PORT_SIDES: PortSide[] = ['top', 'right', 'bottom', 'left'];
const LAYERS: Array<{ id: ArchLayer; label: string }> = [
  { id: 'core', label: 'Core' },
  { id: 'network', label: 'Network' },
  { id: 'security', label: 'Security' },
  { id: 'data', label: 'Data' },
];

const STATUS_BADGE: Record<Exclude<ArchNodeStatus, 'none'>, { text: string; bg: string; fg: string }> = {
  healthy: { text: 'OK', bg: '#065f46', fg: '#6ee7b7' },
  spof: { text: 'SPOF', bg: '#7f1d1d', fg: '#fca5a5' },
  bottleneck: { text: 'SLOW', bg: '#78350f', fg: '#fcd34d' },
  planned: { text: 'PLAN', bg: '#312e81', fg: '#c7d2fe' },
};

type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

interface HistorySnapshot {
  nodes: ArchNode[];
  edges: ArchEdge[];
}

function normalizeNode(raw: Partial<ArchNode> & { id: string; kind: string }): ArchNode {
  const cat = NODE_CATALOG.find((c) => c.kind === raw.kind);
  return {
    id: raw.id,
    kind: raw.kind,
    shape: raw.shape ?? cat?.shape ?? (raw.kind === 'group' ? 'group' : 'card'),
    icon: raw.icon ?? cat?.icon ?? 'cpu',
    label: raw.label ?? cat?.label ?? 'Component',
    subtitle: raw.subtitle ?? cat?.defaultSub ?? '',
    x: raw.x ?? 100,
    y: raw.y ?? 100,
    w: raw.w ?? cat?.w ?? 160,
    h: raw.h ?? cat?.h ?? 68,
    color: raw.color ?? cat?.color ?? '#6366f1',
    fill: raw.fill,
    borderStyle: raw.borderStyle,
    notes: raw.notes,
    status: raw.status ?? 'none',
    layer: raw.layer ?? 'core',
    linkedCollectionId: raw.linkedCollectionId,
  };
}

export function ArchitectureDesigner({
  project,
  onOpenMermaid,
}: {
  project: ProjectData;
  onOpenMermaid?: (mermaidCode: string) => void;
}) {
  const { notify } = useToast();
  const [savedDesigns, setSavedDesigns] = useState<ArchDesign[]>([]);

  const [designId, setDesignId] = useState<string>(() => crypto.randomUUID());
  const [designName, setDesignName] = useState('Microservices & Event Bus');
  const [pages, setPages] = useState<ArchPage[]>(() => [
    {
      id: 'page_1',
      name: 'System Context',
      nodes: structuredClone(TEMPLATES[0].nodes),
      edges: structuredClone(TEMPLATES[0].edges),
    },
  ]);
  const [activePageId, setActivePageId] = useState<string>('page_1');
  const [nodes, setNodes] = useState<ArchNode[]>(() => structuredClone(TEMPLATES[0].nodes));
  const [edges, setEdges] = useState<ArchEdge[]>(() => structuredClone(TEMPLATES[0].edges));

  const [past, setPast] = useState<HistorySnapshot[]>([]);
  const [future, setFuture] = useState<HistorySnapshot[]>([]);

  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>([]);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [connectFromId, setConnectFromId] = useState<string | null>(null);
  const [editingLabel, setEditingLabel] = useState<{ kind: 'node' | 'edge' | 'page'; id: string; text: string } | null>(null);

  const [toolMode, setToolMode] = useState<'select' | 'pan'>('select');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [snapToGrid, setSnapToGrid] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [showMinimap, setShowMinimap] = useState(true);
  const [animateFlows, setAnimateFlows] = useState(false);
  const [isLight, setIsLight] = useState(() =>
    typeof document !== 'undefined' && document.documentElement.classList.contains('light')
  );

  useEffect(() => {
    const el = document.documentElement;
    const update = () => setIsLight(el.classList.contains('light'));
    update();
    const obs = new MutationObserver(update);
    obs.observe(el, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);
  const [defaultRouting, setDefaultRouting] = useState<EdgeRouting>('orthogonal');
  const [visibleLayers, setVisibleLayers] = useState<Record<ArchLayer, boolean>>({
    core: true,
    network: true,
    security: true,
    data: true,
  });

  const [paletteSearch, setPaletteSearch] = useState('');
  const [collapsedCats, setCollapsedCats] = useState<Record<string, boolean>>({});
  const [showMermaidModal, setShowMermaidModal] = useState(false);
  const [mermaidInput, setMermaidInput] = useState(
    'flowchart LR\n  User((User)) -->|HTTPS| GW[API Gateway]\n  GW --> Svc[Orders Service]\n  Svc --> DB[(PostgreSQL)]'
  );

  const [marquee, setMarquee] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const [wirePreview, setWirePreview] = useState<{
    fromId: string;
    fromPort: PortSide;
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);

  const dragRef = useRef<
    | {
        type: 'nodes';
        startX: number;
        startY: number;
        origins: Record<string, { x: number; y: number }>;
        moved: boolean;
      }
    | { type: 'pan'; startX: number; startY: number; origX: number; origY: number }
    | { type: 'marquee'; startX: number; startY: number }
    | { type: 'resize'; nodeId: string; handle: ResizeHandle; startX: number; startY: number; orig: ArchNode; moved: boolean }
    | { type: 'wire'; fromId: string; fromPort: PortSide; x1: number; y1: number }
    | null
  >(null);

  const svgRef = useRef<SVGSVGElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const pushHistory = useCallback(
    (snapNodes: ArchNode[] = nodes, snapEdges: ArchEdge[] = edges) => {
      setPast((prev) => [...prev.slice(-39), { nodes: structuredClone(snapNodes), edges: structuredClone(snapEdges) }]);
      setFuture([]);
    },
    [nodes, edges]
  );

  const undo = useCallback(() => {
    if (past.length === 0) return;
    const prevSnap = past[past.length - 1];
    setFuture((f) => [{ nodes: structuredClone(nodes), edges: structuredClone(edges) }, ...f]);
    setPast((p) => p.slice(0, -1));
    setNodes(prevSnap.nodes);
    setEdges(prevSnap.edges);
    setSelectedNodeIds([]);
    setSelectedEdgeId(null);
  }, [past, nodes, edges]);

  const redo = useCallback(() => {
    if (future.length === 0) return;
    const nextSnap = future[0];
    setPast((p) => [...p, { nodes: structuredClone(nodes), edges: structuredClone(edges) }]);
    setFuture((f) => f.slice(1));
    setNodes(nextSnap.nodes);
    setEdges(nextSnap.edges);
    setSelectedNodeIds([]);
    setSelectedEdgeId(null);
  }, [future, nodes, edges]);

  useEffect(() => {
    let active = true;
    void fetch(`/api/workbench/arch-designs?folderPath=${encodeURIComponent(project.folderPath)}`)
      .then((r) => (r.ok ? r.json() : { designs: [] }))
      .then((data: { designs?: ArchDesign[] }) => {
        if (active) setSavedDesigns(Array.isArray(data.designs) ? data.designs : []);
      })
      .catch(() => {
        if (active) setSavedDesigns([]);
      });
    return () => {
      active = false;
    };
  }, [project.folderPath]);

  const saveDesignToServer = useCallback(
    async (entry: ArchDesign) => {
      const next = [entry, ...savedDesigns.filter((d) => d.id !== entry.id)];
      setSavedDesigns(next);
      try {
        await fetch('/api/workbench/arch-designs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ folderPath: project.folderPath, design: entry }),
        });
      } catch {
        // ignore transient network errors
      }
    },
    [project.folderPath, savedDesigns]
  );

  const deleteSavedDesign = useCallback(
    async (id: string) => {
      setSavedDesigns((prev) => prev.filter((x) => x.id !== id));
      try {
        await fetch(`/api/workbench/arch-designs/${encodeURIComponent(id)}?folderPath=${encodeURIComponent(project.folderPath)}`, {
          method: 'DELETE',
        });
      } catch {
        // ignore
      }
    },
    [project.folderPath]
  );

  const syncedPages = useCallback(
    (currNodes = nodes, currEdges = edges): ArchPage[] =>
      pages.map((p) => (p.id === activePageId ? { ...p, nodes: currNodes, edges: currEdges } : p)),
    [pages, activePageId, nodes, edges]
  );

  const switchPage = (targetId: string) => {
    if (targetId === activePageId) return;
    const updated = syncedPages();
    setPages(updated);
    const target = updated.find((p) => p.id === targetId);
    if (target) {
      setActivePageId(target.id);
      setNodes(structuredClone(target.nodes));
      setEdges(structuredClone(target.edges));
      setSelectedNodeIds([]);
      setSelectedEdgeId(null);
      setPast([]);
      setFuture([]);
    }
  };

  const addPage = () => {
    const updated = syncedPages();
    const newId = `page_${crypto.randomUUID().slice(0, 6)}`;
    const newPage: ArchPage = {
      id: newId,
      name: `View ${updated.length + 1}`,
      nodes: [],
      edges: [],
    };
    setPages([...updated, newPage]);
    setActivePageId(newId);
    setNodes([]);
    setEdges([]);
    setSelectedNodeIds([]);
    setSelectedEdgeId(null);
    setPast([]);
    setFuture([]);
  };

  const deletePage = (id: string) => {
    if (pages.length <= 1) return;
    const remaining = syncedPages().filter((p) => p.id !== id);
    setPages(remaining);
    if (activePageId === id) {
      const next = remaining[0];
      setActivePageId(next.id);
      setNodes(structuredClone(next.nodes));
      setEdges(structuredClone(next.edges));
      setSelectedNodeIds([]);
      setSelectedEdgeId(null);
    }
  };

  const handleSave = useCallback(() => {
    const allPages = syncedPages();
    setPages(allPages);
    const entry: ArchDesign = {
      id: designId,
      name: designName.trim() || 'Untitled Architecture',
      updatedAt: new Date().toISOString(),
      nodes,
      edges,
      pages: allPages,
    };
    void saveDesignToServer(entry);
    notify(`Saved architecture "${entry.name}"`, 'success');
  }, [designId, designName, nodes, edges, syncedPages, saveDesignToServer, notify]);

  const deleteSelected = useCallback(() => {
    if (selectedNodeIds.length > 0) {
      pushHistory();
      const delSet = new Set(selectedNodeIds);
      setNodes((prev) => prev.filter((n) => !delSet.has(n.id)));
      setEdges((prev) => prev.filter((e) => !delSet.has(e.from) && !delSet.has(e.to)));
      setSelectedNodeIds([]);
    } else if (selectedEdgeId) {
      pushHistory();
      setEdges((prev) => prev.filter((e) => e.id !== selectedEdgeId));
      setSelectedEdgeId(null);
    }
  }, [selectedNodeIds, selectedEdgeId, pushHistory]);

  const duplicateSelected = useCallback(() => {
    if (selectedNodeIds.length === 0) return;
    pushHistory();
    const newIds: string[] = [];
    const copies: ArchNode[] = [];
    for (const sid of selectedNodeIds) {
      const orig = nodes.find((n) => n.id === sid);
      if (!orig) continue;
      const id = `n_${crypto.randomUUID().slice(0, 6)}`;
      newIds.push(id);
      copies.push({
        ...structuredClone(orig),
        id,
        x: orig.x + 24,
        y: orig.y + 24,
        label: selectedNodeIds.length === 1 ? `${orig.label} Copy` : orig.label,
      });
    }
    setNodes((prev) => [...prev, ...copies]);
    setSelectedNodeIds(newIds);
    setSelectedEdgeId(null);
  }, [selectedNodeIds, nodes, pushHistory]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        duplicateSelected();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setSelectedNodeIds(nodes.map((n) => n.id));
        setSelectedEdgeId(null);
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        deleteSelected();
      } else if (e.key === 'Escape') {
        setConnectFromId(null);
        setWirePreview(null);
        setMarquee(null);
        setSelectedNodeIds([]);
        setSelectedEdgeId(null);
        setEditingLabel(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [deleteSelected, duplicateSelected, undo, redo, nodes]);

  const toCanvasCoords = useCallback(
    (clientX: number, clientY: number) => {
      const rect = svgRef.current?.getBoundingClientRect();
      if (!rect) return { x: 100, y: 100 };
      return {
        x: (clientX - rect.left - pan.x) / zoom,
        y: (clientY - rect.top - pan.y) / zoom,
      };
    },
    [pan, zoom]
  );

  const addNodeAt = (kind: string, cx?: number, cy?: number) => {
    const meta = NODE_CATALOG.find((c) => c.kind === kind) ?? NODE_CATALOG[0];
    pushHistory();
    const id = `n_${crypto.randomUUID().slice(0, 6)}`;
    const offset = (nodes.length % 6) * 24;
    const w = meta.w ?? 160;
    const h = meta.h ?? 68;
    let x = cx !== undefined ? cx - w / 2 : 160 - pan.x / zoom + offset;
    let y = cy !== undefined ? cy - h / 2 : 120 - pan.y / zoom + offset;
    if (snapToGrid) {
      x = Math.round(x / 10) * 10;
      y = Math.round(y / 10) * 10;
    }
    const newNode: ArchNode = {
      id,
      kind: meta.kind,
      shape: meta.shape,
      icon: meta.icon,
      label: meta.label,
      subtitle: meta.defaultSub,
      x,
      y,
      w,
      h,
      color: meta.color,
      layer: 'core',
      status: 'none',
    };
    setNodes((prev) => (meta.shape === 'group' ? [newNode, ...prev] : [...prev, newNode]));
    setSelectedNodeIds([id]);
    setSelectedEdgeId(null);
  };

  const handleNodeMouseDown = (e: React.MouseEvent, node: ArchNode) => {
    e.stopPropagation();
    if (connectFromId) {
      if (connectFromId !== node.id) {
        pushHistory();
        const edgeId = `e_${crypto.randomUUID().slice(0, 6)}`;
        setEdges((prev) => [
          ...prev,
          { id: edgeId, from: connectFromId, to: node.id, label: 'HTTPS', routing: defaultRouting, layer: 'core' },
        ]);
        setSelectedEdgeId(edgeId);
        setSelectedNodeIds([]);
      }
      setConnectFromId(null);
      return;
    }

    let nextSelected: string[];
    if (e.shiftKey) {
      nextSelected = selectedNodeIds.includes(node.id)
        ? selectedNodeIds.filter((id) => id !== node.id)
        : [...selectedNodeIds, node.id];
    } else if (selectedNodeIds.includes(node.id)) {
      nextSelected = selectedNodeIds;
    } else {
      nextSelected = [node.id];
    }
    setSelectedNodeIds(nextSelected);
    setSelectedEdgeId(null);

    const origins: Record<string, { x: number; y: number }> = {};
    for (const n of nodes) {
      if (nextSelected.includes(n.id)) origins[n.id] = { x: n.x, y: n.y };
    }
    dragRef.current = {
      type: 'nodes',
      startX: e.clientX,
      startY: e.clientY,
      origins,
      moved: false,
    };
  };

  const handlePortMouseDown = (e: React.MouseEvent, node: ArchNode, side: PortSide) => {
    e.stopPropagation();
    const pt = getPortPoint(node, side);
    dragRef.current = { type: 'wire', fromId: node.id, fromPort: side, x1: pt.x, y1: pt.y };
    setWirePreview({ fromId: node.id, fromPort: side, x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y });
  };

  const handleResizeMouseDown = (e: React.MouseEvent, node: ArchNode, handle: ResizeHandle) => {
    e.stopPropagation();
    dragRef.current = {
      type: 'resize',
      nodeId: node.id,
      handle,
      startX: e.clientX,
      startY: e.clientY,
      orig: { ...node },
      moved: false,
    };
  };

  const handleCanvasMouseDown = (e: React.MouseEvent) => {
    if (editingLabel) commitInlineEdit();
    setSelectedNodeIds([]);
    setSelectedEdgeId(null);
    setConnectFromId(null);

    if (toolMode === 'pan' || e.button === 1 || e.altKey) {
      dragRef.current = {
        type: 'pan',
        startX: e.clientX,
        startY: e.clientY,
        origX: pan.x,
        origY: pan.y,
      };
    } else {
      const pt = toCanvasCoords(e.clientX, e.clientY);
      dragRef.current = { type: 'marquee', startX: pt.x, startY: pt.y };
      setMarquee({ x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y });
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    const d = dragRef.current;
    if (!d) return;

    if (d.type === 'wire') {
      const pt = toCanvasCoords(e.clientX, e.clientY);
      setWirePreview({ fromId: d.fromId, fromPort: d.fromPort, x1: d.x1, y1: d.y1, x2: pt.x, y2: pt.y });
      return;
    }

    if (d.type === 'marquee') {
      const pt = toCanvasCoords(e.clientX, e.clientY);
      setMarquee({ x1: d.startX, y1: d.startY, x2: pt.x, y2: pt.y });
      return;
    }

    const dx = (e.clientX - d.startX) / zoom;
    const dy = (e.clientY - d.startY) / zoom;

    if (d.type === 'nodes') {
      if (!d.moved && (Math.abs(dx) > 2 || Math.abs(dy) > 2)) {
        pushHistory();
        d.moved = true;
      }
      setNodes((prev) =>
        prev.map((n) => {
          const orig = d.origins[n.id];
          if (!orig) return n;
          let nx = orig.x + dx;
          let ny = orig.y + dy;
          if (snapToGrid) {
            nx = Math.round(nx / 10) * 10;
            ny = Math.round(ny / 10) * 10;
          }
          return { ...n, x: nx, y: ny };
        })
      );
    } else if (d.type === 'resize') {
      if (!d.moved && (Math.abs(dx) > 2 || Math.abs(dy) > 2)) {
        pushHistory();
        d.moved = true;
      }
      const { orig, handle } = d;
      let { x, y, w, h } = orig;
      const minW = 70;
      const minH = 44;
      if (handle.includes('e')) w = Math.max(minW, orig.w + dx);
      if (handle.includes('s')) h = Math.max(minH, orig.h + dy);
      if (handle.includes('w')) {
        const nw = Math.max(minW, orig.w - dx);
        x = orig.x + (orig.w - nw);
        w = nw;
      }
      if (handle.includes('n')) {
        const nh = Math.max(minH, orig.h - dy);
        y = orig.y + (orig.h - nh);
        h = nh;
      }
      if (snapToGrid) {
        x = Math.round(x / 10) * 10;
        y = Math.round(y / 10) * 10;
        w = Math.round(w / 10) * 10;
        h = Math.round(h / 10) * 10;
      }
      setNodes((prev) => prev.map((n) => (n.id === d.nodeId ? { ...n, x, y, w, h } : n)));
    } else if (d.type === 'pan') {
      setPan({
        x: d.origX + (e.clientX - d.startX),
        y: d.origY + (e.clientY - d.startY),
      });
    }
  };

  const handleMouseUp = (e: React.MouseEvent) => {
    const d = dragRef.current;
    if (d?.type === 'marquee' && marquee) {
      const rx = Math.min(marquee.x1, marquee.x2);
      const ry = Math.min(marquee.y1, marquee.y2);
      const rw = Math.abs(marquee.x2 - marquee.x1);
      const rh = Math.abs(marquee.y2 - marquee.y1);
      if (rw > 6 && rh > 6) {
        const hits = nodes
          .filter((n) => n.x + n.w >= rx && n.x <= rx + rw && n.y + n.h >= ry && n.y <= ry + rh)
          .map((n) => n.id);
        setSelectedNodeIds(hits);
      }
      setMarquee(null);
    } else if (d?.type === 'wire') {
      const pt = toCanvasCoords(e.clientX, e.clientY);
      const target = [...nodes]
        .reverse()
        .find((n) => n.id !== d.fromId && pt.x >= n.x - 10 && pt.x <= n.x + n.w + 10 && pt.y >= n.y - 10 && pt.y <= n.y + n.h + 10);
      if (target) {
        pushHistory();
        const edgeId = `e_${crypto.randomUUID().slice(0, 6)}`;
        const dists = PORT_SIDES.map((s) => {
          const gp = getPortPoint(target, s);
          return { s, dist: Math.hypot(gp.x - pt.x, gp.y - pt.y) };
        }).sort((a, b) => a.dist - b.dist);
        setEdges((prev) => [
          ...prev,
          {
            id: edgeId,
            from: d.fromId,
            to: target.id,
            fromPort: d.fromPort,
            toPort: dists[0].s,
            label: 'HTTPS',
            routing: defaultRouting,
            layer: 'core',
          },
        ]);
        setSelectedEdgeId(edgeId);
        setSelectedNodeIds([]);
      }
      setWirePreview(null);
    }
    dragRef.current = null;
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) > 0) {
      const factor = e.deltaY < 0 ? 1.08 : 0.92;
      setZoom((z) => Math.min(2.2, Math.max(0.35, Number((z * factor).toFixed(2)))));
    }
  };

  const fitToScreen = () => {
    if (nodes.length === 0 || !containerRef.current) {
      setPan({ x: 0, y: 0 });
      setZoom(1);
      return;
    }
    const minX = Math.min(...nodes.map((n) => n.x));
    const minY = Math.min(...nodes.map((n) => n.y));
    const maxX = Math.max(...nodes.map((n) => n.x + n.w));
    const maxY = Math.max(...nodes.map((n) => n.y + n.h));
    const rect = containerRef.current.getBoundingClientRect();
    const pad = 48;
    const bw = Math.max(100, maxX - minX);
    const bh = Math.max(100, maxY - minY);
    const nextZoom = Math.min(1.3, Math.max(0.4, Math.min((rect.width - pad * 2) / bw, (rect.height - pad * 2) / bh)));
    setZoom(Number(nextZoom.toFixed(2)));
    setPan({
      x: (rect.width - bw * nextZoom) / 2 - minX * nextZoom,
      y: (rect.height - bh * nextZoom) / 2 - minY * nextZoom,
    });
  };

  const alignSelected = (mode: 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom' | 'distH' | 'distV') => {
    const sel = nodes.filter((n) => selectedNodeIds.includes(n.id));
    if (sel.length < 2) return;
    pushHistory();

    const updates = new Map<string, { x: number; y: number }>();
    if (mode === 'left') {
      const minX = Math.min(...sel.map((n) => n.x));
      sel.forEach((n) => updates.set(n.id, { x: minX, y: n.y }));
    } else if (mode === 'right') {
      const maxR = Math.max(...sel.map((n) => n.x + n.w));
      sel.forEach((n) => updates.set(n.id, { x: maxR - n.w, y: n.y }));
    } else if (mode === 'centerX') {
      const avg = sel.reduce((s, n) => s + n.x + n.w / 2, 0) / sel.length;
      sel.forEach((n) => updates.set(n.id, { x: Math.round(avg - n.w / 2), y: n.y }));
    } else if (mode === 'top') {
      const minY = Math.min(...sel.map((n) => n.y));
      sel.forEach((n) => updates.set(n.id, { x: n.x, y: minY }));
    } else if (mode === 'bottom') {
      const maxB = Math.max(...sel.map((n) => n.y + n.h));
      sel.forEach((n) => updates.set(n.id, { x: n.x, y: maxB - n.h }));
    } else if (mode === 'centerY') {
      const avg = sel.reduce((s, n) => s + n.y + n.h / 2, 0) / sel.length;
      sel.forEach((n) => updates.set(n.id, { x: n.x, y: Math.round(avg - n.h / 2) }));
    } else if (mode === 'distH' && sel.length >= 3) {
      const sorted = [...sel].sort((a, b) => a.x - b.x);
      const minX = sorted[0].x;
      const maxX = sorted[sorted.length - 1].x;
      const step = (maxX - minX) / (sorted.length - 1);
      sorted.forEach((n, i) => updates.set(n.id, { x: Math.round(minX + i * step), y: n.y }));
    } else if (mode === 'distV' && sel.length >= 3) {
      const sorted = [...sel].sort((a, b) => a.y - b.y);
      const minY = sorted[0].y;
      const maxY = sorted[sorted.length - 1].y;
      const step = (maxY - minY) / (sorted.length - 1);
      sorted.forEach((n, i) => updates.set(n.id, { x: n.x, y: Math.round(minY + i * step) }));
    }

    setNodes((prev) => prev.map((n) => (updates.has(n.id) ? { ...n, ...updates.get(n.id)! } : n)));
  };

  const commitInlineEdit = () => {
    if (!editingLabel) return;
    if (editingLabel.kind === 'page') {
      setPages((prev) => prev.map((p) => (p.id === editingLabel.id ? { ...p, name: editingLabel.text || p.name } : p)));
      setEditingLabel(null);
      return;
    }
    pushHistory();
    if (editingLabel.kind === 'node') {
      setNodes((prev) => prev.map((n) => (n.id === editingLabel.id ? { ...n, label: editingLabel.text } : n)));
    } else {
      setEdges((prev) => prev.map((ed) => (ed.id === editingLabel.id ? { ...ed, label: editingLabel.text } : ed)));
    }
    setEditingLabel(null);
  };

  const exportMermaid = () => {
    const lines = ['flowchart LR'];
    for (const n of nodes) {
      if (n.shape === 'group') continue;
      lines.push(`  ${n.id}["${n.label} (${n.subtitle})"]`);
    }
    for (const edge of edges) {
      const isDashed = edge.lineStyle === 'dashed' || edge.lineStyle === 'dotted' || edge.dashed;
      const arrow = edge.arrow === 'both' ? '<-->' : isDashed ? '-.->' : '-->';
      const lbl = edge.label ? `|${edge.label}|` : '';
      lines.push(`  ${edge.from} ${arrow}${lbl} ${edge.to}`);
    }
    const code = lines.join('\n');
    if (onOpenMermaid) {
      onOpenMermaid(code);
    } else {
      void navigator.clipboard.writeText(code);
      notify('Copied Mermaid flowchart to clipboard', 'success');
    }
  };

  const exportSvg = () => {
    if (!svgRef.current) return;
    const serializer = new XMLSerializer();
    const svgStr = serializer.serializeToString(svgRef.current);
    const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${designName.replace(/[^a-z0-9-_]+/gi, '_') || 'architecture'}.svg`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Exported SVG diagram', 'success');
  };

  const exportPng = () => {
    if (!svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const serializer = new XMLSerializer();
    const clone = svgRef.current.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('width', String(Math.max(1200, Math.round(rect.width))));
    clone.setAttribute('height', String(Math.max(750, Math.round(rect.height))));
    const svgStr = serializer.serializeToString(clone);
    const img = new Image();
    const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = clone.width.baseVal.value * 2;
      canvas.height = clone.height.baseVal.value * 2;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = isLight ? '#f8fafc' : '#09090b';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.scale(2, 2);
        ctx.drawImage(img, 0, 0);
        canvas.toBlob((pngBlob) => {
          if (pngBlob) {
            const pUrl = URL.createObjectURL(pngBlob);
            const a = document.createElement('a');
            a.href = pUrl;
            a.download = `${designName.replace(/[^a-z0-9-_]+/gi, '_') || 'architecture'}.png`;
            a.click();
            URL.revokeObjectURL(pUrl);
            notify('Exported high-res PNG diagram', 'success');
          }
        }, 'image/png');
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  const exportDrawio = () => {
    const xml = exportDrawioXml(designName, nodes, edges);
    const blob = new Blob([xml], { type: 'application/xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${designName.replace(/[^a-z0-9-_]+/gi, '_') || 'architecture'}.drawio`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Exported .drawio XML file', 'success');
  };

  const exportJson = () => {
    const allPages = syncedPages();
    const payload: ArchDesign = {
      id: designId,
      name: designName,
      updatedAt: new Date().toISOString(),
      nodes,
      edges,
      pages: allPages,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${designName.replace(/[^a-z0-9-_]+/gi, '_') || 'architecture'}.arch.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Exported architecture JSON', 'success');
  };

  const importFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = String(reader.result);
        if (file.name.endsWith('.drawio') || file.name.endsWith('.xml') || text.trim().startsWith('<mxfile')) {
          const parsed = importDrawioXml(text);
          pushHistory();
          setDesignId(crypto.randomUUID());
          setDesignName(file.name.replace(/\.(drawio|xml)$/i, ''));
          setNodes(parsed.nodes);
          setEdges(parsed.edges);
          setSelectedNodeIds([]);
          setSelectedEdgeId(null);
          notify(`Imported ${parsed.nodes.length} nodes from .drawio`, 'success');
          return;
        }
        const parsed = JSON.parse(text) as Partial<ArchDesign>;
        if (!Array.isArray(parsed.nodes) && !Array.isArray(parsed.pages)) throw new Error('Invalid architecture JSON');
        pushHistory();
        setDesignId(parsed.id || crypto.randomUUID());
        setDesignName(parsed.name || file.name.replace(/\.arch\.json$/i, ''));
        if (parsed.pages && parsed.pages.length > 0) {
          const normPages = parsed.pages.map((p) => ({
            ...p,
            nodes: p.nodes.map((n) => normalizeNode(n as Partial<ArchNode> & { id: string; kind: string })),
          }));
          setPages(normPages);
          setActivePageId(normPages[0].id);
          setNodes(structuredClone(normPages[0].nodes));
          setEdges(structuredClone(normPages[0].edges));
        } else if (parsed.nodes) {
          const normNodes = parsed.nodes.map((n) => normalizeNode(n as Partial<ArchNode> & { id: string; kind: string }));
          setNodes(normNodes);
          setEdges(Array.isArray(parsed.edges) ? parsed.edges : []);
        }
        notify('Imported architecture JSON', 'success');
      } catch {
        notify('Failed to import architecture file', 'error');
      }
    };
    reader.readAsText(file);
  };

  const importFromCollections = () => {
    if (project.collections.length === 0) {
      notify('No collections in current project to import', 'info');
      return;
    }
    pushHistory();
    const nextNodes: ArchNode[] = [
      {
        id: 'gw_col',
        kind: 'gateway',
        shape: 'hexagon',
        icon: 'server',
        label: project.name || 'API Gateway',
        subtitle: `${project.collections.length} Collections`,
        x: 80,
        y: 160,
        w: 175,
        h: 72,
        color: '#6366f1',
        layer: 'core',
      },
    ];
    const nextEdges: ArchEdge[] = [];
    project.collections.forEach((col, idx) => {
      const nid = `col_${idx}`;
      nextNodes.push({
        id: nid,
        kind: 'service',
        shape: 'card',
        icon: 'cpu',
        label: col.name,
        subtitle: `${col.requests.length + col.folders.reduce((s, f) => s + f.requests.length, 0)} endpoints`,
        x: 340,
        y: 60 + idx * 100,
        w: 185,
        h: 68,
        color: '#a855f7',
        layer: 'core',
        linkedCollectionId: col.id,
      });
      nextEdges.push({
        id: `ec_${idx}`,
        from: 'gw_col',
        to: nid,
        label: 'HTTPS',
        routing: defaultRouting,
        layer: 'core',
      });
    });
    setNodes(nextNodes);
    setEdges(nextEdges);
    setDesignName(`${project.name} Architecture`);
    notify(`Generated architecture from ${project.collections.length} collection(s)`, 'success');
  };

  const bringToFront = (id: string) => {
    pushHistory();
    setNodes((prev) => {
      const target = prev.find((n) => n.id === id);
      if (!target) return prev;
      return [...prev.filter((n) => n.id !== id), target];
    });
  };

  const sendToBack = (id: string) => {
    pushHistory();
    setNodes((prev) => {
      const target = prev.find((n) => n.id === id);
      if (!target) return prev;
      return [target, ...prev.filter((n) => n.id !== id)];
    });
  };

  const singleSelectedNode = useMemo(
    () => (selectedNodeIds.length === 1 ? nodes.find((n) => n.id === selectedNodeIds[0]) ?? null : null),
    [nodes, selectedNodeIds]
  );
  const selectedEdge = useMemo(() => edges.find((e) => e.id === selectedEdgeId) ?? null, [edges, selectedEdgeId]);

  const visibleNodes = useMemo(
    () => nodes.filter((n) => visibleLayers[n.layer ?? 'core'] !== false),
    [nodes, visibleLayers]
  );
  const visibleNodeIdSet = useMemo(() => new Set(visibleNodes.map((n) => n.id)), [visibleNodes]);
  const visibleEdges = useMemo(
    () =>
      edges.filter(
        (e) =>
          visibleLayers[e.layer ?? 'core'] !== false &&
          visibleNodeIdSet.has(e.from) &&
          visibleNodeIdSet.has(e.to)
      ),
    [edges, visibleLayers, visibleNodeIdSet]
  );

  const filteredCatalog = useMemo(() => {
    const q = paletteSearch.trim().toLowerCase();
    if (!q) return NODE_CATALOG;
    return NODE_CATALOG.filter(
      (c) =>
        c.label.toLowerCase().includes(q) ||
        c.defaultSub.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q) ||
        c.shape.toLowerCase().includes(q)
    );
  }, [paletteSearch]);

  const minimapBounds = useMemo(() => {
    if (visibleNodes.length === 0) return { minX: 0, minY: 0, w: 1000, h: 600 };
    const minX = Math.min(0, ...visibleNodes.map((n) => n.x)) - 40;
    const minY = Math.min(0, ...visibleNodes.map((n) => n.y)) - 40;
    const maxX = Math.max(960, ...visibleNodes.map((n) => n.x + n.w)) + 40;
    const maxY = Math.max(540, ...visibleNodes.map((n) => n.y + n.h)) + 40;
    return { minX, minY, w: maxX - minX, h: maxY - minY };
  }, [visibleNodes]);

  const linkedCollection = useMemo(() => {
    if (!singleSelectedNode?.linkedCollectionId) return null;
    return project.collections.find((c) => c.id === singleSelectedNode.linkedCollectionId) ?? null;
  }, [singleSelectedNode, project.collections]);

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-zinc-950 text-zinc-100">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900/70 px-3 py-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Workflow className="h-4 w-4 text-indigo-400" />
          <input
            id="arch-design-name"
            name="designName"
            aria-label="Diagram Name"
            type="text"
            value={designName}
            onChange={(e) => setDesignName(e.target.value)}
            className="w-44 rounded border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-xs font-semibold text-zinc-100 focus:border-indigo-500 focus:outline-none"
          />
          <select
            aria-label="Load Template"
            value=""
            onChange={(e) => {
              const tpl = TEMPLATES.find((t) => t.name === e.target.value);
              if (tpl) {
                pushHistory();
                setDesignId(crypto.randomUUID());
                setDesignName(tpl.name);
                setNodes(structuredClone(tpl.nodes));
                setEdges(structuredClone(tpl.edges));
                setSelectedNodeIds([]);
                setSelectedEdgeId(null);
              }
            }}
            className="rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-zinc-300"
          >
            <option value="">Load Template...</option>
            {TEMPLATES.map((t) => (
              <option key={t.name} value={t.name}>
                {t.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={importFromCollections}
            className="rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-200 hover:bg-zinc-800"
          >
            From Project APIs
          </button>

          <div className="mx-0.5 h-4 w-px bg-zinc-800" />

          {/* Select vs Pan */}
          <button
            type="button"
            onClick={() => setToolMode('select')}
            title="Select & Marquee Box"
            className={`rounded border p-1.5 ${
              toolMode === 'select' ? 'border-indigo-500 bg-indigo-500/20 text-indigo-300' : 'border-zinc-800 bg-zinc-900 text-zinc-400'
            }`}
          >
            <MousePointer2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setToolMode('pan')}
            title="Pan Canvas (or Alt+Drag)"
            className={`rounded border p-1.5 ${
              toolMode === 'pan' ? 'border-indigo-500 bg-indigo-500/20 text-indigo-300' : 'border-zinc-800 bg-zinc-900 text-zinc-400'
            }`}
          >
            <Hand className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={undo}
            disabled={past.length === 0}
            title="Undo (Ctrl+Z)"
            className="rounded border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-300 hover:bg-zinc-800 disabled:opacity-40"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={redo}
            disabled={future.length === 0}
            title="Redo (Ctrl+Y)"
            className="rounded border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-300 hover:bg-zinc-800 disabled:opacity-40"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>

          <div className="mx-0.5 h-4 w-px bg-zinc-800" />

          <button
            type="button"
            onClick={() => {
              pushHistory();
              setNodes((prev) => autoLayoutGraph(prev, edges, 'LR'));
              notify('Applied Left-to-Right Auto-Layout', 'success');
            }}
            title="Auto-Layout Left-to-Right"
            className="flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-200 hover:bg-zinc-800"
          >
            <LayoutGrid className="h-3 w-3 text-indigo-400" />
            LR
          </button>
          <button
            type="button"
            onClick={() => {
              pushHistory();
              setNodes((prev) => autoLayoutGraph(prev, edges, 'TB'));
              notify('Applied Top-to-Bottom Auto-Layout', 'success');
            }}
            title="Auto-Layout Top-to-Bottom"
            className="flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-200 hover:bg-zinc-800"
          >
            <LayoutGrid className="h-3 w-3 text-emerald-400" />
            TB
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setAnimateFlows((a) => !a)}
            title="Animate Traffic Flows"
            className={`flex items-center gap-1 rounded border px-2 py-1 text-xs transition ${
              animateFlows
                ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-300'
                : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
            }`}
          >
            <Play className="h-3 w-3" />
            Animate
          </button>

          <button
            type="button"
            onClick={() => {
              if (selectedNodeIds.length === 1) {
                setConnectFromId(selectedNodeIds[0]);
                notify('Click target node to connect', 'info');
              } else {
                notify('Drag from any node port dot, or select 1 node and click Connect', 'info');
              }
            }}
            className={`rounded border px-2 py-1 text-xs transition ${
              connectFromId
                ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                : 'border-zinc-800 bg-zinc-900 text-zinc-200 hover:bg-zinc-800'
            }`}
          >
            {connectFromId ? 'Click Target...' : 'Connect'}
          </button>

          <button
            type="button"
            onClick={() => setShowGrid((g) => !g)}
            title="Toggle Grid"
            className={`rounded border p-1.5 text-xs ${
              showGrid ? 'border-indigo-500/40 bg-indigo-500/15 text-indigo-300' : 'border-zinc-800 bg-zinc-900 text-zinc-400'
            }`}
          >
            <Grid className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.35, Number((z - 0.1).toFixed(2))))}
            title="Zoom Out"
            className="rounded border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-300 hover:bg-zinc-800"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <span className="w-9 text-center font-mono text-[11px] text-zinc-400">{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.1).toFixed(2))))}
            title="Zoom In"
            className="rounded border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-300 hover:bg-zinc-800"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={fitToScreen}
            title="Fit Diagram to Screen"
            className="rounded border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-300 hover:bg-zinc-800"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>

          <div className="mx-0.5 h-4 w-px bg-zinc-800" />

          <button
            type="button"
            onClick={() => setShowMermaidModal(true)}
            title="Paste Mermaid Flowchart to Canvas"
            className="flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-amber-300 hover:bg-zinc-800"
          >
            <Sparkles className="h-3 w-3" />
            From Mermaid
          </button>
          <button
            type="button"
            onClick={exportMermaid}
            className="flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-indigo-300 hover:bg-zinc-800"
          >
            <FileCode2 className="h-3.5 w-3.5" />
            Mermaid
          </button>
          <button
            type="button"
            onClick={exportDrawio}
            title="Export .drawio XML"
            className="flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-sky-300 hover:bg-zinc-800"
          >
            <Download className="h-3.5 w-3.5" />
            .drawio
          </button>
          <button
            type="button"
            onClick={exportSvg}
            className="flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-200 hover:bg-zinc-800"
          >
            SVG
          </button>
          <button
            type="button"
            onClick={exportPng}
            title="Export PNG"
            className="flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-200 hover:bg-zinc-800"
          >
            <ImageIcon className="h-3.5 w-3.5" />
            PNG
          </button>
          <button
            type="button"
            onClick={exportJson}
            title="Export .arch.json"
            className="rounded border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-300 hover:bg-zinc-800"
          >
            <FileJson className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="Import .drawio / .arch.json"
            className="rounded border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-300 hover:bg-zinc-800"
          >
            <Upload className="h-3.5 w-3.5" />
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.arch.json,.drawio,.xml"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) importFile(file);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={handleSave}
            className="flex items-center gap-1 rounded bg-indigo-600 px-3 py-1 text-xs font-medium text-white hover:bg-indigo-500"
          >
            <Save className="h-3.5 w-3.5" />
            Save
          </button>
        </div>
      </div>

      {/* Main Studio Body */}
      <div className="flex flex-1 overflow-hidden">
        {/* Left Searchable Categorized Palette + Saved Designs */}
        <div className="flex w-60 shrink-0 flex-col border-r border-zinc-800 bg-zinc-950">
          <div className="border-b border-zinc-800 p-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-zinc-500" />
              <input
                id="arch-palette-search"
                name="paletteSearch"
                type="text"
                placeholder="Search shapes & icons..."
                value={paletteSearch}
                onChange={(e) => setPaletteSearch(e.target.value)}
                className="w-full rounded border border-zinc-800 bg-zinc-900 py-1 pl-7 pr-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div className="mt-1.5 text-[10px] text-zinc-500">Drag onto canvas or click to add</div>
          </div>

          <div className="flex-1 space-y-2 overflow-y-auto p-2">
            {CATEGORIES.map((cat) => {
              const items = filteredCatalog.filter((c) => c.category === cat);
              if (items.length === 0) return null;
              const isCollapsed = Boolean(collapsedCats[cat]) && !paletteSearch;
              return (
                <div key={cat}>
                  <button
                    type="button"
                    onClick={() => setCollapsedCats((prev) => ({ ...prev, [cat]: !prev[cat] }))}
                    className="mb-1 flex w-full items-center justify-between px-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400 hover:text-zinc-200"
                  >
                    <span>{cat}</span>
                    <span>{isCollapsed ? '+' : '−'}</span>
                  </button>
                  {!isCollapsed && (
                    <div className="grid grid-cols-2 gap-1">
                      {items.map((item) => (
                        <button
                          key={item.kind}
                          type="button"
                          draggable
                          onDragStart={(e) => {
                            e.dataTransfer.setData('application/devforge-arch-kind', item.kind);
                            e.dataTransfer.effectAllowed = 'copy';
                          }}
                          onClick={() => addNodeAt(item.kind)}
                          title={`${item.label} (${item.defaultSub})`}
                          className="group flex items-center gap-1.5 rounded-md border border-zinc-800/80 bg-zinc-900/50 px-2 py-1.5 text-left text-[11px] text-zinc-200 transition hover:border-indigo-500/60 hover:bg-zinc-900"
                        >
                          <PaletteIcon icon={item.icon} color={item.color} size={14} />
                          <span className="truncate font-medium">{item.label}</span>
                          <Plus className="ml-auto hidden h-3 w-3 shrink-0 text-zinc-500 group-hover:block" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="border-t border-zinc-800 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
            Saved Designs ({savedDesigns.length})
          </div>
          <div className="max-h-32 space-y-1 overflow-y-auto p-2">
            {savedDesigns.length === 0 ? (
              <div className="px-1 text-[11px] text-zinc-500">No saved designs yet</div>
            ) : (
              savedDesigns.map((d) => (
                <div
                  key={d.id}
                  onClick={() => {
                    pushHistory();
                    setDesignId(d.id);
                    setDesignName(d.name);
                    if (d.pages && d.pages.length > 0) {
                      const normPages = d.pages.map((p) => ({
                        ...p,
                        nodes: p.nodes.map((n) => normalizeNode(n as Partial<ArchNode> & { id: string; kind: string })),
                      }));
                      setPages(normPages);
                      setActivePageId(normPages[0].id);
                      setNodes(structuredClone(normPages[0].nodes));
                      setEdges(structuredClone(normPages[0].edges));
                    } else {
                      const normNodes = d.nodes.map((n) => normalizeNode(n as Partial<ArchNode> & { id: string; kind: string }));
                      setPages([{ id: 'page_1', name: 'System Context', nodes: normNodes, edges: structuredClone(d.edges) }]);
                      setActivePageId('page_1');
                      setNodes(normNodes);
                      setEdges(structuredClone(d.edges));
                    }
                  }}
                  className="flex cursor-pointer items-center justify-between rounded px-2 py-1 text-xs text-zinc-300 hover:bg-zinc-900"
                >
                  <span className="truncate">{d.name}</span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void deleteSavedDesign(d.id);
                    }}
                    className="text-zinc-500 hover:text-rose-400"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Center Interactive Draw.io-style SVG Canvas + Bottom Page/Layer Bar */}
        <div className="flex flex-1 flex-col overflow-hidden">
          <div
            ref={containerRef}
            className="relative flex-1 overflow-hidden bg-zinc-950"
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseUp}
            onWheel={handleWheel}
            onDragOver={(e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = 'copy';
            }}
            onDrop={(e) => {
              e.preventDefault();
              const kind = e.dataTransfer.getData('application/devforge-arch-kind');
              if (kind) {
                const pt = toCanvasCoords(e.clientX, e.clientY);
                addNodeAt(kind, pt.x, pt.y);
              }
            }}
          >
            <svg
              ref={svgRef}
              onMouseDown={handleCanvasMouseDown}
              className={`h-full w-full select-none ${toolMode === 'pan' ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'}`}
            >
              <defs>
                <pattern id="arch-grid-minor" width="20" height="20" patternUnits="userSpaceOnUse">
                  <circle cx="1" cy="1" r="1" fill={isLight ? '#cbd5e1' : '#27272a'} />
                </pattern>
                <pattern id="arch-grid-major" width="100" height="100" patternUnits="userSpaceOnUse">
                  <rect width="100" height="100" fill="url(#arch-grid-minor)" />
                  <path d="M 100 0 L 0 0 0 100" fill="none" stroke={isLight ? '#e2e8f0' : '#18181b'} strokeWidth="1" />
                </pattern>
                <marker id="arch-arrow-end" markerWidth="10" markerHeight="10" refX="8" refY="3.5" orient="auto">
                  <path d="M0,0.5 L0,6.5 L9,3.5 z" fill="#818cf8" />
                </marker>
                <marker id="arch-arrow-sel" markerWidth="10" markerHeight="10" refX="8" refY="3.5" orient="auto">
                  <path d="M0,0.5 L0,6.5 L9,3.5 z" fill="#f59e0b" />
                </marker>
                <marker id="arch-arrow-start" markerWidth="10" markerHeight="10" refX="1" refY="3.5" orient="auto">
                  <path d="M9,0.5 L9,6.5 L0,3.5 z" fill="#818cf8" />
                </marker>
              </defs>
              {showGrid ? (
                <rect width="100%" height="100%" fill="url(#arch-grid-major)" />
              ) : (
                <rect width="100%" height="100%" fill={isLight ? '#f8fafc' : '#09090b'} />
              )}

              <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
                {/* Edges */}
                {visibleEdges.map((edge) => {
                  const src = visibleNodes.find((n) => n.id === edge.from);
                  const dst = visibleNodes.find((n) => n.id === edge.to);
                  if (!src || !dst) return null;
                  const { fromSide, toSide } = getBestPorts(src, dst, edge.fromPort, edge.toPort);
                  const p1 = getPortPoint(src, fromSide);
                  const p2 = getPortPoint(dst, toSide);
                  const routing = edge.routing ?? defaultRouting;
                  const { d, labelX, labelY } = computeEdgePath(p1, p2, fromSide, toSide, routing);
                  const isSel = selectedEdgeId === edge.id;
                  const strokeColor = isSel ? '#f59e0b' : edge.color || '#818cf8';
                  const dash = dashArrayFor(edge.lineStyle, edge.dashed);
                  const arrowMode = edge.arrow ?? 'end';

                  return (
                    <g
                      key={edge.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedEdgeId(edge.id);
                        setSelectedNodeIds([]);
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        setEditingLabel({ kind: 'edge', id: edge.id, text: edge.label });
                      }}
                      className="cursor-pointer"
                    >
                      <path d={d} fill="none" stroke="transparent" strokeWidth={14} />
                      <path
                        d={d}
                        fill="none"
                        stroke={strokeColor}
                        strokeWidth={isSel ? 2.5 : 1.75}
                        strokeDasharray={dash}
                        markerEnd={
                          arrowMode === 'end' || arrowMode === 'both'
                            ? isSel
                              ? 'url(#arch-arrow-sel)'
                              : 'url(#arch-arrow-end)'
                            : undefined
                        }
                        markerStart={arrowMode === 'both' ? 'url(#arch-arrow-start)' : undefined}
                      />
                      {animateFlows && (
                        <circle r={3.5} fill={edge.lineStyle === 'dashed' || edge.dashed ? '#fb923c' : '#34d399'}>
                          <animateMotion dur={edge.lineStyle === 'dashed' || edge.dashed ? '2.4s' : '1.6s'} repeatCount="indefinite" path={d} />
                        </circle>
                      )}
                      {edge.label && (
                        <g transform={`translate(${labelX}, ${labelY})`}>
                          <rect
                            x={-Math.max(38, edge.label.length * 3.4 + 12)}
                            y={-10}
                            width={Math.max(76, edge.label.length * 6.8 + 24)}
                            height={20}
                            rx={4}
                            fill={isLight ? '#ffffff' : '#09090b'}
                            stroke={isSel ? '#f59e0b' : isLight ? '#cbd5e1' : '#3f3f46'}
                          />
                          <text textAnchor="middle" dominantBaseline="central" fill={isLight ? '#1e293b' : '#e4e4e7'} fontSize="10" fontFamily="monospace">
                            {edge.label.slice(0, 22)}
                          </text>
                        </g>
                      )}
                    </g>
                  );
                })}

                {/* Live Connection Wire Preview */}
                {wirePreview && (
                  <line
                    x1={wirePreview.x1}
                    y1={wirePreview.y1}
                    x2={wirePreview.x2}
                    y2={wirePreview.y2}
                    stroke="#f59e0b"
                    strokeWidth={2}
                    strokeDasharray="5 4"
                    markerEnd="url(#arch-arrow-sel)"
                  />
                )}

                {/* Nodes */}
                {visibleNodes.map((node) => {
                  const isSel = selectedNodeIds.includes(node.id);
                  const isHover = hoveredNodeId === node.id;
                  const isConnectSource = connectFromId === node.id;
                  const isGroup = node.shape === 'group';
                  const stroke = isConnectSource ? '#f59e0b' : isSel ? (isLight ? '#4f46e5' : '#ffffff') : node.color;
                  const strokeWidth = isSel || isConnectSource ? 2.4 : 1.5;
                  const titleFill = isLight ? '#0f172a' : '#f4f4f5';
                  const subFill = isLight ? '#475569' : '#a1a1aa';
                  const showPorts = isSel || isHover || Boolean(wirePreview);
                  const iconSize = node.shape === 'circle' ? 20 : 18;
                  const hasIcon = node.icon !== 'none';
                  const badge = node.status && node.status !== 'none' ? STATUS_BADGE[node.status] : null;

                  return (
                    <g
                      key={node.id}
                      transform={`translate(${node.x}, ${node.y})`}
                      onMouseDown={(e) => handleNodeMouseDown(e, node)}
                      onMouseEnter={() => setHoveredNodeId(node.id)}
                      onMouseLeave={() => setHoveredNodeId((h) => (h === node.id ? null : h))}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        setEditingLabel({ kind: 'node', id: node.id, text: node.label });
                      }}
                      className="cursor-move"
                    >
                      <SvgNodeShape node={node} stroke={stroke} strokeWidth={strokeWidth} isLight={isLight} />

                      {/* Embedded SVG Icon */}
                      {hasIcon && !isGroup && node.shape !== 'diamond' && node.shape !== 'circle' && (
                        <g transform={`translate(11, ${node.shape === 'cylinder' ? 24 : Math.max(14, node.h / 2 - 14)})`}>
                          <rect x={-3} y={-3} width={24} height={24} rx={6} fill={node.color} fillOpacity={0.14} />
                          <SvgIconPaths icon={node.icon} color={node.color} size={iconSize} />
                        </g>
                      )}

                      {/* Status Badge */}
                      {badge && (
                        <g transform={`translate(${node.w - 36}, -8)`}>
                          <rect width={32} height={15} rx={4} fill={badge.bg} stroke={badge.fg} strokeWidth={0.8} />
                          <text x={16} y={10.5} textAnchor="middle" fill={badge.fg} fontSize="8.5" fontWeight="700" fontFamily="monospace">
                            {badge.text}
                          </text>
                        </g>
                      )}

                      {/* Circle / Diamond / Standard Text */}
                      {node.shape === 'circle' ? (
                        <>
                          {hasIcon && (
                            <g transform={`translate(${node.w / 2 - 10}, ${node.h / 2 - 18})`}>
                              <SvgIconPaths icon={node.icon} color={node.color} size={20} />
                            </g>
                          )}
                          <text
                            x={node.w / 2}
                            y={hasIcon ? node.h / 2 + 16 : node.h / 2 + 4}
                            textAnchor="middle"
                            fill={titleFill}
                            fontSize="11"
                            fontWeight="600"
                            fontFamily="Inter, system-ui, sans-serif"
                          >
                            {node.label.slice(0, 14)}
                          </text>
                        </>
                      ) : node.shape === 'diamond' ? (
                        <>
                          <text
                            x={node.w / 2}
                            y={node.h / 2 - 2}
                            textAnchor="middle"
                            fill={titleFill}
                            fontSize="11"
                            fontWeight="600"
                            fontFamily="Inter, system-ui, sans-serif"
                          >
                            {node.label.slice(0, 16)}
                          </text>
                          <text
                            x={node.w / 2}
                            y={node.h / 2 + 13}
                            textAnchor="middle"
                            fill={subFill}
                            fontSize="9"
                            fontFamily="monospace"
                          >
                            {node.subtitle.slice(0, 18)}
                          </text>
                        </>
                      ) : (
                        <>
                          <text
                            x={isGroup ? 14 : hasIcon ? 40 : 12}
                            y={isGroup ? 22 : node.shape === 'cylinder' ? 32 : 28}
                            fill={titleFill}
                            fontSize="12"
                            fontWeight="600"
                            fontFamily="Inter, system-ui, sans-serif"
                          >
                            {node.label.slice(0, 22)}
                          </text>
                          <text
                            x={isGroup ? 14 : hasIcon ? 40 : 12}
                            y={isGroup ? 38 : node.shape === 'cylinder' ? 49 : 47}
                            fill={subFill}
                            fontSize="10"
                            fontFamily="monospace"
                          >
                            {node.subtitle.slice(0, 24)}
                          </text>
                        </>
                      )}

                      {/* 4 Connection Ports */}
                      {showPorts &&
                        PORT_SIDES.map((side) => {
                          const px = side === 'left' ? 0 : side === 'right' ? node.w : node.w / 2;
                          const py = side === 'top' ? 0 : side === 'bottom' ? node.h : node.h / 2;
                          return (
                            <circle
                              key={side}
                              cx={px}
                              cy={py}
                              r={4.5}
                              fill="#09090b"
                              stroke="#818cf8"
                              strokeWidth={1.8}
                              className="cursor-crosshair hover:fill-amber-400 hover:stroke-amber-300"
                              onMouseDown={(e) => handlePortMouseDown(e, node, side)}
                            />
                          );
                        })}

                      {/* 8-Point Resize Handles when single-selected */}
                      {isSel &&
                        selectedNodeIds.length === 1 &&
                        (
                          [
                            { h: 'nw', x: -4, y: -4, cur: 'nwse-resize' },
                            { h: 'n', x: node.w / 2 - 4, y: -4, cur: 'ns-resize' },
                            { h: 'ne', x: node.w - 4, y: -4, cur: 'nesw-resize' },
                            { h: 'e', x: node.w - 4, y: node.h / 2 - 4, cur: 'ew-resize' },
                            { h: 'se', x: node.w - 4, y: node.h - 4, cur: 'nwse-resize' },
                            { h: 's', x: node.w / 2 - 4, y: node.h - 4, cur: 'ns-resize' },
                            { h: 'sw', x: -4, y: node.h - 4, cur: 'nesw-resize' },
                            { h: 'w', x: -4, y: node.h / 2 - 4, cur: 'ew-resize' },
                          ] as Array<{ h: ResizeHandle; x: number; y: number; cur: string }>
                        ).map((rh) => (
                          <rect
                            key={rh.h}
                            x={rh.x}
                            y={rh.y}
                            width={8}
                            height={8}
                            rx={1.5}
                            fill="#ffffff"
                            stroke="#4f46e5"
                            strokeWidth={1.5}
                            style={{ cursor: rh.cur }}
                            onMouseDown={(e) => handleResizeMouseDown(e, node, rh.h)}
                          />
                        ))}
                    </g>
                  );
                })}

                {/* Marquee Rubber-Band Box */}
                {marquee && (
                  <rect
                    x={Math.min(marquee.x1, marquee.x2)}
                    y={Math.min(marquee.y1, marquee.y2)}
                    width={Math.abs(marquee.x2 - marquee.x1)}
                    height={Math.abs(marquee.y2 - marquee.y1)}
                    fill="rgba(99, 102, 241, 0.12)"
                    stroke="#818cf8"
                    strokeWidth={1.2}
                    strokeDasharray="4 3"
                  />
                )}
              </g>
            </svg>

            {/* Inline Double-Click Label Editor Overlay */}
            {editingLabel && (
              <div className="absolute left-1/2 top-3 z-20 -translate-x-1/2 rounded-md border border-indigo-500 bg-zinc-900 px-3 py-2 shadow-xl">
                <div className="mb-1 text-[10px] font-semibold uppercase text-indigo-300">
                  Rename {editingLabel.kind} (Enter to apply)
                </div>
                <input
                  autoFocus
                  type="text"
                  value={editingLabel.text}
                  onChange={(e) => setEditingLabel({ ...editingLabel, text: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitInlineEdit();
                    if (e.key === 'Escape') setEditingLabel(null);
                  }}
                  onBlur={commitInlineEdit}
                  className="w-64 rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-zinc-100 focus:border-indigo-500 focus:outline-none"
                />
              </div>
            )}

            {/* Minimap */}
            {showMinimap && visibleNodes.length > 0 && (
              <div className="pointer-events-none absolute bottom-3 right-3 overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950/90 p-1.5 shadow-lg">
                <svg
                  width={145}
                  height={90}
                  viewBox={`${minimapBounds.minX} ${minimapBounds.minY} ${minimapBounds.w} ${minimapBounds.h}`}
                >
                  {visibleEdges.map((ed) => {
                    const s = visibleNodes.find((n) => n.id === ed.from);
                    const t = visibleNodes.find((n) => n.id === ed.to);
                    if (!s || !t) return null;
                    return (
                      <line
                        key={ed.id}
                        x1={s.x + s.w / 2}
                        y1={s.y + s.h / 2}
                        x2={t.x + t.w / 2}
                        y2={t.y + t.h / 2}
                        stroke="#52525b"
                        strokeWidth={6}
                      />
                    );
                  })}
                  {visibleNodes.map((n) => (
                    <rect
                      key={n.id}
                      x={n.x}
                      y={n.y}
                      width={n.w}
                      height={n.h}
                      rx={8}
                      fill={n.shape === 'group' ? 'transparent' : n.color}
                      fillOpacity={0.65}
                      stroke={selectedNodeIds.includes(n.id) ? '#ffffff' : n.color}
                      strokeWidth={8}
                    />
                  ))}
                </svg>
              </div>
            )}
          </div>

          {/* Bottom Draw.io Multi-Page Tabs + Layer Visibility Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800 bg-zinc-900/60 px-3 py-1.5 text-xs">
            <div className="flex items-center gap-1 overflow-x-auto">
              {pages.map((p) => {
                const active = p.id === activePageId;
                return (
                  <div
                    key={p.id}
                    onClick={() => switchPage(p.id)}
                    onDoubleClick={() => setEditingLabel({ kind: 'page', id: p.id, text: p.name })}
                    className={`flex cursor-pointer items-center gap-1.5 rounded border px-2.5 py-0.5 text-[11px] transition ${
                      active
                        ? 'border-indigo-500/60 bg-indigo-500/20 font-semibold text-indigo-200'
                        : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <span>{p.name}</span>
                    {pages.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          deletePage(p.id);
                        }}
                        className="text-zinc-500 hover:text-rose-400"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                );
              })}
              <button
                type="button"
                onClick={addPage}
                title="Add Diagram Page"
                className="flex items-center gap-0.5 rounded border border-zinc-800 bg-zinc-950 px-2 py-0.5 text-[11px] text-zinc-400 hover:text-zinc-200"
              >
                <Plus className="h-3 w-3" />
                Page
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <Layers className="h-3.5 w-3.5 text-zinc-500" />
              <span className="text-[10px] uppercase tracking-wider text-zinc-500">Layers:</span>
              {LAYERS.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => setVisibleLayers((prev) => ({ ...prev, [l.id]: !prev[l.id] }))}
                  className={`rounded border px-2 py-0.5 text-[10px] transition ${
                    visibleLayers[l.id]
                      ? 'border-indigo-500/40 bg-indigo-500/15 text-indigo-200'
                      : 'border-zinc-800 bg-zinc-950 text-zinc-500 line-through'
                  }`}
                >
                  {l.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right Format & Properties Inspector (Draw.io Style) */}
        <div className="w-64 shrink-0 overflow-y-auto border-l border-zinc-800 bg-zinc-950 p-3 text-xs">
          <div className="mb-2.5 flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              {selectedNodeIds.length > 1
                ? `Multi-Select (${selectedNodeIds.length})`
                : singleSelectedNode
                  ? 'Format Node'
                  : selectedEdge
                    ? 'Format Connector'
                    : 'Diagram Format'}
            </span>
            <span className="font-mono text-[10px] text-zinc-500">
              {visibleNodes.length}N · {visibleEdges.length}E
            </span>
          </div>

          {selectedNodeIds.length > 1 ? (
            <div className="space-y-3">
              <div className="text-[11px] text-zinc-400">Align Selected Nodes</div>
              <div className="grid grid-cols-3 gap-1.5">
                <button type="button" onClick={() => alignSelected('left')} title="Align Left" className="flex items-center justify-center rounded border border-zinc-800 bg-zinc-900 py-1.5 hover:bg-zinc-800">
                  <AlignStartVertical className="h-3.5 w-3.5" />
                </button>
                <button type="button" onClick={() => alignSelected('centerX')} title="Align Center X" className="flex items-center justify-center rounded border border-zinc-800 bg-zinc-900 py-1.5 hover:bg-zinc-800">
                  <AlignCenterVertical className="h-3.5 w-3.5" />
                </button>
                <button type="button" onClick={() => alignSelected('right')} title="Align Right" className="flex items-center justify-center rounded border border-zinc-800 bg-zinc-900 py-1.5 hover:bg-zinc-800">
                  <AlignEndVertical className="h-3.5 w-3.5" />
                </button>
                <button type="button" onClick={() => alignSelected('top')} title="Align Top" className="flex items-center justify-center rounded border border-zinc-800 bg-zinc-900 py-1.5 hover:bg-zinc-800">
                  <AlignStartHorizontal className="h-3.5 w-3.5" />
                </button>
                <button type="button" onClick={() => alignSelected('centerY')} title="Align Middle Y" className="flex items-center justify-center rounded border border-zinc-800 bg-zinc-900 py-1.5 hover:bg-zinc-800">
                  <AlignCenterHorizontal className="h-3.5 w-3.5" />
                </button>
                <button type="button" onClick={() => alignSelected('bottom')} title="Align Bottom" className="flex items-center justify-center rounded border border-zinc-800 bg-zinc-900 py-1.5 hover:bg-zinc-800">
                  <AlignEndHorizontal className="h-3.5 w-3.5" />
                </button>
              </div>
              {selectedNodeIds.length >= 3 && (
                <div className="grid grid-cols-2 gap-1.5">
                  <button type="button" onClick={() => alignSelected('distH')} className="rounded border border-zinc-800 bg-zinc-900 py-1 text-[11px] hover:bg-zinc-800">
                    Distribute H
                  </button>
                  <button type="button" onClick={() => alignSelected('distV')} className="rounded border border-zinc-800 bg-zinc-900 py-1 text-[11px] hover:bg-zinc-800">
                    Distribute V
                  </button>
                </div>
              )}
              <div className="grid grid-cols-2 gap-1.5 pt-2">
                <button type="button" onClick={duplicateSelected} className="flex items-center justify-center gap-1 rounded border border-zinc-800 bg-zinc-900 py-1.5 text-xs hover:bg-zinc-800">
                  <Copy className="h-3.5 w-3.5" />
                  Duplicate
                </button>
                <button type="button" onClick={deleteSelected} className="flex items-center justify-center gap-1 rounded border border-rose-500/40 bg-rose-500/15 py-1.5 text-xs text-rose-300 hover:bg-rose-500/25">
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete ({selectedNodeIds.length})
                </button>
              </div>
            </div>
          ) : singleSelectedNode ? (
            <div className="space-y-2.5">
              <div>
                <label htmlFor="arch-node-label" className="mb-1 block text-[11px] text-zinc-400">
                  Label
                </label>
                <input
                  id="arch-node-label"
                  type="text"
                  value={singleSelectedNode.label}
                  onChange={(e) =>
                    setNodes((prev) => prev.map((n) => (n.id === singleSelectedNode.id ? { ...n, label: e.target.value } : n)))
                  }
                  className="w-full rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-100"
                />
              </div>

              <div>
                <label htmlFor="arch-node-sub" className="mb-1 block text-[11px] text-zinc-400">
                  Tech Stack / Subtitle
                </label>
                <input
                  id="arch-node-sub"
                  type="text"
                  value={singleSelectedNode.subtitle}
                  onChange={(e) =>
                    setNodes((prev) => prev.map((n) => (n.id === singleSelectedNode.id ? { ...n, subtitle: e.target.value } : n)))
                  }
                  className="w-full rounded border border-zinc-800 bg-zinc-900 px-2 py-1 font-mono text-xs text-zinc-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="arch-node-shape" className="mb-1 block text-[11px] text-zinc-400">
                    Shape
                  </label>
                  <select
                    id="arch-node-shape"
                    value={singleSelectedNode.shape}
                    onChange={(e) => {
                      pushHistory();
                      setNodes((prev) =>
                        prev.map((n) => (n.id === singleSelectedNode.id ? { ...n, shape: e.target.value as ArchShape } : n))
                      );
                    }}
                    className="w-full rounded border border-zinc-800 bg-zinc-900 px-1.5 py-1 text-xs text-zinc-100"
                  >
                    <option value="card">Card</option>
                    <option value="rounded">Rounded</option>
                    <option value="pill">Pill / Bus</option>
                    <option value="cylinder">Cylinder (DB)</option>
                    <option value="hexagon">Hexagon</option>
                    <option value="diamond">Diamond</option>
                    <option value="cloud">Cloud</option>
                    <option value="circle">Circle</option>
                    <option value="note">Sticky Note</option>
                    <option value="group">VPC / Group</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="arch-node-icon" className="mb-1 block text-[11px] text-zinc-400">
                    Icon
                  </label>
                  <select
                    id="arch-node-icon"
                    value={singleSelectedNode.icon}
                    onChange={(e) => {
                      pushHistory();
                      setNodes((prev) =>
                        prev.map((n) => (n.id === singleSelectedNode.id ? { ...n, icon: e.target.value as ArchIconId } : n))
                      );
                    }}
                    className="w-full rounded border border-zinc-800 bg-zinc-900 px-1.5 py-1 text-xs text-zinc-100"
                  >
                    {ICON_OPTIONS.map((ic) => (
                      <option key={ic.id} value={ic.id}>
                        {ic.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="arch-node-status" className="mb-1 block text-[11px] text-zinc-400">
                    Review Status
                  </label>
                  <select
                    id="arch-node-status"
                    value={singleSelectedNode.status ?? 'none'}
                    onChange={(e) =>
                      setNodes((prev) =>
                        prev.map((n) =>
                          n.id === singleSelectedNode.id ? { ...n, status: e.target.value as ArchNodeStatus } : n
                        )
                      )
                    }
                    className="w-full rounded border border-zinc-800 bg-zinc-900 px-1.5 py-1 text-xs text-zinc-100"
                  >
                    <option value="none">None</option>
                    <option value="healthy">Healthy (OK)</option>
                    <option value="spof">SPOF (Risk)</option>
                    <option value="bottleneck">Bottleneck</option>
                    <option value="planned">Planned</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="arch-node-layer" className="mb-1 block text-[11px] text-zinc-400">
                    Layer
                  </label>
                  <select
                    id="arch-node-layer"
                    value={singleSelectedNode.layer ?? 'core'}
                    onChange={(e) =>
                      setNodes((prev) =>
                        prev.map((n) => (n.id === singleSelectedNode.id ? { ...n, layer: e.target.value as ArchLayer } : n))
                      )
                    }
                    className="w-full rounded border border-zinc-800 bg-zinc-900 px-1.5 py-1 text-xs text-zinc-100"
                  >
                    {LAYERS.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between text-[11px] text-zinc-400">
                  <span>Accent Color</span>
                  <input
                    aria-label="Custom Color"
                    type="color"
                    value={singleSelectedNode.color}
                    onChange={(e) =>
                      setNodes((prev) => prev.map((n) => (n.id === singleSelectedNode.id ? { ...n, color: e.target.value } : n)))
                    }
                    className="h-5 w-7 cursor-pointer rounded border border-zinc-800 bg-zinc-900"
                  />
                </div>
                <div className="flex flex-wrap gap-1">
                  {COLOR_SWATCHES.map((sw) => (
                    <button
                      key={sw}
                      type="button"
                      onClick={() =>
                        setNodes((prev) => prev.map((n) => (n.id === singleSelectedNode.id ? { ...n, color: sw } : n)))
                      }
                      className={`h-4 w-4 rounded-sm border ${
                        singleSelectedNode.color.toLowerCase() === sw ? 'border-white scale-110' : 'border-zinc-700'
                      }`}
                      style={{ backgroundColor: sw }}
                    />
                  ))}
                </div>
              </div>

              {project.collections.length > 0 && (
                <div>
                  <label htmlFor="arch-node-col" className="mb-1 block text-[11px] text-zinc-400">
                    Link API Collection
                  </label>
                  <select
                    id="arch-node-col"
                    value={singleSelectedNode.linkedCollectionId ?? ''}
                    onChange={(e) =>
                      setNodes((prev) =>
                        prev.map((n) =>
                          n.id === singleSelectedNode.id
                            ? { ...n, linkedCollectionId: e.target.value || undefined }
                            : n
                        )
                      )
                    }
                    className="w-full rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-100"
                  >
                    <option value="">None</option>
                    {project.collections.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.requests.length} reqs)
                      </option>
                    ))}
                  </select>
                  {linkedCollection && (
                    <div className="mt-1.5 max-h-24 space-y-0.5 overflow-y-auto rounded border border-zinc-800 bg-zinc-900/60 p-1.5 text-[10px]">
                      {linkedCollection.requests.slice(0, 6).map((r) => (
                        <div key={r.id} className="flex items-center gap-1 truncate font-mono text-zinc-300">
                          <span className="text-indigo-400">{r.method}</span>
                          <span className="truncate">{r.name || r.url}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="arch-node-w" className="mb-1 block text-[11px] text-zinc-400">
                    Width
                  </label>
                  <input
                    id="arch-node-w"
                    type="number"
                    min={70}
                    max={900}
                    value={singleSelectedNode.w}
                    onChange={(e) =>
                      setNodes((prev) =>
                        prev.map((n) => (n.id === singleSelectedNode.id ? { ...n, w: Number(e.target.value) || 160 } : n))
                      )
                    }
                    className="w-full rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-100"
                  />
                </div>
                <div>
                  <label htmlFor="arch-node-h" className="mb-1 block text-[11px] text-zinc-400">
                    Height
                  </label>
                  <input
                    id="arch-node-h"
                    type="number"
                    min={44}
                    max={700}
                    value={singleSelectedNode.h}
                    onChange={(e) =>
                      setNodes((prev) =>
                        prev.map((n) => (n.id === singleSelectedNode.id ? { ...n, h: Number(e.target.value) || 68 } : n))
                      )
                    }
                    className="w-full rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-100"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="arch-node-notes" className="mb-1 block text-[11px] text-zinc-400">
                  Architecture Notes
                </label>
                <textarea
                  id="arch-node-notes"
                  rows={2}
                  value={singleSelectedNode.notes ?? ''}
                  placeholder="SLAs, ports, scaling notes..."
                  onChange={(e) =>
                    setNodes((prev) => prev.map((n) => (n.id === singleSelectedNode.id ? { ...n, notes: e.target.value } : n)))
                  }
                  className="w-full rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-100 placeholder:text-zinc-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => bringToFront(singleSelectedNode.id)}
                  className="flex items-center justify-center gap-1 rounded border border-zinc-800 bg-zinc-900 py-1 text-[11px] text-zinc-200 hover:bg-zinc-800"
                >
                  <ArrowUpFromLine className="h-3 w-3" />
                  Front
                </button>
                <button
                  type="button"
                  onClick={() => sendToBack(singleSelectedNode.id)}
                  className="flex items-center justify-center gap-1 rounded border border-zinc-800 bg-zinc-900 py-1 text-[11px] text-zinc-200 hover:bg-zinc-800"
                >
                  <ArrowDownToLine className="h-3 w-3" />
                  Back
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={duplicateSelected}
                  className="flex items-center justify-center gap-1 rounded border border-zinc-800 bg-zinc-900 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Duplicate
                </button>
                <button
                  type="button"
                  onClick={deleteSelected}
                  className="flex items-center justify-center gap-1 rounded border border-rose-500/40 bg-rose-500/15 py-1.5 text-xs text-rose-300 hover:bg-rose-500/25"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              </div>
            </div>
          ) : selectedEdge ? (
            <div className="space-y-3">
              <div>
                <label htmlFor="arch-edge-label" className="mb-1 block text-[11px] text-zinc-400">
                  Protocol / Label
                </label>
                <input
                  id="arch-edge-label"
                  type="text"
                  value={selectedEdge.label}
                  onChange={(e) =>
                    setEdges((prev) => prev.map((ed) => (ed.id === selectedEdge.id ? { ...ed, label: e.target.value } : ed)))
                  }
                  className="w-full rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="arch-edge-routing" className="mb-1 block text-[11px] text-zinc-400">
                    Routing
                  </label>
                  <select
                    id="arch-edge-routing"
                    value={selectedEdge.routing ?? defaultRouting}
                    onChange={(e) =>
                      setEdges((prev) =>
                        prev.map((ed) => (ed.id === selectedEdge.id ? { ...ed, routing: e.target.value as EdgeRouting } : ed))
                      )
                    }
                    className="w-full rounded border border-zinc-800 bg-zinc-900 px-1.5 py-1 text-xs text-zinc-100"
                  >
                    <option value="orthogonal">Orthogonal</option>
                    <option value="curved">Curved</option>
                    <option value="straight">Straight</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="arch-edge-layer" className="mb-1 block text-[11px] text-zinc-400">
                    Layer
                  </label>
                  <select
                    id="arch-edge-layer"
                    value={selectedEdge.layer ?? 'core'}
                    onChange={(e) =>
                      setEdges((prev) =>
                        prev.map((ed) => (ed.id === selectedEdge.id ? { ...ed, layer: e.target.value as ArchLayer } : ed))
                      )
                    }
                    className="w-full rounded border border-zinc-800 bg-zinc-900 px-1.5 py-1 text-xs text-zinc-100"
                  >
                    {LAYERS.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="arch-edge-style" className="mb-1 block text-[11px] text-zinc-400">
                    Line Style
                  </label>
                  <select
                    id="arch-edge-style"
                    value={selectedEdge.lineStyle ?? (selectedEdge.dashed ? 'dashed' : 'solid')}
                    onChange={(e) =>
                      setEdges((prev) =>
                        prev.map((ed) =>
                          ed.id === selectedEdge.id ? { ...ed, lineStyle: e.target.value as LineStyle, dashed: false } : ed
                        )
                      )
                    }
                    className="w-full rounded border border-zinc-800 bg-zinc-900 px-1.5 py-1 text-xs text-zinc-100"
                  >
                    <option value="solid">Solid</option>
                    <option value="dashed">Dashed</option>
                    <option value="dotted">Dotted</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="arch-edge-arrow" className="mb-1 block text-[11px] text-zinc-400">
                    Arrowhead
                  </label>
                  <select
                    id="arch-edge-arrow"
                    value={selectedEdge.arrow ?? 'end'}
                    onChange={(e) =>
                      setEdges((prev) =>
                        prev.map((ed) => (ed.id === selectedEdge.id ? { ...ed, arrow: e.target.value as ArrowStyle } : ed))
                      )
                    }
                    className="w-full rounded border border-zinc-800 bg-zinc-900 px-1.5 py-1 text-xs text-zinc-100"
                  >
                    <option value="end">Single Arrow</option>
                    <option value="both">Bidirectional</option>
                    <option value="none">None</option>
                  </select>
                </div>
              </div>

              <div>
                <div className="mb-1 text-[11px] text-zinc-400">Line Color</div>
                <div className="flex flex-wrap gap-1">
                  {COLOR_SWATCHES.map((sw) => (
                    <button
                      key={sw}
                      type="button"
                      onClick={() =>
                        setEdges((prev) => prev.map((ed) => (ed.id === selectedEdge.id ? { ...ed, color: sw } : ed)))
                      }
                      className={`h-4 w-4 rounded-sm border ${
                        (selectedEdge.color || '#818cf8').toLowerCase() === sw ? 'border-white scale-110' : 'border-zinc-700'
                      }`}
                      style={{ backgroundColor: sw }}
                    />
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={deleteSelected}
                className="flex w-full items-center justify-center gap-1.5 rounded border border-rose-500/40 bg-rose-500/15 py-1.5 text-xs text-rose-300 hover:bg-rose-500/25"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete Connector
              </button>
            </div>
          ) : (
            <div className="space-y-3 text-[11px] text-zinc-400">
              <div>
                <label htmlFor="arch-default-routing" className="mb-1 block text-[11px] text-zinc-400">
                  Default Edge Routing
                </label>
                <select
                  id="arch-default-routing"
                  value={defaultRouting}
                  onChange={(e) => setDefaultRouting(e.target.value as EdgeRouting)}
                  className="w-full rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-100"
                >
                  <option value="orthogonal">Orthogonal (Elbow)</option>
                  <option value="curved">Curved (Bezier)</option>
                  <option value="straight">Straight</option>
                </select>
              </div>
              <label className="flex items-center justify-between text-xs text-zinc-300">
                <span>Show Grid</span>
                <input type="checkbox" checked={showGrid} onChange={(e) => setShowGrid(e.target.checked)} className="accent-indigo-500" />
              </label>
              <label className="flex items-center justify-between text-xs text-zinc-300">
                <span>Snap to Grid (10px)</span>
                <input type="checkbox" checked={snapToGrid} onChange={(e) => setSnapToGrid(e.target.checked)} className="accent-indigo-500" />
              </label>
              <label className="flex items-center justify-between text-xs text-zinc-300">
                <span>Show Minimap</span>
                <input type="checkbox" checked={showMinimap} onChange={(e) => setShowMinimap(e.target.checked)} className="accent-indigo-500" />
              </label>

              <div className="rounded-md border border-zinc-800/80 bg-zinc-900/40 p-2.5 text-[11px] text-zinc-400">
                <div className="mb-1 font-semibold text-zinc-300">Draw.io Controls</div>
                <ul className="space-y-1">
                  <li>• Drag box to multi-select · Shift+Click</li>
                  <li>• Alt+Drag or Hand tool to pan canvas</li>
                  <li>• Drag blue port dot to wire nodes</li>
                  <li>• Drag white handles to resize</li>
                  <li>• Double-click node/edge/tab to rename</li>
                  <li>• Ctrl+Z / Ctrl+Y / Ctrl+D / Ctrl+A</li>
                </ul>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Mermaid-to-Canvas Modal */}
      {showMermaidModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-lg rounded-lg border border-zinc-800 bg-zinc-950 p-4 shadow-2xl">
            <div className="mb-2 flex items-center justify-between">
              <div className="text-sm font-semibold text-zinc-100">Convert Mermaid Flowchart to Canvas</div>
              <button type="button" onClick={() => setShowMermaidModal(false)} className="text-zinc-400 hover:text-zinc-200">
                <X className="h-4 w-4" />
              </button>
            </div>
            <textarea
              rows={8}
              value={mermaidInput}
              onChange={(e) => setMermaidInput(e.target.value)}
              className="w-full rounded border border-zinc-800 bg-zinc-900 p-2.5 font-mono text-xs text-zinc-100 focus:border-indigo-500 focus:outline-none"
            />
            <div className="mt-3 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowMermaidModal(false)}
                className="rounded border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const parsed = parseMermaidFlowchart(mermaidInput);
                  if (parsed.nodes.length === 0) {
                    notify('No nodes detected in Mermaid input', 'error');
                    return;
                  }
                  pushHistory();
                  setNodes(parsed.nodes);
                  setEdges(parsed.edges);
                  setSelectedNodeIds([]);
                  setSelectedEdgeId(null);
                  setShowMermaidModal(false);
                  notify(`Generated ${parsed.nodes.length} nodes from Mermaid`, 'success');
                }}
                className="rounded bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
              >
                Generate Diagram
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
