import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';

export interface DataTableColumn<T> {
  id: string;
  header: ReactNode;
  accessor?: (row: T) => string | number | boolean | null | undefined;
  cell: (row: T, index: number) => ReactNode;
  sortable?: boolean;
  align?: 'left' | 'center' | 'right';
  headerClassName?: string;
  cellClassName?: string;
}

export interface DataTableProps<T> {
  data: T[];
  columns: DataTableColumn<T>[];
  getRowKey?: (row: T, index: number) => string | number;
  onRowClick?: (row: T, index: number) => void;
  getRowClassName?: (row: T, index: number) => string;
  searchable?: boolean;
  searchPlaceholder?: string;
  defaultPageSize?: number;
  pageSizeOptions?: number[];
  emptyMessage?: ReactNode;
  maxHeightClassName?: string;
  className?: string;
  toolbarRight?: ReactNode;
  compact?: boolean;
}

type SortDir = 'asc' | 'desc' | null;

export function DataTable<T>({
  data,
  columns,
  getRowKey,
  onRowClick,
  getRowClassName,
  searchable = true,
  searchPlaceholder = 'Filter rows...',
  defaultPageSize = 50,
  pageSizeOptions = [25, 50, 100, 250],
  emptyMessage = 'No rows to display.',
  maxHeightClassName = '',
  className = '',
  toolbarRight,
  compact = false,
}: DataTableProps<T>) {
  const [search, setSearch] = useState('');
  const [sortColId, setSortColId] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<SortDir>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(defaultPageSize);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return data;
    return data.filter((row) =>
      columns.some((col) => {
        if (!col.accessor) return false;
        const val = col.accessor(row);
        if (val === null || val === undefined) return false;
        return String(val).toLowerCase().includes(q);
      })
    );
  }, [data, columns, search]);

  const sorted = useMemo(() => {
    if (!sortColId || !sortDir) return filtered;
    const col = columns.find((c) => c.id === sortColId);
    if (!col?.accessor) return filtered;
    const getVal = col.accessor;
    return [...filtered].sort((a, b) => {
      const va = getVal(a);
      const vb = getVal(b);
      if (va === vb) return 0;
      if (va === null || va === undefined) return 1;
      if (vb === null || vb === undefined) return -1;
      if (typeof va === 'number' && typeof vb === 'number') {
        return sortDir === 'asc' ? va - vb : vb - va;
      }
      const sa = String(va).toLowerCase();
      const sb = String(vb).toLowerCase();
      return sortDir === 'asc' ? sa.localeCompare(sb) : sb.localeCompare(sa);
    });
  }, [filtered, columns, sortColId, sortDir]);

  const totalPages = pageSize <= 0 ? 1 : Math.max(1, Math.ceil(sorted.length / pageSize));
  const safePage = Math.min(page, totalPages);

  useEffect(() => {
    setPage(1);
  }, [search, pageSize, data.length]);

  const pagedRows = useMemo(() => {
    if (pageSize <= 0) return sorted;
    const start = (safePage - 1) * pageSize;
    return sorted.slice(start, start + pageSize);
  }, [sorted, safePage, pageSize]);

  const toggleSort = (col: DataTableColumn<T>) => {
    if (col.sortable === false || !col.accessor) return;
    if (sortColId !== col.id) {
      setSortColId(col.id);
      setSortDir('asc');
    } else if (sortDir === 'asc') {
      setSortDir('desc');
    } else {
      setSortColId(null);
      setSortDir(null);
    }
  };

  const cellPad = compact ? 'px-2.5 py-1.5' : 'px-3 py-2';
  const startRow = sorted.length === 0 ? 0 : pageSize <= 0 ? 1 : (safePage - 1) * pageSize + 1;
  const endRow = pageSize <= 0 ? sorted.length : Math.min(safePage * pageSize, sorted.length);

  return (
    <div
      className={`flex flex-col overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900/40 [html.light_&]:border-slate-200 [html.light_&]:bg-white ${className}`}
    >
      {(searchable || toolbarRight) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900/60 px-3 py-1.5 [html.light_&]:border-slate-200 [html.light_&]:bg-slate-50">
          {searchable ? (
            <div className="relative">
              <Search className="pointer-events-none absolute left-2 top-1.5 h-3.5 w-3.5 text-zinc-500" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={searchPlaceholder}
                className="w-52 rounded border border-zinc-800 bg-zinc-950 py-1 pl-7 pr-2 text-xs text-zinc-200 placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-800"
              />
            </div>
          ) : (
            <div />
          )}
          <div className="flex items-center gap-2 text-[11px] text-zinc-400 [html.light_&]:text-slate-600">
            {toolbarRight}
            <span className="font-mono">
              {sorted.length} {sorted.length === 1 ? 'row' : 'rows'}
            </span>
          </div>
        </div>
      )}

      <div className={`overflow-auto ${maxHeightClassName}`}>
        <table className="w-full border-collapse text-left text-xs">
          <thead className="sticky top-0 z-10 border-b border-zinc-800 bg-zinc-900/95 text-[11px] uppercase tracking-wider text-zinc-400 backdrop-blur [html.light_&]:border-slate-200 [html.light_&]:bg-slate-100/95 [html.light_&]:text-slate-600">
            <tr>
              {columns.map((col) => {
                const isSortable = col.sortable !== false && Boolean(col.accessor);
                const isActive = sortColId === col.id && sortDir !== null;
                const alignCls =
                  col.align === 'right'
                    ? 'text-right'
                    : col.align === 'center'
                      ? 'text-center'
                      : 'text-left';

                return (
                  <th
                    key={col.id}
                    onClick={() => isSortable && toggleSort(col)}
                    className={`${cellPad} font-semibold ${alignCls} ${
                      isSortable ? 'cursor-pointer select-none hover:text-zinc-200 [html.light_&]:hover:text-slate-900' : ''
                    } ${col.headerClassName ?? ''}`}
                  >
                    <span
                      className={`inline-flex items-center gap-1 ${
                        col.align === 'right' ? 'flex-row-reverse' : ''
                      }`}
                    >
                      <span>{col.header}</span>
                      {isSortable &&
                        (isActive ? (
                          sortDir === 'asc' ? (
                            <ArrowUp className="h-3 w-3 text-indigo-400" />
                          ) : (
                            <ArrowDown className="h-3 w-3 text-indigo-400" />
                          )
                        ) : (
                          <ArrowUpDown className="h-3 w-3 opacity-35" />
                        ))}
                    </span>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/60 [html.light_&]:divide-slate-200/80">
            {pagedRows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-4 py-8 text-center text-xs text-zinc-500">
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              pagedRows.map((row, idx) => {
                const absIndex = pageSize <= 0 ? idx : (safePage - 1) * pageSize + idx;
                const key = getRowKey ? getRowKey(row, absIndex) : absIndex;
                return (
                  <tr
                    key={key}
                    onClick={() => onRowClick?.(row, absIndex)}
                    className={`transition-colors hover:bg-zinc-900/60 [html.light_&]:hover:bg-slate-50 ${
                      onRowClick ? 'cursor-pointer' : ''
                    } ${getRowClassName ? getRowClassName(row, absIndex) : ''}`}
                  >
                    {columns.map((col) => {
                      const alignCls =
                        col.align === 'right'
                          ? 'text-right'
                          : col.align === 'center'
                            ? 'text-center'
                            : 'text-left';
                      return (
                        <td
                          key={col.id}
                          className={`${cellPad} ${alignCls} text-zinc-200 [html.light_&]:text-slate-800 ${
                            col.cellClassName ?? ''
                          }`}
                        >
                          {col.cell(row, absIndex)}
                        </td>
                      );
                    })}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Bar */}
      {(sorted.length > pageSizeOptions[0] || pageSize > 0) && sorted.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800 bg-zinc-900/40 px-3 py-1.5 text-[11px] text-zinc-400 [html.light_&]:border-slate-200 [html.light_&]:bg-slate-50 [html.light_&]:text-slate-600">
          <div className="flex items-center gap-2">
            <span>
              Showing <strong className="text-zinc-200 [html.light_&]:text-slate-800">{startRow}</strong>–
              <strong className="text-zinc-200 [html.light_&]:text-slate-800">{endRow}</strong> of{' '}
              <strong className="text-zinc-200 [html.light_&]:text-slate-800">{sorted.length}</strong>
            </span>
            <select
              value={pageSize}
              onChange={(e) => setPageSize(Number(e.target.value))}
              aria-label="Rows per page"
              className="rounded border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 text-[11px] text-zinc-300 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-700"
            >
              {pageSizeOptions.map((sz) => (
                <option key={sz} value={sz}>
                  {sz} / page
                </option>
              ))}
              <option value={0}>All</option>
            </select>
          </div>
          {totalPages > 1 && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded border border-zinc-800 bg-zinc-950 p-1 text-zinc-300 hover:bg-zinc-800 disabled:opacity-40 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-700"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <span className="px-2 font-mono">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="rounded border border-zinc-800 bg-zinc-950 p-1 text-zinc-300 hover:bg-zinc-800 disabled:opacity-40 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-700"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
