import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Code2,
  Copy,
  Download,
  Eye,
  FolderOpen,
  GitFork,
  GripVertical,
  KeyRound,
  Link2,
  Plus,
  Save,
  Sparkles,
  Table,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ProjectData } from '../../../shared/types';
import { ResizableSplit } from '../../components/ResizableSplit';
import { useToast } from '../../components/ToastProvider';
import { useClipboard } from '../../hooks/useClipboard';
import { usePersistedToolState } from '../../state/toolStateStore';
import {
  generateCreateTablesSql,
  generateJoinQueriesSql,
  generateMermaidEr,
  parseDdlSql,
  type SqlDialect,
  type TableDef,
  type TableIndexDef,
  type TableRelationDef,
  type TableViewDef,
} from './sqlGenerator';

const STARTER_TABLES: TableDef[] = [
  {
    id: 't-users',
    name: 'users',
    x: 48,
    y: 56,
    columns: [
      { id: 'u-id', name: 'id', type: 'UUID', primaryKey: true, nullable: false, unique: true },
      { id: 'u-email', name: 'email', type: 'VARCHAR(255)', primaryKey: false, nullable: false, unique: true },
      { id: 'u-name', name: 'full_name', type: 'VARCHAR(120)', primaryKey: false, nullable: false, unique: false },
    ],
  },
  {
    id: 't-orders',
    name: 'orders',
    x: 410,
    y: 56,
    columns: [
      { id: 'o-id', name: 'id', type: 'UUID', primaryKey: true, nullable: false, unique: true },
      { id: 'o-uid', name: 'user_id', type: 'UUID', primaryKey: false, nullable: false, unique: false },
      { id: 'o-total', name: 'total_amount', type: 'DECIMAL(10,2)', primaryKey: false, nullable: false, unique: false, defaultValue: '0' },
    ],
  },
];

const STARTER_RELATIONS: TableRelationDef[] = [
  {
    id: 'r-1',
    fromTableId: 't-orders',
    fromColumnId: 'o-uid',
    toTableId: 't-users',
    toColumnId: 'u-id',
    kind: '1:N',
  },
];

const COMMON_TYPES = [
  'UUID',
  'UNIQUEIDENTIFIER',
  'SERIAL',
  'INT',
  'BIGINT',
  'VARCHAR(255)',
  'NVARCHAR(255)',
  'TEXT',
  'BOOLEAN',
  'BIT',
  'DECIMAL(10,2)',
  'TIMESTAMP',
  'DATETIME2',
  'JSONB',
];

const NODE_WIDTH = 286;
const HEADER_HEIGHT = 38;
const ROW_HEIGHT = 32;

function getColumnPortY(table: TableDef, columnId: string): number {
  const idx = table.columns.findIndex((c) => c.id === columnId);
  const safeIdx = idx >= 0 ? idx : 0;
  return table.y + HEADER_HEIGHT + 6 + safeIdx * ROW_HEIGHT + ROW_HEIGHT / 2;
}

export function TableDesignerPanel({ project }: { project?: ProjectData }) {
  const { notify } = useToast();
  const { copy } = useClipboard();
  const folderPath = project?.folderPath || 'default';

  const [schemaId, setSchemaId] = usePersistedToolState<string | null>('table-designer', 'schemaId', null);
  const [schemaName, setSchemaName] = usePersistedToolState('table-designer', 'schemaName', 'E-Commerce Schema');
  const [dialect, setDialect] = usePersistedToolState<SqlDialect>('table-designer', 'dialect', 'postgres');
  const [tables, setTables] = usePersistedToolState<TableDef[]>('table-designer', 'tables', STARTER_TABLES);
  const [relations, setRelations] = usePersistedToolState<TableRelationDef[]>('table-designer', 'relations', STARTER_RELATIONS);
  const [indexes, setIndexes] = usePersistedToolState<TableIndexDef[]>('table-designer', 'indexes', []);
  const [views, setViews] = usePersistedToolState<TableViewDef[]>('table-designer', 'views', []);

  const [outputTab, setOutputTab] = useState<'ddl' | 'queries' | 'mermaid'>('ddl');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [ddlDraft, setDdlDraft] = useState('');
  const [isEditingDdl, setIsEditingDdl] = useState(false);
  const [ddlSyncState, setDdlSyncState] = useState<'synced' | 'pending'>('synced');
  const [savedSchemas, setSavedSchemas] = useState<
    Array<{ id: string; name: string; dialect: SqlDialect; tables: TableDef[]; relations: TableRelationDef[] }>
  >([]);

  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const [pendingSource, setPendingSource] = useState<{ tableId: string; columnId: string } | null>(null);
  const [connectModeHint, setConnectModeHint] = useState(false);
  const [editingCol, setEditingCol] = useState<{ tableId: string; columnId: string } | null>(null);
  const [zoom, setZoom] = useState(1);

  const dragRef = useRef<{
    tableId: string;
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
  } | null>(null);
  const createMenuRef = useRef<HTMLDivElement | null>(null);

  const loadSchemas = useCallback(async () => {
    try {
      const res = await fetch(`/api/table-designer?folderPath=${encodeURIComponent(folderPath)}`);
      if (!res.ok) return;
      const data = (await res.json()) as { schemas?: typeof savedSchemas };
      setSavedSchemas(data.schemas ?? []);
    } catch {
      // ignore
    }
  }, [folderPath]);

  useEffect(() => {
    void loadSchemas();
  }, [loadSchemas]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (createMenuRef.current && !createMenuRef.current.contains(e.target as Node)) {
        setCreateMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPendingSource(null);
        setConnectModeHint(false);
        setCreateMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      const dx = (e.clientX - drag.startClientX) / zoom;
      const dy = (e.clientY - drag.startClientY) / zoom;
      const nextX = Math.max(16, Math.round(drag.originX + dx));
      const nextY = Math.max(16, Math.round(drag.originY + dy));
      setTables((prev) =>
        prev.map((t) => (t.id === drag.tableId ? { ...t, x: nextX, y: nextY } : t))
      );
    };
    const onUp = () => {
      dragRef.current = null;
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [setTables, zoom]);

  const ddlSql = useMemo(
    () => generateCreateTablesSql(tables, relations, dialect, indexes, views),
    [tables, relations, dialect, indexes, views]
  );
  const queriesSql = useMemo(
    () => generateJoinQueriesSql(tables, relations, dialect),
    [tables, relations, dialect]
  );
  const mermaidEr = useMemo(() => generateMermaidEr(tables, relations), [tables, relations]);

  const activeOutput = outputTab === 'ddl' ? (isEditingDdl ? ddlDraft : ddlSql) : outputTab === 'queries' ? queriesSql : mermaidEr;

  useEffect(() => {
    if (!isEditingDdl) {
      setDdlDraft(ddlSql);
      setDdlSyncState('synced');
    }
  }, [ddlSql, isEditingDdl]);

  const handleDdlChange = (nextSql: string) => {
    setDdlDraft(nextSql);
    if (!nextSql.trim()) {
      setTables([]);
      setRelations([]);
      setIndexes([]);
      setViews([]);
      setDdlSyncState('synced');
      return;
    }
    const parsed = parseDdlSql(nextSql, tables);
    if (parsed.tables.length > 0) {
      setTables(parsed.tables);
      setRelations(parsed.relations);
      setIndexes(parsed.indexes);
      setViews(parsed.views);
      setDdlSyncState('synced');
    } else {
      setDdlSyncState('pending');
    }
  };

  const handleNewDiagram = () => {
    setSchemaId(null);
    setSchemaName(`Diagram ${savedSchemas.length + 1}`);
    setTables([]);
    setRelations([]);
    setIndexes([]);
    setViews([]);
    setDdlDraft('');
    notify('Started a new blank diagram', 'success');
  };

  const handleDeleteSchema = async (id: string) => {
    const res = await fetch(`/api/table-designer/${id}`, { method: 'DELETE' });
    if (!res.ok) {
      notify('Failed to delete diagram', 'error');
      return;
    }
    if (schemaId === id) {
      setSchemaId(null);
    }
    await loadSchemas();
    notify('Deleted diagram', 'success');
  };

  const fkColumnIds = useMemo(
    () => new Set(relations.map((r) => r.fromColumnId)),
    [relations]
  );

  const addTable = () => {
    const id = `t-${Date.now()}`;
    const colOffset = (tables.length % 3) * 330 + 48;
    const rowOffset = Math.floor(tables.length / 3) * 230 + 56;
    setTables((prev) => [
      ...prev,
      {
        id,
        name: `table_${prev.length + 1}`,
        x: colOffset,
        y: rowOffset,
        columns: [
          {
            id: `${id}-pk`,
            name: 'id',
            type: dialect === 'mssql' ? 'UNIQUEIDENTIFIER' : 'UUID',
            primaryKey: true,
            nullable: false,
            unique: true,
          },
          {
            id: `${id}-name`,
            name: 'name',
            type: dialect === 'mssql' ? 'NVARCHAR(255)' : 'VARCHAR(255)',
            primaryKey: false,
            nullable: false,
            unique: false,
          },
        ],
      },
    ]);
    setCreateMenuOpen(false);
  };

  const addJunctionTable = () => {
    if (tables.length < 2) {
      notify('Need at least 2 tables to create a junction table', 'error');
      setCreateMenuOpen(false);
      return;
    }
    const t1 = tables[0];
    const t2 = tables[1];
    const pk1 = t1.columns.find((c) => c.primaryKey) ?? t1.columns[0];
    const pk2 = t2.columns.find((c) => c.primaryKey) ?? t2.columns[0];
    const id = `t-junc-${Date.now()}`;
    const col1Id = `${id}-c1`;
    const col2Id = `${id}-c2`;
    const jx = Math.round((t1.x + t2.x) / 2);
    const jy = Math.max(t1.y, t2.y) + 210;

    setTables((prev) => [
      ...prev,
      {
        id,
        name: `${t1.name}_${t2.name}`,
        x: jx,
        y: jy,
        columns: [
          { id: `${id}-pk`, name: 'id', type: pk1?.type || 'UUID', primaryKey: true, nullable: false, unique: true },
          { id: col1Id, name: `${t1.name}_id`, type: pk1?.type || 'UUID', primaryKey: false, nullable: false, unique: false },
          { id: col2Id, name: `${t2.name}_id`, type: pk2?.type || 'UUID', primaryKey: false, nullable: false, unique: false },
        ],
      },
    ]);
    if (pk1 && pk2) {
      setRelations((prev) => [
        ...prev,
        { id: `r-${Date.now()}-1`, fromTableId: id, fromColumnId: col1Id, toTableId: t1.id, toColumnId: pk1.id, kind: '1:N' },
        { id: `r-${Date.now()}-2`, fromTableId: id, fromColumnId: col2Id, toTableId: t2.id, toColumnId: pk2.id, kind: '1:N' },
      ]);
    }
    setCreateMenuOpen(false);
    notify(`Created junction table ${t1.name}_${t2.name}`, 'success');
  };

  const addIndexObject = () => {
    const firstTable = tables[0];
    const firstCol = firstTable?.columns[1]?.name ?? firstTable?.columns[0]?.name ?? 'id';
    setIndexes((prev) => [
      ...prev,
      {
        id: `idx-${Date.now()}`,
        name: `idx_${firstTable?.name ?? 'table'}_${firstCol}`,
        tableName: firstTable?.name ?? 'users',
        columns: [firstCol],
        unique: false,
      },
    ]);
    setCreateMenuOpen(false);
    notify('Added SQL Index object', 'success');
  };

  const addViewObject = () => {
    const firstTable = tables[0];
    setViews((prev) => [
      ...prev,
      {
        id: `view-${Date.now()}`,
        name: `v_${firstTable?.name ?? 'summary'}_overview`,
        query: `SELECT * FROM ${firstTable?.name ?? 'users'}`,
      },
    ]);
    setCreateMenuOpen(false);
    notify('Added SQL View object', 'success');
  };

  const addColumn = (tableId: string) => {
    setTables((prev) =>
      prev.map((t) =>
        t.id === tableId
          ? {
              ...t,
              columns: [
                ...t.columns,
                {
                  id: `c-${Date.now()}`,
                  name: `col_${t.columns.length + 1}`,
                  type: dialect === 'mssql' ? 'NVARCHAR(255)' : 'VARCHAR(255)',
                  primaryKey: false,
                  nullable: true,
                  unique: false,
                },
              ],
            }
          : t
      )
    );
  };

  const handlePortClick = (tableId: string, columnId: string) => {
    if (!pendingSource) {
      setPendingSource({ tableId, columnId });
      setConnectModeHint(false);
      return;
    }
    if (pendingSource.tableId === tableId && pendingSource.columnId === columnId) {
      setPendingSource(null);
      return;
    }
    if (pendingSource.tableId === tableId) {
      notify('Select a field on a different table to connect', 'error');
      return;
    }
    setRelations((prev) => [
      ...prev,
      {
        id: `rel-${Date.now()}`,
        fromTableId: pendingSource.tableId,
        fromColumnId: pendingSource.columnId,
        toTableId: tableId,
        toColumnId: columnId,
        kind: '1:N',
      },
    ]);
    setPendingSource(null);
    notify('Connected fields with 1:N relationship', 'success');
  };

  const cycleRelationKind = (relId: string) => {
    const order: Array<'1:1' | '1:N' | 'N:M'> = ['1:1', '1:N', 'N:M'];
    setRelations((prev) =>
      prev.map((r) => {
        if (r.id !== relId) return r;
        const next = order[(order.indexOf(r.kind) + 1) % order.length];
        return { ...r, kind: next };
      })
    );
  };

  const autoLayout = () => {
    setTables((prev) =>
      prev.map((t, idx) => ({
        ...t,
        x: (idx % 3) * 340 + 48,
        y: Math.floor(idx / 3) * 240 + 56,
      }))
    );
  };

  const handleSaveSchema = async () => {
    const res = await fetch('/api/table-designer', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        folderPath,
        schema: { id: schemaId ?? undefined, name: schemaName, dialect, tables, relations },
      }),
    });
    if (!res.ok) {
      notify('Failed to save schema', 'error');
      return;
    }
    const { schema } = (await res.json()) as { schema: { id: string } };
    setSchemaId(schema.id);
    await loadSchemas();
    notify('Saved table schema to SQLite', 'success');
  };

  const handleDownloadScript = () => {
    const slug = (schemaName || 'schema').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'schema';
    const ext = outputTab === 'mermaid' ? 'mmd' : 'sql';
    const suffix = outputTab === 'ddl' ? 'ddl' : outputTab === 'queries' ? 'queries' : 'er';
    const filename = `${slug}-${suffix}.${ext}`;
    const blob = new Blob([activeOutput], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    notify(`Saved ${filename}`, 'success');
  };

  const canvasWidth = useMemo(
    () => Math.max(920, ...tables.map((t) => t.x + NODE_WIDTH + 80)),
    [tables]
  );
  const canvasHeight = useMemo(
    () => Math.max(580, ...tables.map((t) => t.y + HEADER_HEIGHT + t.columns.length * ROW_HEIGHT + 100)),
    [tables]
  );

  const pendingSourceLabel = useMemo(() => {
    if (!pendingSource) return null;
    const t = tables.find((x) => x.id === pendingSource.tableId);
    const c = t?.columns.find((x) => x.id === pendingSource.columnId);
    return t && c ? `${t.name}.${c.name}` : null;
  }, [pendingSource, tables]);

  const activeEditCol = useMemo(() => {
    if (!editingCol) return null;
    const t = tables.find((x) => x.id === editingCol.tableId);
    const c = t?.columns.find((x) => x.id === editingCol.columnId);
    return t && c ? { table: t, col: c } : null;
  }, [editingCol, tables]);

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-zinc-950 [html.light_&]:bg-slate-50">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900/60 px-4 py-2.5 [html.light_&]:border-slate-200 [html.light_&]:bg-white">
        <div className="flex flex-wrap items-center gap-2">
          <Table className="h-4 w-4 text-indigo-400" />
          <input
            type="text"
            value={schemaName}
            onChange={(e) => setSchemaName(e.target.value)}
            aria-label="Schema Name"
            className="rounded border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-xs font-semibold text-zinc-100 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-900"
          />
          <select
            value={dialect}
            onChange={(e) => setDialect(e.target.value as SqlDialect)}
            aria-label="SQL Dialect"
            className="rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-200 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-800"
          >
            <option value="postgres">PostgreSQL</option>
            <option value="mysql">MySQL</option>
            <option value="mssql">MSSQL (SQL Server)</option>
            <option value="sqlite">SQLite</option>
          </select>
          {savedSchemas.length > 0 && (
            <select
              value={schemaId ?? ''}
              onChange={(e) => {
                const found = savedSchemas.find((s) => s.id === e.target.value);
                if (found) {
                  setSchemaId(found.id);
                  setSchemaName(found.name);
                  setDialect(found.dialect);
                  setTables(found.tables);
                  setRelations(found.relations);
                }
              }}
              className="rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-300 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-700"
            >
              <option value="">Load Saved Schema...</option>
              {savedSchemas.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.tables.length} tables)
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex items-center gap-2">
          {/* + Create Dropdown */}
          <div ref={createMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setCreateMenuOpen((o) => !o)}
              className="flex items-center gap-1.5 rounded border border-indigo-500/40 bg-indigo-500/15 px-3 py-1 text-xs font-medium text-indigo-300 hover:bg-indigo-500/25 [html.light_&]:border-indigo-300 [html.light_&]:bg-indigo-50 [html.light_&]:text-indigo-700 [html.light_&]:hover:bg-indigo-100"
            >
              <Plus className="h-3.5 w-3.5" />
              Create
              <ChevronDown className="h-3.5 w-3.5 opacity-80" />
            </button>
            {createMenuOpen && (
              <div className="absolute right-0 z-30 mt-1.5 w-56 rounded-lg border border-zinc-800 bg-zinc-900 py-1 shadow-xl [html.light_&]:border-slate-200 [html.light_&]:bg-white">
                <button
                  type="button"
                  onClick={addTable}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-zinc-200 hover:bg-zinc-800 [html.light_&]:text-slate-800 [html.light_&]:hover:bg-slate-100"
                >
                  <Table className="h-3.5 w-3.5 text-indigo-400" />
                  <div>
                    <div className="font-medium">New Table</div>
                    <div className="text-[10px] text-zinc-500">Add a table node on canvas</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={addJunctionTable}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-zinc-200 hover:bg-zinc-800 [html.light_&]:text-slate-800 [html.light_&]:hover:bg-slate-100"
                >
                  <GitFork className="h-3.5 w-3.5 text-emerald-400" />
                  <div>
                    <div className="font-medium">Junction Table (N:M)</div>
                    <div className="text-[10px] text-zinc-500">Link 2 tables via join table</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCreateMenuOpen(false);
                    setConnectModeHint(true);
                  }}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-zinc-200 hover:bg-zinc-800 [html.light_&]:text-slate-800 [html.light_&]:hover:bg-slate-100"
                >
                  <Link2 className="h-3.5 w-3.5 text-sky-400" />
                  <div>
                    <div className="font-medium">Relationship (FK)</div>
                    <div className="text-[10px] text-zinc-500">Connect field ports visually</div>
                  </div>
                </button>
                <div className="my-1 border-t border-zinc-800 [html.light_&]:border-slate-200" />
                <button
                  type="button"
                  onClick={addIndexObject}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-zinc-200 hover:bg-zinc-800 [html.light_&]:text-slate-800 [html.light_&]:hover:bg-slate-100"
                >
                  <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                  <div>
                    <div className="font-medium">SQL Index</div>
                    <div className="text-[10px] text-zinc-500">CREATE INDEX in DDL</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={addViewObject}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-zinc-200 hover:bg-zinc-800 [html.light_&]:text-slate-800 [html.light_&]:hover:bg-slate-100"
                >
                  <Eye className="h-3.5 w-3.5 text-purple-400" />
                  <div>
                    <div className="font-medium">SQL View</div>
                    <div className="text-[10px] text-zinc-500">CREATE VIEW in DDL</div>
                  </div>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={autoLayout}
            className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-300 hover:bg-zinc-800 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-700"
          >
            Auto Layout
          </button>

          <button
            type="button"
            onClick={() => void handleSaveSchema()}
            className="flex items-center gap-1 rounded bg-indigo-600 px-3 py-1 text-xs font-medium text-white hover:bg-indigo-500"
          >
            <Save className="h-3.5 w-3.5" /> Save Schema
          </button>
        </div>
      </div>

      {/* Interactive Status / Field Inspector Strip */}
      {(pendingSourceLabel || connectModeHint || activeEditCol) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900/40 px-4 py-1.5 text-xs [html.light_&]:border-slate-200 [html.light_&]:bg-slate-100">
          {pendingSourceLabel ? (
            <div className="flex items-center gap-2 text-sky-400 [html.light_&]:text-sky-700">
              <Link2 className="h-3.5 w-3.5" />
              <span>
                Connecting from <strong>{pendingSourceLabel}</strong> — click a connector dot on any target field
              </span>
              <button
                type="button"
                onClick={() => setPendingSource(null)}
                className="rounded bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-300 [html.light_&]:bg-white [html.light_&]:text-slate-700"
              >
                Cancel
              </button>
            </div>
          ) : connectModeHint ? (
            <div className="flex items-center gap-2 text-sky-400 [html.light_&]:text-sky-700">
              <Link2 className="h-3.5 w-3.5" />
              <span>Click the blue connector dot on a source field, then click a target field dot on another table.</span>
              <button
                type="button"
                onClick={() => setConnectModeHint(false)}
                className="rounded bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-300 [html.light_&]:bg-white [html.light_&]:text-slate-700"
              >
                Dismiss
              </button>
            </div>
          ) : null}

          {activeEditCol && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-zinc-400 [html.light_&]:text-slate-600">
                Field: {activeEditCol.table.name}.{activeEditCol.col.name}
              </span>
              <input
                type="text"
                value={activeEditCol.col.name}
                onChange={(e) =>
                  setTables((prev) =>
                    prev.map((t) =>
                      t.id === activeEditCol.table.id
                        ? {
                            ...t,
                            columns: t.columns.map((c) =>
                              c.id === activeEditCol.col.id ? { ...c, name: e.target.value } : c
                            ),
                          }
                        : t
                    )
                  )
                }
                className="w-28 rounded border border-zinc-700 bg-zinc-950 px-2 py-0.5 text-xs text-zinc-100 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-900"
              />
              <select
                value={activeEditCol.col.type}
                onChange={(e) =>
                  setTables((prev) =>
                    prev.map((t) =>
                      t.id === activeEditCol.table.id
                        ? {
                            ...t,
                            columns: t.columns.map((c) =>
                              c.id === activeEditCol.col.id ? { ...c, type: e.target.value } : c
                            ),
                          }
                        : t
                    )
                  )
                }
                className="rounded border border-zinc-700 bg-zinc-950 px-2 py-0.5 text-xs text-zinc-200 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-800"
              >
                {COMMON_TYPES.map((tp) => (
                  <option key={tp} value={tp}>
                    {tp}
                  </option>
                ))}
              </select>
              <label className="flex items-center gap-1 text-zinc-300 [html.light_&]:text-slate-700">
                <input
                  type="checkbox"
                  checked={activeEditCol.col.primaryKey}
                  onChange={(e) =>
                    setTables((prev) =>
                      prev.map((t) =>
                        t.id === activeEditCol.table.id
                          ? {
                              ...t,
                              columns: t.columns.map((c) =>
                                c.id === activeEditCol.col.id ? { ...c, primaryKey: e.target.checked } : c
                              ),
                            }
                          : t
                      )
                    )
                  }
                />
                PK
              </label>
              <label className="flex items-center gap-1 text-zinc-300 [html.light_&]:text-slate-700">
                <input
                  type="checkbox"
                  checked={!activeEditCol.col.nullable}
                  onChange={(e) =>
                    setTables((prev) =>
                      prev.map((t) =>
                        t.id === activeEditCol.table.id
                          ? {
                              ...t,
                              columns: t.columns.map((c) =>
                                c.id === activeEditCol.col.id ? { ...c, nullable: !e.target.checked } : c
                              ),
                            }
                          : t
                      )
                    )
                  }
                />
                NN
              </label>
              <label className="flex items-center gap-1 text-zinc-300 [html.light_&]:text-slate-700">
                <input
                  type="checkbox"
                  checked={activeEditCol.col.unique}
                  onChange={(e) =>
                    setTables((prev) =>
                      prev.map((t) =>
                        t.id === activeEditCol.table.id
                          ? {
                              ...t,
                              columns: t.columns.map((c) =>
                                c.id === activeEditCol.col.id ? { ...c, unique: e.target.checked } : c
                              ),
                            }
                          : t
                      )
                    )
                  }
                />
                UQ
              </label>
              <button
                type="button"
                onClick={() => setEditingCol(null)}
                className="rounded p-0.5 text-zinc-400 hover:text-zinc-200 [html.light_&]:hover:text-slate-800"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      <div className="flex flex-1 overflow-hidden">
        {sidebarOpen && (
          <aside className="relative flex w-56 shrink-0 flex-col border-r border-zinc-800 bg-zinc-900/40 [html.light_&]:border-slate-200 [html.light_&]:bg-white">
            <div className="flex items-center justify-between border-b border-zinc-800 px-3 py-2 [html.light_&]:border-slate-200">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-zinc-300 [html.light_&]:text-slate-700">
                <FolderOpen className="h-3.5 w-3.5 text-indigo-400" /> Diagrams
              </span>
              <button
                type="button"
                onClick={handleNewDiagram}
                className="flex items-center gap-1 rounded bg-indigo-600/20 px-2 py-0.5 text-[11px] font-medium text-indigo-300 hover:bg-indigo-600/30 [html.light_&]:bg-indigo-50 [html.light_&]:text-indigo-700 [html.light_&]:hover:bg-indigo-100"
              >
                <Plus className="h-3 w-3" /> New
              </button>
            </div>
            <div className="flex-1 space-y-1 overflow-y-auto p-2">
              {savedSchemas.length === 0 ? (
                <div className="px-2 py-4 text-center text-[11px] text-zinc-500">
                  No saved diagrams yet. Click <strong>Save Schema</strong> to persist.
                </div>
              ) : (
                savedSchemas.map((s) => {
                  const isActive = s.id === schemaId;
                  return (
                    <div
                      key={s.id}
                      onClick={() => {
                        setSchemaId(s.id);
                        setSchemaName(s.name);
                        setDialect(s.dialect);
                        setTables(s.tables);
                        setRelations(s.relations);
                        setIsEditingDdl(false);
                      }}
                      className={`group flex cursor-pointer items-center justify-between rounded-md border px-2.5 py-2 text-xs transition ${
                        isActive
                          ? 'border-indigo-500/60 bg-indigo-500/15 text-zinc-100 [html.light_&]:border-indigo-300 [html.light_&]:bg-indigo-50 [html.light_&]:text-indigo-900'
                          : 'border-transparent text-zinc-300 hover:bg-zinc-800/60 [html.light_&]:text-slate-700 [html.light_&]:hover:bg-slate-100'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium">{s.name}</div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-zinc-500">
                          <span className="uppercase">{s.dialect}</span>
                          <span>·</span>
                          <span>{s.tables.length} tables</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDeleteSchema(s.id);
                        }}
                        title="Delete diagram"
                        className="hidden rounded p-1 text-zinc-500 hover:text-rose-400 group-hover:block"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              title="Collapse sidebar"
              aria-label="Collapse sidebar"
              className="absolute -right-2.5 top-1/2 z-30 flex h-9 w-4 -translate-y-1/2 items-center justify-center rounded border border-zinc-700 bg-zinc-900 text-zinc-400 shadow hover:bg-indigo-600 hover:text-white [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-600 [html.light_&]:hover:bg-indigo-600 [html.light_&]:hover:text-white"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
          </aside>
        )}
        {!sidebarOpen && (
          <div className="relative flex w-1.5 shrink-0 items-center justify-center border-r border-zinc-800 bg-zinc-900/50 [html.light_&]:border-slate-200 [html.light_&]:bg-slate-100">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              title="Expand sidebar"
              aria-label="Expand sidebar"
              className="absolute left-0 z-30 flex h-9 w-4 items-center justify-center rounded-r border border-l-0 border-zinc-700 bg-zinc-900 text-zinc-400 shadow hover:bg-indigo-600 hover:text-white [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-600 [html.light_&]:hover:bg-indigo-600 [html.light_&]:hover:text-white"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

      <ResizableSplit
        defaultRatio={58}
        left={
          <div className="relative flex flex-1 flex-col overflow-hidden">
            {/* Zoom Controls */}
            <div className="absolute right-3 top-3 z-20 flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900/90 px-2 py-1 text-[11px] text-zinc-300 shadow [html.light_&]:border-slate-200 [html.light_&]:bg-white/95 [html.light_&]:text-slate-700">
              <button type="button" onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.1).toFixed(1)))} className="px-1.5 hover:text-indigo-400">
                -
              </button>
              <span className="min-w-[38px] text-center font-mono">{Math.round(zoom * 100)}%</span>
              <button type="button" onClick={() => setZoom((z) => Math.min(1.4, +(z + 0.1).toFixed(1)))} className="px-1.5 hover:text-indigo-400">
                +
              </button>
            </div>

            {/* Visual ER Diagram Canvas */}
            <div
              className="relative flex-1 overflow-auto bg-[radial-gradient(#27272a_1px,transparent_1px)] [background-size:18px_18px] [html.light_&]:bg-[radial-gradient(#cbd5e1_1px,transparent_1px)]"
            >
              <div
                style={{
                  width: canvasWidth,
                  height: canvasHeight,
                  transform: `scale(${zoom})`,
                  transformOrigin: 'top left',
                }}
                className="relative"
              >
                {/* SVG Relationship Connectors */}
                <svg
                  width={canvasWidth}
                  height={canvasHeight}
                  className="pointer-events-none absolute inset-0 z-10"
                >
                  <defs>
                    <marker
                      id="er-arrow"
                      viewBox="0 0 10 10"
                      refX="8"
                      refY="5"
                      markerWidth="6"
                      markerHeight="6"
                      orient="auto-start-reverse"
                    >
                      <path d="M 0 1 L 10 5 L 0 9 z" fill="#6366f1" />
                    </marker>
                  </defs>
                  {relations.map((rel) => {
                    const fromT = tables.find((t) => t.id === rel.fromTableId);
                    const toT = tables.find((t) => t.id === rel.toTableId);
                    if (!fromT || !toT) return null;

                    const fromY = getColumnPortY(fromT, rel.fromColumnId);
                    const toY = getColumnPortY(toT, rel.toColumnId);

                    const fromRight = fromT.x + NODE_WIDTH <= toT.x;
                    const fromLeft = toT.x + NODE_WIDTH <= fromT.x;
                    const x1 = fromRight ? fromT.x + NODE_WIDTH : fromLeft ? fromT.x : fromT.x + NODE_WIDTH;
                    const x2 = fromRight ? toT.x : fromLeft ? toT.x + NODE_WIDTH : toT.x + NODE_WIDTH;

                    const dx = Math.max(50, Math.abs(x2 - x1) * 0.45);
                    const cx1 = fromRight ? x1 + dx : fromLeft ? x1 - dx : x1 + dx;
                    const cx2 = fromRight ? x2 - dx : fromLeft ? x2 + dx : x2 + dx;
                    const d = `M ${x1} ${fromY} C ${cx1} ${fromY}, ${cx2} ${toY}, ${x2} ${toY}`;

                    return (
                      <path
                        key={rel.id}
                        d={d}
                        fill="none"
                        stroke="#6366f1"
                        strokeWidth={2}
                        strokeOpacity={0.85}
                        markerEnd="url(#er-arrow)"
                      />
                    );
                  })}
                </svg>

                {/* Relationship Midpoint Badges */}
                {relations.map((rel) => {
                  const fromT = tables.find((t) => t.id === rel.fromTableId);
                  const toT = tables.find((t) => t.id === rel.toTableId);
                  if (!fromT || !toT) return null;
                  const fromY = getColumnPortY(fromT, rel.fromColumnId);
                  const toY = getColumnPortY(toT, rel.toColumnId);
                  const fromRight = fromT.x + NODE_WIDTH <= toT.x;
                  const fromLeft = toT.x + NODE_WIDTH <= fromT.x;
                  const x1 = fromRight ? fromT.x + NODE_WIDTH : fromLeft ? fromT.x : fromT.x + NODE_WIDTH;
                  const x2 = fromRight ? toT.x : fromLeft ? toT.x + NODE_WIDTH : toT.x + NODE_WIDTH;
                  const midX = (x1 + x2) / 2;
                  const midY = (fromY + toY) / 2;

                  return (
                    <div
                      key={`badge-${rel.id}`}
                      style={{ left: midX - 28, top: midY - 11 }}
                      className="absolute z-20 flex items-center gap-1 rounded-full border border-indigo-500/50 bg-zinc-900 px-2 py-0.5 text-[10px] font-semibold text-indigo-300 shadow [html.light_&]:border-indigo-300 [html.light_&]:bg-white [html.light_&]:text-indigo-700"
                    >
                      <button
                        type="button"
                        onClick={() => cycleRelationKind(rel.id)}
                        title="Click to cycle 1:1 / 1:N / N:M"
                        className="hover:underline"
                      >
                        {rel.kind}
                      </button>
                      <button
                        type="button"
                        onClick={() => setRelations((prev) => prev.filter((r) => r.id !== rel.id))}
                        title="Delete connection"
                        className="text-zinc-500 hover:text-rose-400"
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                    </div>
                  );
                })}

                {/* Table Diagram Nodes */}
                {tables.map((table) => (
                  <div
                    key={table.id}
                    style={{ left: table.x, top: table.y, width: NODE_WIDTH }}
                    className="absolute z-20 rounded-lg border border-zinc-700/80 bg-zinc-900/95 shadow-lg [html.light_&]:border-slate-300 [html.light_&]:bg-white"
                  >
                    {/* Table Title Header (Draggable) */}
                    <div
                      onMouseDown={(e) => {
                        if ((e.target as HTMLElement).closest('input, button')) return;
                        dragRef.current = {
                          tableId: table.id,
                          startClientX: e.clientX,
                          startClientY: e.clientY,
                          originX: table.x,
                          originY: table.y,
                        };
                      }}
                      style={{ height: HEADER_HEIGHT }}
                      className="flex cursor-grab items-center justify-between gap-1.5 rounded-t-lg border-b border-zinc-800 bg-indigo-600/20 px-2.5 active:cursor-grabbing [html.light_&]:border-slate-200 [html.light_&]:bg-indigo-50"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-1.5">
                        <GripVertical className="h-3.5 w-3.5 shrink-0 text-zinc-400 [html.light_&]:text-slate-500" />
                        <input
                          type="text"
                          value={table.name}
                          onChange={(e) =>
                            setTables((prev) =>
                              prev.map((t) => (t.id === table.id ? { ...t, name: e.target.value } : t))
                            )
                          }
                          className="min-w-0 flex-1 bg-transparent text-xs font-bold text-zinc-100 focus:outline-none [html.light_&]:text-slate-900"
                        />
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => addColumn(table.id)}
                          title="Add field"
                          className="rounded border border-zinc-700/70 bg-zinc-900/80 px-1.5 py-0.5 text-[10px] font-medium text-zinc-200 hover:bg-zinc-800 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-700"
                        >
                          + Col
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setTables((prev) => prev.filter((t) => t.id !== table.id));
                            setRelations((prev) =>
                              prev.filter((r) => r.fromTableId !== table.id && r.toTableId !== table.id)
                            );
                          }}
                          title="Delete table"
                          className="rounded p-1 text-zinc-400 hover:text-rose-400"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>

                    {/* Table Fields List */}
                    <div className="py-1.5">
                      {table.columns.map((col) => {
                        const isSource =
                          pendingSource?.tableId === table.id && pendingSource?.columnId === col.id;
                        const isFk = fkColumnIds.has(col.id);
                        const isSelected =
                          editingCol?.tableId === table.id && editingCol?.columnId === col.id;

                        return (
                          <div
                            key={col.id}
                            style={{ height: ROW_HEIGHT }}
                            onClick={() => setEditingCol({ tableId: table.id, columnId: col.id })}
                            className={`group relative flex items-center justify-between gap-1.5 px-3 text-xs transition ${
                              isSelected
                                ? 'bg-indigo-500/15 [html.light_&]:bg-indigo-50'
                                : 'hover:bg-zinc-800/60 [html.light_&]:hover:bg-slate-50'
                            }`}
                          >
                            {/* Left Connector Port */}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handlePortClick(table.id, col.id);
                              }}
                              title="Connect field"
                              className={`absolute -left-1.5 top-1/2 h-3 w-3 -translate-y-1/2 rounded-full border-2 transition ${
                                isSource
                                  ? 'scale-125 border-sky-300 bg-sky-500'
                                  : 'border-indigo-400 bg-zinc-950 opacity-80 hover:scale-125 hover:bg-indigo-500 group-hover:opacity-100 [html.light_&]:bg-white'
                              }`}
                            />

                            <div className="flex min-w-0 flex-1 items-center gap-1.5 pl-1">
                              {col.primaryKey ? (
                                <KeyRound className="h-3 w-3 shrink-0 text-amber-400" />
                              ) : isFk ? (
                                <Link2 className="h-3 w-3 shrink-0 text-indigo-400" />
                              ) : (
                                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-zinc-600 [html.light_&]:bg-slate-400" />
                              )}
                              <span className="truncate font-mono text-[11px] font-medium text-zinc-100 [html.light_&]:text-slate-900">
                                {col.name}
                              </span>
                            </div>

                            <div className="flex items-center gap-1 pr-1">
                              <span className="font-mono text-[10px] text-zinc-400 [html.light_&]:text-slate-500">
                                {col.type}
                              </span>
                              {!col.nullable && !col.primaryKey && (
                                <span className="rounded bg-zinc-800 px-1 text-[9px] text-zinc-400 [html.light_&]:bg-slate-100 [html.light_&]:text-slate-600">
                                  NN
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setTables((prev) =>
                                    prev.map((t) =>
                                      t.id === table.id
                                        ? { ...t, columns: t.columns.filter((c) => c.id !== col.id) }
                                        : t
                                    )
                                  );
                                }}
                                title="Remove field"
                                className="hidden rounded p-0.5 text-zinc-500 hover:text-rose-400 group-hover:block"
                              >
                                <Trash2 className="h-2.5 w-2.5" />
                              </button>
                            </div>

                            {/* Right Connector Port */}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handlePortClick(table.id, col.id);
                              }}
                              title="Connect field"
                              className={`absolute -right-1.5 top-1/2 h-3 w-3 -translate-y-1/2 rounded-full border-2 transition ${
                                isSource
                                  ? 'scale-125 border-sky-300 bg-sky-500'
                                  : 'border-indigo-400 bg-zinc-950 opacity-80 hover:scale-125 hover:bg-indigo-500 group-hover:opacity-100 [html.light_&]:bg-white'
                              }`}
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Optional Indexes & Views Drawer */}
            {(indexes.length > 0 || views.length > 0) && (
              <div className="max-h-36 overflow-y-auto border-t border-zinc-800 bg-zinc-900/50 px-3 py-2 text-xs [html.light_&]:border-slate-200 [html.light_&]:bg-white">
                <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                  Indexes & Views ({indexes.length + views.length})
                </div>
                <div className="space-y-1">
                  {indexes.map((idx) => (
                    <div key={idx.id} className="flex items-center gap-2">
                      <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300 [html.light_&]:text-amber-700">
                        INDEX
                      </span>
                      <input
                        type="text"
                        value={idx.name}
                        onChange={(e) =>
                          setIndexes((prev) => prev.map((x) => (x.id === idx.id ? { ...x, name: e.target.value } : x)))
                        }
                        className="w-36 rounded border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 font-mono text-[11px] [html.light_&]:border-slate-300 [html.light_&]:bg-white"
                      />
                      <span className="text-zinc-500">on</span>
                      <input
                        type="text"
                        value={idx.tableName}
                        onChange={(e) =>
                          setIndexes((prev) => prev.map((x) => (x.id === idx.id ? { ...x, tableName: e.target.value } : x)))
                        }
                        className="w-24 rounded border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 font-mono text-[11px] [html.light_&]:border-slate-300 [html.light_&]:bg-white"
                      />
                      <input
                        type="text"
                        value={idx.columns.join(', ')}
                        onChange={(e) =>
                          setIndexes((prev) =>
                            prev.map((x) =>
                              x.id === idx.id ? { ...x, columns: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) } : x
                            )
                          )
                        }
                        placeholder="col1, col2"
                        className="flex-1 rounded border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 font-mono text-[11px] [html.light_&]:border-slate-300 [html.light_&]:bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => setIndexes((prev) => prev.filter((x) => x.id !== idx.id))}
                        className="text-zinc-500 hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                  {views.map((v) => (
                    <div key={v.id} className="flex items-center gap-2">
                      <span className="rounded bg-purple-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-purple-300 [html.light_&]:text-purple-700">
                        VIEW
                      </span>
                      <input
                        type="text"
                        value={v.name}
                        onChange={(e) =>
                          setViews((prev) => prev.map((x) => (x.id === v.id ? { ...x, name: e.target.value } : x)))
                        }
                        className="w-36 rounded border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 font-mono text-[11px] [html.light_&]:border-slate-300 [html.light_&]:bg-white"
                      />
                      <input
                        type="text"
                        value={v.query}
                        onChange={(e) =>
                          setViews((prev) => prev.map((x) => (x.id === v.id ? { ...x, query: e.target.value } : x)))
                        }
                        className="flex-1 rounded border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 font-mono text-[11px] [html.light_&]:border-slate-300 [html.light_&]:bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => setViews((prev) => prev.filter((x) => x.id !== v.id))}
                        className="text-zinc-500 hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        }
        right={
          <div className="flex flex-1 flex-col overflow-hidden bg-zinc-950 p-3 [html.light_&]:bg-white">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setOutputTab('ddl')}
                  className={`rounded px-2.5 py-1 text-xs font-medium ${
                    outputTab === 'ddl'
                      ? 'bg-indigo-600 text-white'
                      : 'bg-zinc-900 text-zinc-400 [html.light_&]:bg-slate-100 [html.light_&]:text-slate-600'
                  }`}
                >
                  DDL (CREATE TABLE)
                </button>
                <button
                  type="button"
                  onClick={() => setOutputTab('queries')}
                  className={`rounded px-2.5 py-1 text-xs font-medium ${
                    outputTab === 'queries'
                      ? 'bg-indigo-600 text-white'
                      : 'bg-zinc-900 text-zinc-400 [html.light_&]:bg-slate-100 [html.light_&]:text-slate-600'
                  }`}
                >
                  JOIN & CRUD Queries
                </button>
                <button
                  type="button"
                  onClick={() => setOutputTab('mermaid')}
                  className={`rounded px-2.5 py-1 text-xs font-medium ${
                    outputTab === 'mermaid'
                      ? 'bg-indigo-600 text-white'
                      : 'bg-zinc-900 text-zinc-400 [html.light_&]:bg-slate-100 [html.light_&]:text-slate-600'
                  }`}
                >
                  Mermaid ER
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void copy(activeOutput, { toastMessage: 'Copied script' })}
                  className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-800 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-700"
                >
                  <Copy className="h-3.5 w-3.5" /> Copy
                </button>
                <button
                  type="button"
                  onClick={handleDownloadScript}
                  className="flex items-center gap-1 rounded border border-indigo-500/40 bg-indigo-500/15 px-2.5 py-1 text-xs font-medium text-indigo-300 hover:bg-indigo-500/25 [html.light_&]:border-indigo-300 [html.light_&]:bg-indigo-50 [html.light_&]:text-indigo-700"
                >
                  <Download className="h-3.5 w-3.5" /> Save Script
                </button>
              </div>
            </div>
            {outputTab === 'ddl' ? (
              <textarea
                value={isEditingDdl ? ddlDraft : ddlSql}
                onFocus={() => {
                  setDdlDraft(ddlSql);
                  setIsEditingDdl(true);
                }}
                onBlur={() => {
                  setIsEditingDdl(false);
                  setDdlSyncState('synced');
                }}
                onChange={(e) => handleDdlChange(e.target.value)}
                spellCheck={false}
                placeholder="Write or paste CREATE TABLE SQL here to generate tables automatically..."
                className="flex-1 resize-none overflow-auto rounded-lg border border-zinc-800 bg-zinc-900/70 p-3 font-mono text-xs leading-relaxed text-emerald-300 focus:border-indigo-500 focus:outline-none [html.light_&]:border-slate-200 [html.light_&]:bg-slate-50 [html.light_&]:text-slate-800"
              />
            ) : (
              <pre className="flex-1 overflow-auto rounded-lg border border-zinc-800 bg-zinc-900/70 p-3 font-mono text-xs text-emerald-300 [html.light_&]:border-slate-200 [html.light_&]:bg-slate-50 [html.light_&]:text-slate-800">
                {activeOutput}
              </pre>
            )}
            <div className="mt-2 flex items-center justify-between text-[11px] text-zinc-500">
              <span className="flex items-center gap-1.5">
                <Code2 className="h-3.5 w-3.5" />
                {tables.length} tables · {relations.length} connections · {dialect.toUpperCase()}
                {outputTab === 'ddl' && (
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                      ddlSyncState === 'synced'
                        ? 'bg-emerald-500/15 text-emerald-400 [html.light_&]:text-emerald-700'
                        : 'bg-amber-500/15 text-amber-400 [html.light_&]:text-amber-700'
                    }`}
                  >
                    {ddlSyncState === 'synced' ? 'Live SQL → Diagram Sync' : 'Typing SQL...'}
                  </span>
                )}
              </span>
              <span>Edit DDL to auto-create tables · Drag headers · Click dots to connect</span>
            </div>
          </div>
        }
      />
      </div>
    </div>
  );
}
