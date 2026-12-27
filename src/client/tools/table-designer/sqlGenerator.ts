export interface TableColumnDef {
  id: string;
  name: string;
  type: string;
  primaryKey: boolean;
  nullable: boolean;
  unique: boolean;
  defaultValue?: string;
}

export interface TableDef {
  id: string;
  name: string;
  x: number;
  y: number;
  columns: TableColumnDef[];
}

export interface TableRelationDef {
  id: string;
  fromTableId: string;
  fromColumnId: string;
  toTableId: string;
  toColumnId: string;
  kind: '1:1' | '1:N' | 'N:M';
}

export interface TableIndexDef {
  id: string;
  name: string;
  tableName: string;
  columns: string[];
  unique: boolean;
}

export interface TableViewDef {
  id: string;
  name: string;
  query: string;
}

export type SqlDialect = 'postgres' | 'mysql' | 'sqlite' | 'mssql';

function quoteIdent(name: string, dialect: SqlDialect): string {
  if (dialect === 'mysql') return `\`${name}\``;
  if (dialect === 'mssql') return `[${name}]`;
  return `"${name}"`;
}

function paramPlaceholder(index: number, dialect: SqlDialect): string {
  if (dialect === 'postgres') return `$${index + 1}`;
  if (dialect === 'mssql') return `@p${index + 1}`;
  return '?';
}

export function generateCreateTablesSql(
  tables: TableDef[],
  relations: TableRelationDef[],
  dialect: SqlDialect,
  indexes: TableIndexDef[] = [],
  views: TableViewDef[] = []
): string {
  const tableMap = new Map(tables.map((t) => [t.id, t]));

  const tableBlocks = tables.map((table) => {
    const qTable = quoteIdent(table.name, dialect);
    const colLines = table.columns.map((col) => {
      const parts = [`  ${quoteIdent(col.name, dialect)} ${col.type}`];
      if (col.primaryKey) parts.push('PRIMARY KEY');
      if (!col.nullable && !col.primaryKey) parts.push('NOT NULL');
      if (col.unique && !col.primaryKey) parts.push('UNIQUE');
      if (col.defaultValue?.trim()) parts.push(`DEFAULT ${col.defaultValue.trim()}`);
      return parts.join(' ');
    });

    const fkLines = relations
      .filter((r) => r.fromTableId === table.id)
      .map((r) => {
        const fromCol = table.columns.find((c) => c.id === r.fromColumnId);
        const toTable = tableMap.get(r.toTableId);
        const toCol = toTable?.columns.find((c) => c.id === r.toColumnId);
        if (!fromCol || !toTable || !toCol) return null;
        return `  CONSTRAINT ${quoteIdent(`fk_${table.name}_${fromCol.name}`, dialect)} FOREIGN KEY (${quoteIdent(fromCol.name, dialect)}) REFERENCES ${quoteIdent(toTable.name, dialect)} (${quoteIdent(toCol.name, dialect)})`;
      })
      .filter((x): x is string => Boolean(x));

    const allLines = [...colLines, ...fkLines];
    return `CREATE TABLE ${qTable} (\n${allLines.join(',\n')}\n);`;
  });

  const indexBlocks = indexes
    .filter((idx) => idx.name.trim() && idx.tableName.trim() && idx.columns.length > 0)
    .map((idx) => {
      const uniq = idx.unique ? 'UNIQUE ' : '';
      const cols = idx.columns.map((c) => quoteIdent(c.trim(), dialect)).join(', ');
      return `CREATE ${uniq}INDEX ${quoteIdent(idx.name.trim(), dialect)} ON ${quoteIdent(idx.tableName.trim(), dialect)} (${cols});`;
    });

  const viewBlocks = views
    .filter((v) => v.name.trim() && v.query.trim())
    .map((v) => `CREATE VIEW ${quoteIdent(v.name.trim(), dialect)} AS\n${v.query.trim().replace(/;+$/, '')};`);

  return [...tableBlocks, ...indexBlocks, ...viewBlocks].join('\n\n');
}

export function generateJoinQueriesSql(
  tables: TableDef[],
  relations: TableRelationDef[],
  dialect: SqlDialect
): string {
  if (tables.length === 0) return '-- Add at least one table';
  const tableMap = new Map(tables.map((t) => [t.id, t]));
  const sections: string[] = [];

  if (relations.length > 0) {
    const joinQueries = relations
      .map((r) => {
        const fromT = tableMap.get(r.fromTableId);
        const toT = tableMap.get(r.toTableId);
        const fromC = fromT?.columns.find((c) => c.id === r.fromColumnId);
        const toC = toT?.columns.find((c) => c.id === r.toColumnId);
        if (!fromT || !toT || !fromC || !toC) return null;
        const fromCols = fromT.columns
          .map((c) => `a.${quoteIdent(c.name, dialect)}`)
          .join(', ');
        const toCols = toT.columns
          .map((c) => `b.${quoteIdent(c.name, dialect)} AS ${quoteIdent(`${toT.name}_${c.name}`, dialect)}`)
          .join(', ');
        const selectClause =
          dialect === 'mssql'
            ? `SELECT TOP 50 ${fromCols}${toCols ? `, ${toCols}` : ''}`
            : `SELECT ${fromCols}${toCols ? `, ${toCols}` : ''}`;
        const limitClause = dialect === 'mssql' ? '' : '\nLIMIT 50';
        return `-- ${fromT.name} (${r.kind}) ${toT.name}\n${selectClause}\nFROM ${quoteIdent(fromT.name, dialect)} a\nINNER JOIN ${quoteIdent(toT.name, dialect)} b ON a.${quoteIdent(fromC.name, dialect)} = b.${quoteIdent(toC.name, dialect)}${limitClause};`;
      })
      .filter((x): x is string => Boolean(x));
    if (joinQueries.length > 0) {
      sections.push('-- === Relationship JOIN Queries ===\n' + joinQueries.join('\n\n'));
    }
  }

  const crud = tables.map((t) => {
    const qt = quoteIdent(t.name, dialect);
    const nonPkCols = t.columns.filter((c) => !c.primaryKey);
    const colsForInsert = nonPkCols.length > 0 ? nonPkCols : t.columns;
    const insertCols = colsForInsert.map((c) => quoteIdent(c.name, dialect)).join(', ');
    const insertVals = colsForInsert.map((_, i) => paramPlaceholder(i, dialect)).join(', ');
    const pkCol = t.columns.find((c) => c.primaryKey) ?? t.columns[0];
    const pkName = pkCol ? quoteIdent(pkCol.name, dialect) : 'id';
    const selectLine =
      dialect === 'mssql'
        ? `SELECT TOP 50 * FROM ${qt};`
        : `SELECT * FROM ${qt} LIMIT 50;`;
    const updateSet =
      nonPkCols
        .map((c, i) => `${quoteIdent(c.name, dialect)} = ${paramPlaceholder(i, dialect)}`)
        .join(', ') || `${pkName} = ${paramPlaceholder(0, dialect)}`;
    const updateWhereParam = paramPlaceholder(nonPkCols.length, dialect);

    return [
      `-- ${t.name} CRUD`,
      selectLine,
      `INSERT INTO ${qt} (${insertCols}) VALUES (${insertVals});`,
      `UPDATE ${qt} SET ${updateSet} WHERE ${pkName} = ${updateWhereParam};`,
      `DELETE FROM ${qt} WHERE ${pkName} = ${paramPlaceholder(0, dialect)};`,
    ].join('\n');
  });

  sections.push('-- === Table CRUD Templates ===\n' + crud.join('\n\n'));
  return sections.join('\n\n');
}

export function generateMermaidEr(
  tables: TableDef[],
  relations: TableRelationDef[]
): string {
  const tableMap = new Map(tables.map((t) => [t.id, t]));
  const lines = ['erDiagram'];

  for (const r of relations) {
    const fromT = tableMap.get(r.fromTableId);
    const toT = tableMap.get(r.toTableId);
    if (!fromT || !toT) continue;
    const relOp =
      r.kind === '1:1' ? '||--||' : r.kind === '1:N' ? '}o--||' : '}o--o{';
    lines.push(`  ${fromT.name} ${relOp} ${toT.name} : "${r.kind}"`);
  }

  for (const t of tables) {
    lines.push(`  ${t.name} {`);
    for (const c of t.columns) {
      const cleanType = c.type.replace(/[^A-Za-z0-9_]/g, '_');
      const keyTag = c.primaryKey ? ' PK' : '';
      lines.push(`    ${cleanType} ${c.name}${keyTag}`);
    }
    lines.push('  }');
  }

  return lines.join('\n');
}

function unquoteIdent(raw: string): string {
  const s = raw.trim();
  const lastPart = s.includes('.') ? s.split('.').pop()!.trim() : s;
  return lastPart.replace(/^[`"\[]|[`"\]]$/g, '').trim();
}

function splitTopLevelCommas(body: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  let start = 0;

  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '"' && !inSingle) inDouble = !inDouble;
    else if (!inSingle && !inDouble) {
      if (ch === '(') depth++;
      else if (ch === ')' && depth > 0) depth--;
      else if (ch === ',' && depth === 0) {
        const chunk = body.slice(start, i).trim();
        if (chunk) parts.push(chunk);
        start = i + 1;
      }
    }
  }
  const tail = body.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

function extractParenBlock(text: string, openIdx: number): { content: string; endIdx: number } | null {
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  for (let i = openIdx; i < text.length; i++) {
    const ch = text[i];
    if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '"' && !inSingle) inDouble = !inDouble;
    else if (!inSingle && !inDouble) {
      if (ch === '(') depth++;
      else if (ch === ')') {
        depth--;
        if (depth === 0) {
          return { content: text.slice(openIdx + 1, i), endIdx: i };
        }
      }
    }
  }
  return null;
}

export interface ParsedDdlResult {
  tables: TableDef[];
  relations: TableRelationDef[];
  indexes: TableIndexDef[];
  views: TableViewDef[];
}

/**
 * Parses SQL DDL (`CREATE TABLE`, `CREATE INDEX`, `CREATE VIEW`, `FOREIGN KEY`)
 * into visual TableDesigner objects, preserving coordinates of existing tables.
 */
export function parseDdlSql(sql: string, existingTables: TableDef[] = []): ParsedDdlResult {
  const existingByName = new Map(existingTables.map((t) => [t.name.toLowerCase(), t]));
  const tables: TableDef[] = [];
  const pendingFks: Array<{
    fromTable: string;
    fromCol: string;
    toTable: string;
    toCol: string;
  }> = [];
  const indexes: TableIndexDef[] = [];
  const views: TableViewDef[] = [];

  // Strip line comments (-- ...)
  const cleaned = sql.replace(/--[^\n]*/g, '');

  // 1. Parse CREATE TABLE blocks
  const createTableRe = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([^\s(]+)\s*\(/gi;
  let match: RegExpExecArray | null;
  while ((match = createTableRe.exec(cleaned)) !== null) {
    const tableName = unquoteIdent(match[1]);
    const openIdx = match.index + match[0].length - 1;
    const block = extractParenBlock(cleaned, openIdx);
    if (!block) continue;

    const existing = existingByName.get(tableName.toLowerCase());
    const tableId = existing?.id ?? `t-${tableName}-${tables.length + 1}`;
    const existingColsByName = new Map(
      (existing?.columns ?? []).map((c) => [c.name.toLowerCase(), c])
    );

    const items = splitTopLevelCommas(block.content);
    const columns: TableColumnDef[] = [];
    const tablePkCols = new Set<string>();

    for (const item of items) {
      const fkMatch = item.match(
        /^(?:CONSTRAINT\s+\S+\s+)?FOREIGN\s+KEY\s*\(([^)]+)\)\s*REFERENCES\s+([^\s(]+)\s*\(([^)]+)\)/i
      );
      if (fkMatch) {
        pendingFks.push({
          fromTable: tableName,
          fromCol: unquoteIdent(fkMatch[1]),
          toTable: unquoteIdent(fkMatch[2]),
          toCol: unquoteIdent(fkMatch[3]),
        });
        continue;
      }

      const pkConstraintMatch = item.match(/^(?:CONSTRAINT\s+\S+\s+)?PRIMARY\s+KEY\s*\(([^)]+)\)/i);
      if (pkConstraintMatch) {
        for (const pkPart of pkConstraintMatch[1].split(',')) {
          tablePkCols.add(unquoteIdent(pkPart).toLowerCase());
        }
        continue;
      }

      if (/^(?:CONSTRAINT|UNIQUE|CHECK|INDEX|KEY)\b/i.test(item)) {
        continue;
      }

      // Column definition: <name> <type[(...)]> [constraints...]
      const colMatch = item.match(/^([`"\[]?[^\s`"\]]+[`"\]]?)\s+([A-Za-z0-9_]+(?:\s*\([^)]*\))?)(.*)$/i);
      if (!colMatch) continue;

      const colName = unquoteIdent(colMatch[1]);
      const colType = colMatch[2].trim().toUpperCase();
      const rest = colMatch[3] || '';

      const primaryKey = /\bPRIMARY\s+KEY\b/i.test(rest);
      const notNull = /\bNOT\s+NULL\b/i.test(rest);
      const unique = /\bUNIQUE\b/i.test(rest);
      const defMatch = rest.match(/\bDEFAULT\s+('[^']*'|"[^"]*"|[^\s,]+)/i);
      const inlineRefMatch = rest.match(/\bREFERENCES\s+([^\s(]+)\s*\(([^)]+)\)/i);
      if (inlineRefMatch) {
        pendingFks.push({
          fromTable: tableName,
          fromCol: colName,
          toTable: unquoteIdent(inlineRefMatch[1]),
          toCol: unquoteIdent(inlineRefMatch[2]),
        });
      }

      const prevCol = existingColsByName.get(colName.toLowerCase());
      columns.push({
        id: prevCol?.id ?? `${tableId}-${colName}`,
        name: colName,
        type: colType,
        primaryKey,
        nullable: primaryKey ? false : !notNull,
        unique: primaryKey ? true : unique,
        defaultValue: defMatch ? defMatch[1] : undefined,
      });
    }

    if (tablePkCols.size > 0) {
      for (const c of columns) {
        if (tablePkCols.has(c.name.toLowerCase())) {
          c.primaryKey = true;
          c.nullable = false;
        }
      }
    }

    const idx = tables.length;
    tables.push({
      id: tableId,
      name: tableName,
      x: existing?.x ?? (idx % 3) * 340 + 48,
      y: existing?.y ?? Math.floor(idx / 3) * 240 + 56,
      columns,
    });
    createTableRe.lastIndex = block.endIdx + 1;
  }

  // 2. Resolve FKs into TableRelationDef[]
  const tableByLower = new Map(tables.map((t) => [t.name.toLowerCase(), t]));
  const relations: TableRelationDef[] = [];
  for (let i = 0; i < pendingFks.length; i++) {
    const fk = pendingFks[i];
    const fromT = tableByLower.get(fk.fromTable.toLowerCase());
    const toT = tableByLower.get(fk.toTable.toLowerCase());
    const fromC = fromT?.columns.find((c) => c.name.toLowerCase() === fk.fromCol.toLowerCase());
    const toC = toT?.columns.find((c) => c.name.toLowerCase() === fk.toCol.toLowerCase());
    if (fromT && toT && fromC && toC) {
      relations.push({
        id: `rel-parsed-${i + 1}-${fromC.id}-${toC.id}`,
        fromTableId: fromT.id,
        fromColumnId: fromC.id,
        toTableId: toT.id,
        toColumnId: toC.id,
        kind: '1:N',
      });
    }
  }

  // 3. Parse CREATE [UNIQUE] INDEX
  const indexRe = /CREATE\s+(UNIQUE\s+)?INDEX\s+(?:IF\s+NOT\s+EXISTS\s+)?([^\s]+)\s+ON\s+([^\s(]+)\s*\(([^)]+)\)\s*;?/gi;
  let idxMatch: RegExpExecArray | null;
  while ((idxMatch = indexRe.exec(cleaned)) !== null) {
    indexes.push({
      id: `idx-parsed-${indexes.length + 1}`,
      name: unquoteIdent(idxMatch[2]),
      tableName: unquoteIdent(idxMatch[3]),
      columns: idxMatch[4].split(',').map((c) => unquoteIdent(c)).filter(Boolean),
      unique: Boolean(idxMatch[1]),
    });
  }

  // 4. Parse CREATE VIEW
  const viewRe = /CREATE\s+(?:OR\s+REPLACE\s+)?VIEW\s+([^\s]+)\s+AS\s+([\s\S]*?);/gi;
  let viewMatch: RegExpExecArray | null;
  while ((viewMatch = viewRe.exec(cleaned)) !== null) {
    views.push({
      id: `view-parsed-${views.length + 1}`,
      name: unquoteIdent(viewMatch[1]),
      query: viewMatch[2].trim(),
    });
  }

  return { tables, relations, indexes, views };
}
