import type { ArchEdge, ArchIconId, ArchNode, ArchShape } from './archTypes';

export function autoLayoutGraph(
  nodes: ArchNode[],
  edges: ArchEdge[],
  direction: 'LR' | 'TB' = 'LR'
): ArchNode[] {
  const groups = nodes.filter((n) => n.shape === 'group');
  const items = nodes.filter((n) => n.shape !== 'group');
  if (items.length === 0) return nodes;

  const inDegree = new Map<string, number>();
  const adj = new Map<string, string[]>();
  for (const n of items) {
    inDegree.set(n.id, 0);
    adj.set(n.id, []);
  }
  for (const e of edges) {
    if (adj.has(e.from) && inDegree.has(e.to) && e.from !== e.to) {
      adj.get(e.from)!.push(e.to);
      inDegree.set(e.to, (inDegree.get(e.to) ?? 0) + 1);
    }
  }

  const level = new Map<string, number>();
  const queue: string[] = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) {
      level.set(id, 0);
      queue.push(id);
    }
  }

  // If all nodes are in cycles, seed with first node
  if (queue.length === 0 && items.length > 0) {
    level.set(items[0].id, 0);
    queue.push(items[0].id);
  }

  let head = 0;
  const visitedCount = new Map<string, number>();
  while (head < queue.length) {
    const curr = queue[head++];
    const currLvl = level.get(curr) ?? 0;
    for (const nxt of adj.get(curr) ?? []) {
      const seen = (visitedCount.get(nxt) ?? 0) + 1;
      visitedCount.set(nxt, seen);
      if (seen > items.length) continue; // cycle guard
      const nextLvl = currLvl + 1;
      if ((level.get(nxt) ?? -1) < nextLvl) {
        level.set(nxt, nextLvl);
        queue.push(nxt);
      }
    }
  }

  for (const n of items) {
    if (!level.has(n.id)) level.set(n.id, 0);
  }

  const buckets = new Map<number, ArchNode[]>();
  for (const n of items) {
    const l = level.get(n.id) ?? 0;
    if (!buckets.has(l)) buckets.set(l, []);
    buckets.get(l)!.push(n);
  }

  const laidOut = new Map<string, ArchNode>();
  const gapX = direction === 'LR' ? 235 : 210;
  const gapY = direction === 'LR' ? 115 : 135;
  const padX = 50;
  const padY = 45;

  const sortedLevels = [...buckets.keys()].sort((a, b) => a - b);
  for (const lvl of sortedLevels) {
    const list = buckets.get(lvl)!;
    list.forEach((n, idx) => {
      const x = direction === 'LR' ? padX + lvl * gapX : padX + idx * gapX;
      const y = direction === 'LR' ? padY + idx * gapY : padY + lvl * gapY;
      laidOut.set(n.id, { ...n, x, y });
    });
  }

  return [...groups, ...items.map((n) => laidOut.get(n.id) ?? n)];
}

function escXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function drawioStyleForNode(node: ArchNode): string {
  const base = [`strokeColor=${node.color}`, 'fillColor=#18181b', 'fontColor=#f4f4f5', 'rounded=1'];
  if (node.shape === 'cylinder') base.push('shape=cylinder3', 'whiteSpace=wrap', 'html=1', 'size=12');
  else if (node.shape === 'diamond') base.push('rhombus', 'whiteSpace=wrap', 'html=1');
  else if (node.shape === 'circle') base.push('ellipse', 'whiteSpace=wrap', 'html=1');
  else if (node.shape === 'cloud') base.push('ellipse', 'shape=cloud', 'whiteSpace=wrap', 'html=1');
  else if (node.shape === 'hexagon') base.push('shape=hexagon', 'perimeter=hexagonPerimeter2', 'whiteSpace=wrap', 'html=1');
  else if (node.shape === 'note') base.push('shape=note', 'whiteSpace=wrap', 'html=1');
  else if (node.shape === 'group') base.push('swimlane', 'dashed=1', 'fillColor=none', 'whiteSpace=wrap', 'html=1');
  else base.push('whiteSpace=wrap', 'html=1');
  if (node.borderStyle === 'dashed') base.push('dashed=1');
  return `${base.join(';')};`;
}

export function exportDrawioXml(name: string, nodes: ArchNode[], edges: ArchEdge[]): string {
  const cells: string[] = [
    '        <mxCell id="0" />',
    '        <mxCell id="1" parent="0" />',
  ];

  for (const n of nodes) {
    const label = n.subtitle ? `${escXml(n.label)}&lt;br&gt;&lt;font style=&quot;font-size:10px;color:#a1a1aa&quot;&gt;${escXml(n.subtitle)}&lt;/font&gt;` : escXml(n.label);
    cells.push(
      `        <mxCell id="${escXml(n.id)}" value="${label}" style="${drawioStyleForNode(n)}" vertex="1" parent="1">`,
      `          <mxGeometry x="${Math.round(n.x)}" y="${Math.round(n.y)}" width="${Math.round(n.w)}" height="${Math.round(n.h)}" as="geometry" />`,
      `        </mxCell>`
    );
  }

  for (const e of edges) {
    const dashed = e.lineStyle === 'dashed' || e.lineStyle === 'dotted' || e.dashed ? 'dashed=1;' : '';
    const color = e.color || '#818cf8';
    const style = `edgeStyle=orthogonalEdgeStyle;rounded=1;orthogonalLoop=1;jettySize=auto;html=1;strokeColor=${color};fontColor=#e4e4e7;${dashed}`;
    cells.push(
      `        <mxCell id="${escXml(e.id)}" value="${escXml(e.label)}" style="${style}" edge="1" parent="1" source="${escXml(e.from)}" target="${escXml(e.to)}">`,
      `          <mxGeometry relative="1" as="geometry" />`,
      `        </mxCell>`
    );
  }

  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<mxfile host="DevForge Workbench" modified="${new Date().toISOString()}" type="device">`,
    `  <diagram id="arch-diagram" name="${escXml(name || 'Architecture')}">`,
    `    <mxGraphModel dx="1200" dy="800" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="1400" pageHeight="900">`,
    `      <root>`,
    ...cells,
    `      </root>`,
    `    </mxGraphModel>`,
    `  </diagram>`,
    `</mxfile>`,
  ].join('\n');
}

function stripHtml(html: string): { label: string; subtitle: string } {
  const parts = html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
  return {
    label: parts[0] || 'Node',
    subtitle: parts.slice(1).join(' '),
  };
}

export function importDrawioXml(xmlText: string): { nodes: ArchNode[]; edges: ArchEdge[] } {
  const doc = new DOMParser().parseFromString(xmlText, 'text/xml');
  const parserErr = doc.querySelector('parsererror');
  if (parserErr) throw new Error('Invalid .drawio XML');

  const cells = Array.from(doc.querySelectorAll('mxCell'));
  const nodes: ArchNode[] = [];
  const edges: ArchEdge[] = [];

  for (const cell of cells) {
    const id = cell.getAttribute('id') || '';
    if (!id || id === '0' || id === '1') continue;
    const style = cell.getAttribute('style') || '';
    const value = cell.getAttribute('value') || '';

    if (cell.getAttribute('vertex') === '1') {
      const geo = cell.querySelector('mxGeometry');
      const x = Number(geo?.getAttribute('x') ?? 80);
      const y = Number(geo?.getAttribute('y') ?? 80);
      const w = Number(geo?.getAttribute('width') ?? 160);
      const h = Number(geo?.getAttribute('height') ?? 68);
      const { label, subtitle } = stripHtml(value);

      let shape: ArchShape = 'card';
      let icon: ArchIconId = 'cpu';
      if (style.includes('cylinder')) {
        shape = 'cylinder';
        icon = 'database';
      } else if (style.includes('rhombus')) {
        shape = 'diamond';
        icon = 'none';
      } else if (style.includes('cloud')) {
        shape = 'cloud';
        icon = 'cloud';
      } else if (style.includes('ellipse')) {
        shape = 'circle';
        icon = 'zap';
      } else if (style.includes('hexagon')) {
        shape = 'hexagon';
        icon = 'server';
      } else if (style.includes('swimlane')) {
        shape = 'group';
        icon = 'folder';
      } else if (style.includes('note')) {
        shape = 'note';
        icon = 'file';
      }

      const strokeMatch = /strokeColor=(#[0-9a-fA-F]{3,8})/.exec(style);
      const color = strokeMatch ? strokeMatch[1] : shape === 'group' ? '#475569' : '#6366f1';

      nodes.push({
        id,
        kind: shape === 'group' ? 'group' : 'service',
        shape,
        icon,
        label,
        subtitle,
        x: Number.isFinite(x) ? x : 80,
        y: Number.isFinite(y) ? y : 80,
        w: Number.isFinite(w) && w >= 40 ? w : 160,
        h: Number.isFinite(h) && h >= 32 ? h : 68,
        color,
        borderStyle: style.includes('dashed=1') ? 'dashed' : 'solid',
      });
    } else if (cell.getAttribute('edge') === '1') {
      const from = cell.getAttribute('source') || '';
      const to = cell.getAttribute('target') || '';
      if (!from || !to) continue;
      const strokeMatch = /strokeColor=(#[0-9a-fA-F]{3,8})/.exec(style);
      edges.push({
        id,
        from,
        to,
        label: stripHtml(value).label === 'Node' && !value ? '' : stripHtml(value).label,
        routing: style.includes('curved=1') ? 'curved' : 'orthogonal',
        lineStyle: style.includes('dashed=1') ? 'dashed' : 'solid',
        color: strokeMatch ? strokeMatch[1] : '#818cf8',
      });
    }
  }

  return { nodes, edges };
}

export function parseMermaidFlowchart(code: string): { nodes: ArchNode[]; edges: ArchEdge[] } {
  const lines = code
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('%%'));

  const nodeMap = new Map<string, ArchNode>();
  const edges: ArchEdge[] = [];
  let dir: 'LR' | 'TB' = 'LR';

  const upsertNode = (rawToken: string): string => {
    const token = rawToken.trim();
    // Match id["label"], id[(label)], id((label)), id{label}, id(label)
    const m = /^([A-Za-z0-9_-]+)\s*(\[\((.+?)\)\]|\(\((.+?)\)\)|\[([^\]]+)\]|\(([^)]+)\)|\{([^}]+)\})?$/.exec(token);
    const id = m ? m[1] : token.replace(/[^A-Za-z0-9_-]/g, '_');
    const rawLabel = m ? (m[3] ?? m[4] ?? m[5] ?? m[6] ?? m[7] ?? '') : '';

    let shape: ArchShape = 'card';
    let icon: ArchIconId = 'cpu';
    let color = '#6366f1';
    if (m?.[3]) {
      shape = 'cylinder';
      icon = 'database';
      color = '#10b981';
    } else if (m?.[4]) {
      shape = 'circle';
      icon = 'zap';
      color = '#38bdf8';
    } else if (m?.[7]) {
      shape = 'diamond';
      icon = 'none';
      color = '#f59e0b';
    }

    if (!nodeMap.has(id)) {
      const clean = rawLabel.replace(/^["']|["']$/g, '').trim() || id;
      nodeMap.set(id, {
        id,
        kind: 'service',
        shape,
        icon,
        label: clean,
        subtitle: '',
        x: 80,
        y: 80,
        w: shape === 'circle' ? 88 : 165,
        h: shape === 'circle' ? 88 : shape === 'diamond' ? 88 : 68,
        color,
      });
    } else if (rawLabel) {
      const existing = nodeMap.get(id)!;
      existing.label = rawLabel.replace(/^["']|["']$/g, '').trim();
    }
    return id;
  };

  for (const line of lines) {
    const dirMatch = /^(?:flowchart|graph)\s+(LR|RL|TD|TB)/i.exec(line);
    if (dirMatch) {
      dir = dirMatch[1].toUpperCase() === 'TD' || dirMatch[1].toUpperCase() === 'TB' ? 'TB' : 'LR';
      continue;
    }
    if (/^(subgraph|end|style|classDef|class|linkStyle)\b/i.test(line)) continue;

    // Edge match: A -->|lbl| B  or A -.-> B or A <--> B or A --- B
    const edgeMatch = /^(.+?)\s*(<-->|-\.->|-->|==>|---)\s*(?:\|([^|]+)\|)?\s*(.+)$/.exec(line);
    if (edgeMatch) {
      const from = upsertNode(edgeMatch[1]);
      const arrowTok = edgeMatch[2];
      const lbl = (edgeMatch[3] || '').trim();
      const to = upsertNode(edgeMatch[4]);
      edges.push({
        id: `me_${edges.length + 1}`,
        from,
        to,
        label: lbl,
        routing: 'orthogonal',
        lineStyle: arrowTok === '-.->' ? 'dashed' : 'solid',
        arrow: arrowTok === '<-->' ? 'both' : arrowTok === '---' ? 'none' : 'end',
      });
    } else {
      upsertNode(line);
    }
  }

  const laidOut = autoLayoutGraph([...nodeMap.values()], edges, dir);
  return { nodes: laidOut, edges };
}
