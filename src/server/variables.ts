import { randomUUID } from 'node:crypto';
import { faker } from '@faker-js/faker';
import type { KeyValuePair } from '../shared/types.js';

export const DYNAMIC_VARIABLES: Array<{ name: string; description: string }> = [
  { name: '$guid', description: 'Random UUID v4' },
  { name: '$timestamp', description: 'Unix timestamp (seconds)' },
  { name: '$isoTimestamp', description: 'Current ISO-8601 timestamp' },
  { name: '$randomInt', description: 'Random integer (0–9999)' },
  { name: '$randomFloat', description: 'Random float (0.00–999.99)' },
  { name: '$randomBoolean', description: 'Random true / false' },
  { name: '$randomEmail', description: 'Random email address' },
  { name: '$randomFullName', description: 'Random full name' },
  { name: '$randomFirstName', description: 'Random first name' },
  { name: '$randomLastName', description: 'Random last name' },
  { name: '$randomUserName', description: 'Random username' },
  { name: '$randomPhoneNumber', description: 'Random 10-digit phone number' },
  { name: '$randomWord', description: 'Random word' },
  { name: '$randomSentence', description: 'Random short sentence' },
  { name: '$randomAlphaNumeric', description: 'Random 8-char alphanumeric string' },
  { name: '$randomIp', description: 'Random IPv4 address' },
  { name: '$randomUrl', description: 'Random https URL' },
  { name: '$randomHexColor', description: 'Random #RRGGBB hex color' },
  { name: '$randomCompany', description: 'Random company name' },
  { name: '$randomCity', description: 'Random city' },
  { name: '$randomCountry', description: 'Random country' },
];

export function buildVariableMap(
  globalVars: KeyValuePair[] = [],
  envVars: KeyValuePair[] = [],
  collectionVars: KeyValuePair[] = []
): Record<string, string> {
  const map: Record<string, string> = {};
  for (const list of [globalVars, envVars, collectionVars]) {
    for (const item of list) {
      if (item.enabled && item.key.trim()) {
        map[item.key.trim()] = item.value;
      }
    }
  }
  return map;
}

function resolveDynamicVar(name: string): string | undefined {
  switch (name) {
    case '$guid':
    case '$uuid':
      return randomUUID();
    case '$timestamp':
      return Math.floor(Date.now() / 1000).toString();
    case '$isoTimestamp':
      return new Date().toISOString();
    case '$randomInt':
      return faker.number.int({ min: 0, max: 9999 }).toString();
    case '$randomFloat':
      return faker.number.float({ min: 0, max: 999.99, fractionDigits: 2 }).toFixed(2);
    case '$randomBoolean':
      return faker.datatype.boolean() ? 'true' : 'false';
    case '$randomFirstName':
      return faker.person.firstName();
    case '$randomLastName':
      return faker.person.lastName();
    case '$randomFullName':
      return faker.person.fullName();
    case '$randomUserName':
      return faker.internet.username();
    case '$randomEmail':
      return faker.internet.email();
    case '$randomPhoneNumber':
      return faker.phone.number();
    case '$randomWord':
      return faker.word.sample();
    case '$randomSentence':
      return faker.lorem.sentence();
    case '$randomAlphaNumeric':
      return faker.string.alphanumeric(8);
    case '$randomIp':
      return faker.internet.ipv4();
    case '$randomUrl':
      return faker.internet.url();
    case '$randomHexColor':
      return faker.color.rgb({ format: 'hex' });
    case '$randomCompany':
      return faker.company.name();
    case '$randomCity':
      return faker.location.city();
    case '$randomCountry':
      return faker.location.country();
    default:
      return undefined;
  }
}

export function interpolateString(
  input: string,
  vars: Record<string, string>,
  depth = 0
): string {
  if (!input || depth > 5) return input;
  let changed = false;
  const result = input.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (match, rawKey) => {
    const key = String(rawKey).trim();
    if (key.startsWith('$')) {
      const dyn = resolveDynamicVar(key);
      if (dyn !== undefined) {
        changed = true;
        return dyn;
      }
    }
    if (Object.prototype.hasOwnProperty.call(vars, key)) {
      changed = true;
      return vars[key];
    }
    return match;
  });

  return changed ? interpolateString(result, vars, depth + 1) : result;
}

export function applyPathParams(
  url: string,
  pathParams: KeyValuePair[],
  vars: Record<string, string>
): string {
  let out = url;
  for (const p of pathParams) {
    if (!p.enabled || !p.key.trim()) continue;
    const key = p.key.trim();
    const val = encodeURIComponent(interpolateString(p.value, vars));
    out = out.replace(new RegExp(`:${escapeRegex(key)}(?=/|$|\\?)`, 'g'), val);
    out = out.replace(new RegExp(`\\{${escapeRegex(key)}\\}`, 'g'), val);
  }
  return out;
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
