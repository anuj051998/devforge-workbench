export type CodeToJsonLang = 'auto' | 'ts' | 'csharp' | 'python' | 'go' | 'java' | 'sql';

interface FieldDef {
  name: string;
  type: string;
  isArray?: boolean;
}

interface TypeDef {
  name: string;
  fields: FieldDef[];
}

function detectLanguage(code: string): Exclude<CodeToJsonLang, 'auto'> {
  if (/\bCREATE\s+TABLE\b/i.test(code)) return 'sql';
  if (/\btype\s+\w+\s+struct\s*\{/.test(code)) return 'go';
  if (/\bclass\s+\w+\s*\(\s*BaseModel\s*\)/.test(code) || /^\s*from\s+pydantic\s+import/m.test(code)) {
    return 'python';
  }
  if (/\b(public|private|internal)?\s*(sealed\s+)?(class|record)\s+\w+\s*(\{|extends|implements|\()/.test(code)) {
    if (/\b(get;\s*set;|get;\s*init;|\[JsonProperty|string\s+\w+\s*\{)/.test(code)) return 'csharp';
    if (/\b(private|public)\s+\w+(?:<\w+>)?\s+\w+;/.test(code)) return 'java';
    return 'csharp';
  }
  return 'ts';
}

function sampleForPrimitive(rawType: string, fieldName: string): unknown {
  const t = rawType.trim().replace(/\?$/, '').toLowerCase();
  const fn = fieldName.toLowerCase();

  if (t === 'string' || t === 'str' || t === 'text' || t.startsWith('varchar') || t.startsWith('nvarchar') || t === 'char') {
    if (fn.includes('email')) return 'user@example.com';
    if (fn.includes('url') || fn.includes('uri')) return 'https://example.com';
    if (fn.includes('id') || fn.includes('uuid') || fn.includes('guid')) return '00000000-0000-0000-0000-000000000001';
    if (fn.includes('date') || fn.includes('time') || fn.endsWith('at')) return '2026-01-01T00:00:00Z';
    if (fn.includes('name')) return 'Sample Name';
    return 'string';
  }
  if (t === 'guid' || t === 'uuid') return '00000000-0000-0000-0000-000000000001';
  if (t === 'datetime' || t === 'datetimeoffset' || t === 'date' || t === 'timestamp' || t === 'timestamptz' || t === 'time.time') {
    return '2026-01-01T00:00:00Z';
  }
  if (t === 'boolean' || t === 'bool' || t === 'bit') return true;
  if (
    t === 'number' ||
    t === 'int' ||
    t === 'int32' ||
    t === 'int64' ||
    t === 'long' ||
    t === 'short' ||
    t === 'byte' ||
    t === 'integer' ||
    t === 'bigint' ||
    t === 'smallint' ||
    t === 'serial'
  ) {
    return 0;
  }
  if (t === 'float' || t === 'float32' || t === 'float64' || t === 'double' || t === 'decimal' || t === 'numeric' || t === 'real') {
    return 0.0;
  }
  if (t === 'any' || t === 'unknown' || t === 'object' || t === 'interface{}') return {};
  return null;
}

function parseTypeScript(code: string): TypeDef[] {
  const defs: TypeDef[] = [];
  const blockRe = /(?:export\s+)?(?:interface|type)\s+(\w+)\s*(?:=\s*)?\{([^}]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = blockRe.exec(code)) !== null) {
    const fields: FieldDef[] = [];
    for (const rawLine of m[2].split(/\r?\n|;/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('//') || line.startsWith('/*') || line.startsWith('*')) continue;
      const fm = line.match(/^(?:readonly\s+)?["']?([\w$-]+)["']?\??\s*:\s*(.+?)\s*,?$/);
      if (!fm) continue;
      let type = fm[2].trim();
      let isArray = false;
      if (type.endsWith('[]')) {
        isArray = true;
        type = type.slice(0, -2).trim();
      } else if (/^Array<(.+)>$/i.test(type)) {
        isArray = true;
        type = type.replace(/^Array<(.+)>$/i, '$1').trim();
      }
      type = type.split('|')[0].trim();
      fields.push({ name: fm[1], type, isArray });
    }
    defs.push({ name: m[1], fields });
  }
  return defs;
}

function parseCSharp(code: string): TypeDef[] {
  const defs: TypeDef[] = [];
  const blockRe = /(?:public|internal|private)?\s*(?:sealed\s+)?(?:partial\s+)?(?:class|record|struct)\s+(\w+)\s*(?:\(([^)]*)\)|\{([\s\S]*?)\n\})/g;
  let m: RegExpExecArray | null;
  while ((m = blockRe.exec(code)) !== null) {
    const fields: FieldDef[] = [];
    const body = m[2] ?? m[3] ?? '';
    let pendingJsonName: string | null = null;
    for (const rawLine of body.split(/\r?\n|,(?![^<>]*>)/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('//')) continue;
      const attrMatch = line.match(/\[JsonProperty(?:Name)?\(\s*"([^"]+)"\s*\)\]/);
      if (attrMatch) {
        pendingJsonName = attrMatch[1];
        continue;
      }
      if (line.startsWith('[')) continue;
      const propMatch = line.match(/^(?:public|private|internal|protected)?\s*(?:required\s+)?([^\s=]+)\s+(\w+)\s*(?:\{|;|=|$)/);
      if (!propMatch) continue;
      let type = propMatch[1].replace(/\?$/, '');
      let isArray = false;
      if (type.endsWith('[]')) {
        isArray = true;
        type = type.slice(0, -2);
      } else if (/^(?:List|IList|IEnumerable|IReadOnlyList|ICollection)<(.+)>$/.test(type)) {
        isArray = true;
        type = type.replace(/^(?:List|IList|IEnumerable|IReadOnlyList|ICollection)<(.+)>$/, '$1');
      }
      fields.push({ name: pendingJsonName ?? propMatch[2], type, isArray });
      pendingJsonName = null;
    }
    defs.push({ name: m[1], fields });
  }
  return defs;
}

function parsePython(code: string): TypeDef[] {
  const defs: TypeDef[] = [];
  const lines = code.split(/\r?\n/);
  let current: TypeDef | null = null;
  for (const raw of lines) {
    const cls = raw.match(/^class\s+(\w+)\s*(?:\([^)]*\))?\s*:/);
    if (cls) {
      current = { name: cls[1], fields: [] };
      defs.push(current);
      continue;
    }
    if (current && /^\s+\w+\s*:/.test(raw)) {
      const fm = raw.trim().match(/^(\w+)\s*:\s*([^=]+?)(?:\s*=.*)?$/);
      if (fm) {
        let type = fm[2].trim();
        type = type.replace(/^Optional\[(.+)\]$/, '$1').trim();
        let isArray = false;
        if (/^(?:List|list)\[(.+)\]$/.test(type)) {
          isArray = true;
          type = type.replace(/^(?:List|list)\[(.+)\]$/, '$1').trim();
        }
        current.fields.push({ name: fm[1], type, isArray });
      }
    } else if (raw.trim() && !/^\s/.test(raw)) {
      current = null;
    }
  }
  return defs;
}

function parseGo(code: string): TypeDef[] {
  const defs: TypeDef[] = [];
  const blockRe = /type\s+(\w+)\s+struct\s*\{([^}]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = blockRe.exec(code)) !== null) {
    const fields: FieldDef[] = [];
    for (const rawLine of m[2].split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('//')) continue;
      const fm = line.match(/^(\w+)\s+(\S+)(?:\s+`([^`]*)`)?/);
      if (!fm) continue;
      let type = fm[2].replace(/^\*/, '');
      let isArray = false;
      if (type.startsWith('[]')) {
        isArray = true;
        type = type.slice(2);
      }
      const tag = fm[3]?.match(/json:"([^",]+)/);
      const name = tag && tag[1] !== '-' ? tag[1] : fm[1];
      fields.push({ name, type, isArray });
    }
    defs.push({ name: m[1], fields });
  }
  return defs;
}

function parseJava(code: string): TypeDef[] {
  const defs: TypeDef[] = [];
  const blockRe = /(?:public\s+)?(?:static\s+)?class\s+(\w+)\s*\{([^}]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = blockRe.exec(code)) !== null) {
    const fields: FieldDef[] = [];
    for (const rawLine of m[2].split(/\r?\n|;/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('//') || line.startsWith('@')) continue;
      const fm = line.match(/^(?:private|public|protected)?\s*([^\s]+)\s+(\w+)\s*$/);
      if (!fm) continue;
      let type = fm[1];
      let isArray = false;
      if (type.endsWith('[]')) {
        isArray = true;
        type = type.slice(0, -2);
      } else if (/^List<(.+)>$/.test(type)) {
        isArray = true;
        type = type.replace(/^List<(.+)>$/, '$1');
      }
      fields.push({ name: fm[2], type, isArray });
    }
    defs.push({ name: m[1], fields });
  }
  return defs;
}

function parseSql(code: string): TypeDef[] {
  const defs: TypeDef[] = [];
  const tableRe = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?[`"[]?(\w+)[`"\]]?\s*\(([\s\S]*?)\)\s*;/gi;
  let m: RegExpExecArray | null;
  while ((m = tableRe.exec(code)) !== null) {
    const fields: FieldDef[] = [];
    for (const rawLine of m[2].split(/,\s*\r?\n|,(?![^(]*\))/)) {
      const line = rawLine.trim();
      if (!line || /^(PRIMARY|FOREIGN|UNIQUE|CONSTRAINT|KEY|INDEX)\b/i.test(line)) continue;
      const fm = line.match(/^[`"[]?(\w+)[`"\]]?\s+([A-Za-z0-9_()]+)/);
      if (!fm) continue;
      fields.push({ name: fm[1], type: fm[2] });
    }
    defs.push({ name: m[1], fields });
  }
  return defs;
}

function buildObject(
  typeName: string,
  map: Map<string, TypeDef>,
  depth = 0
): Record<string, unknown> {
  if (depth > 6) return {};
  const def = map.get(typeName);
  if (!def) return {};
  const out: Record<string, unknown> = {};
  for (const field of def.fields) {
    const nested = map.get(field.type);
    const val = nested
      ? buildObject(field.type, map, depth + 1)
      : sampleForPrimitive(field.type, field.name);
    out[field.name] = field.isArray ? [val] : val;
  }
  return out;
}

export function convertCodeToJson(
  code: string,
  lang: CodeToJsonLang = 'auto'
): { json: string; detectedLang: Exclude<CodeToJsonLang, 'auto'>; error: string | null } {
  const trimmed = code.trim();
  const detectedLang = lang === 'auto' ? detectLanguage(trimmed) : lang;
  if (!trimmed) {
    return { json: '', detectedLang, error: 'Paste TypeScript, C#, Python, Go, Java, or SQL code to convert.' };
  }

  let defs: TypeDef[] = [];
  if (detectedLang === 'ts') defs = parseTypeScript(trimmed);
  else if (detectedLang === 'csharp') defs = parseCSharp(trimmed);
  else if (detectedLang === 'python') defs = parsePython(trimmed);
  else if (detectedLang === 'go') defs = parseGo(trimmed);
  else if (detectedLang === 'java') defs = parseJava(trimmed);
  else if (detectedLang === 'sql') defs = parseSql(trimmed);

  if (defs.length === 0) {
    return {
      json: '',
      detectedLang,
      error: `Could not parse any ${detectedLang.toUpperCase()} type/class/struct/table definitions.`,
    };
  }

  const map = new Map<string, TypeDef>();
  for (const d of defs) map.set(d.name, d);

  // Pick root type: prefer RootObject or first non-leaf or first defined type
  const root =
    map.get('RootObject') ??
    defs.find((d) => d.fields.some((f) => map.has(f.type))) ??
    defs[0];

  const obj = buildObject(root.name, map);
  return {
    json: JSON.stringify(obj, null, 2),
    detectedLang,
    error: null,
  };
}
