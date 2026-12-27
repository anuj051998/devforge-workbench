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
  | 'enum';

export interface FakeFieldSpec {
  name: string;
  type: FakeFieldType;
  options?: string;
}

export interface FakeGeneratePayload {
  fields: FakeFieldSpec[];
  count: number;
  format: 'json' | 'csv' | 'sql';
  tableName?: string;
}

function generateFieldValue(spec: FakeFieldSpec): unknown {
  switch (spec.type) {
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
        row[f.name.trim()] = generateFieldValue(f);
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
