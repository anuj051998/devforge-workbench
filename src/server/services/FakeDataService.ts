import { faker } from '@faker-js/faker';
import { toolHistoryService } from './ToolHistoryService.js';

export type FakeFieldType =
  | 'uuid'
  | 'fullName'
  | 'email'
  | 'phone'
  | 'company'
  | 'country'
  | 'city'
  | 'ipv4'
  | 'url'
  | 'price'
  | 'integer'
  | 'boolean'
  | 'date'
  | 'paragraph'
  | 'enum'
  | 'default'
  | 'increment';

export interface FakeFieldSpec {
  name: string;
  type: FakeFieldType;
  options?: string;
  defaultValue?: string;
  incrementStart?: number;
  incrementStep?: number;
  incrementPrefix?: string;
}

export interface FakeGeneratePayload {
  fields: FakeFieldSpec[];
  count: number;
  format: 'json' | 'csv' | 'sql';
  tableName?: string;
}

function parseScalarDefault(raw: string): unknown {
  const t = raw.trim();
  if (t === 'true') return true;
  if (t === 'false') return false;
  if (t === 'null') return null;
  if (t !== '' && !Number.isNaN(Number(t))) return Number(t);
  return raw;
}

function generateFieldValue(spec: FakeFieldSpec, rowIndex: number): unknown {
  switch (spec.type) {
    case 'default':
      return parseScalarDefault(spec.defaultValue ?? '');
    case 'increment': {
      const start = Number.isFinite(spec.incrementStart) ? Number(spec.incrementStart) : 1;
      const step = Number.isFinite(spec.incrementStep) ? Number(spec.incrementStep) : 1;
      const val = start + rowIndex * step;
      return spec.incrementPrefix?.trim() ? `${spec.incrementPrefix.trim()}${val}` : val;
    }
    case 'uuid':
      return faker.string.uuid();
    case 'fullName':
      return faker.person.fullName();
    case 'email':
      return faker.internet.email();
    case 'phone':
      return faker.phone.number();
    case 'company':
      return faker.company.name();
    case 'country':
      return faker.location.country();
    case 'city':
      return faker.location.city();
    case 'ipv4':
      return faker.internet.ipv4();
    case 'url':
      return faker.internet.url();
    case 'price':
      return Number(faker.commerce.price({ min: 5, max: 999, dec: 2 }));
    case 'integer':
      return faker.number.int({ min: 1, max: 10000 });
    case 'boolean':
      return faker.datatype.boolean();
    case 'date':
      return faker.date.recent({ days: 30 }).toISOString();
    case 'paragraph':
      return faker.lorem.sentence();
    case 'enum': {
      const choices = (spec.options || 'active,pending,inactive')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      return faker.helpers.arrayElement(choices.length > 0 ? choices : ['active']);
    }
    default:
      return faker.lorem.word();
  }
}

export class FakeDataService {
  async generate(payload: FakeGeneratePayload) {
    const count = Math.max(1, Math.min(500, Math.floor(payload.count || 10)));
    const fields = payload.fields.filter((f) => f.name.trim());
    const rows: Array<Record<string, unknown>> = [];

    for (let i = 0; i < count; i++) {
      const row: Record<string, unknown> = {};
      for (const f of fields) {
        row[f.name.trim()] = generateFieldValue(f, i);
      }
      rows.push(row);
    }

    let output = '';
    if (payload.format === 'csv') {
      const headers = fields.map((f) => f.name.trim());
      const lines = [
        headers.join(','),
        ...rows.map((r) =>
          headers
            .map((h) => `"${String(r[h] ?? '').replace(/"/g, '""')}"`)
            .join(',')
        ),
      ];
      output = lines.join('\n');
    } else if (payload.format === 'sql') {
      const table = payload.tableName?.trim() || 'seed_records';
      const headers = fields.map((f) => f.name.trim());
      const cols = headers.map((h) => `"${h.replace(/"/g, '""')}"`).join(', ');
      output = rows
        .map((r) => {
          const vals = headers
            .map((h) => {
              const v = r[h];
              if (v === null || v === undefined) return 'NULL';
              if (typeof v === 'number' || typeof v === 'boolean') return String(v);
              return `'${String(v).replace(/'/g, "''")}'`;
            })
            .join(', ');
          return `INSERT INTO ${table} (${cols}) VALUES (${vals});`;
        })
        .join('\n');
    } else {
      output = JSON.stringify(rows, null, 2);
    }

    const result = { count: rows.length, format: payload.format, output };
    void toolHistoryService.record(
      'fake-data',
      `${count} ${payload.format.toUpperCase()} rows (${fields.length} fields)`,
      payload,
      result
    );
    return result;
  }
}

export const fakeDataService = new FakeDataService();
