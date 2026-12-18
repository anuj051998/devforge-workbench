import { randomUUID } from 'node:crypto';
import type { KeyValuePair } from '../shared/types.js';

const FIRST_NAMES = ['Aarav', 'Maya', 'Liam', 'Sophia', 'Noah', 'Zara', 'Ethan', 'Elena', 'Kiran', 'Lucas'];
const LAST_NAMES = ['Sharma', 'Patel', 'Chen', 'Garcia', 'Kim', 'Miller', 'Singh', 'Walker', 'Silva', 'Nair'];
const WORDS = ['alpha', 'beacon', 'cobalt', 'delta', 'ember', 'falcon', 'granite', 'horizon', 'ivory', 'jasper'];
const COMPANIES = ['Acme Corp', 'Nebula Labs', 'Vertex Systems', 'Pulse IO', 'Orbit Works', 'Stratos Tech'];
const CITIES = ['Bengaluru', 'San Francisco', 'London', 'Tokyo', 'Berlin', 'Toronto', 'Singapore', 'Austin'];
const COUNTRIES = ['India', 'United States', 'United Kingdom', 'Japan', 'Germany', 'Canada', 'Singapore'];

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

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
      return Math.floor(Math.random() * 10000).toString();
    case '$randomFloat':
      return (Math.random() * 1000).toFixed(2);
    case '$randomBoolean':
      return Math.random() >= 0.5 ? 'true' : 'false';
    case '$randomFirstName':
      return pick(FIRST_NAMES);
    case '$randomLastName':
      return pick(LAST_NAMES);
    case '$randomFullName':
      return `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}`;
    case '$randomUserName':
      return `${pick(FIRST_NAMES).toLowerCase()}_${Math.floor(Math.random() * 999)}`;
    case '$randomEmail':
      return `${pick(FIRST_NAMES).toLowerCase()}.${Math.floor(Math.random() * 10000)}@example.com`;
    case '$randomPhoneNumber':
      return `+1${Math.floor(2000000000 + Math.random() * 7999999999)}`;
    case '$randomWord':
      return pick(WORDS);
    case '$randomSentence':
      return `${pick(WORDS)} ${pick(WORDS)} ${pick(WORDS)} ${pick(WORDS)}.`;
    case '$randomAlphaNumeric':
      return Math.random().toString(36).slice(2, 10);
    case '$randomIp':
      return `${Math.floor(1 + Math.random() * 254)}.${Math.floor(Math.random() * 255)}.${Math.floor(Math.random() * 255)}.${Math.floor(1 + Math.random() * 254)}`;
    case '$randomUrl':
      return `https://${pick(WORDS)}.example.com/${pick(WORDS)}`;
    case '$randomHexColor':
      return `#${Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0')}`;
    case '$randomCompany':
      return pick(COMPANIES);
    case '$randomCity':
      return pick(CITIES);
    case '$randomCountry':
      return pick(COUNTRIES);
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
