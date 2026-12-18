import type { HttpMethod } from '../../../shared/types';

export const HTTP_METHODS: HttpMethod[] = [
  'GET',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'HEAD',
  'OPTIONS',
];

export function getHttpMethodColor(method: HttpMethod | string): string {
  switch (method.toUpperCase()) {
    case 'GET':
      return 'text-emerald-400';
    case 'POST':
      return 'text-amber-400';
    case 'PUT':
      return 'text-sky-400';
    case 'PATCH':
      return 'text-violet-400';
    case 'DELETE':
      return 'text-rose-400';
    default:
      return 'text-zinc-400';
  }
}

export function HttpMethodBadge({
  method,
  className = '',
}: {
  method: HttpMethod | string;
  className?: string;
}) {
  return (
    <span
      className={`font-mono text-[10px] font-bold ${getHttpMethodColor(method)} ${className}`}
    >
      {method}
    </span>
  );
}

export function HttpMethodSelect({
  value,
  onChange,
  includeWildcard = false,
  className = '',
}: {
  value: HttpMethod | '*';
  onChange: (method: HttpMethod | '*') => void;
  includeWildcard?: boolean;
  className?: string;
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value as HttpMethod | '*')}
      className={`rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-xs font-bold outline-none focus:border-indigo-500 ${getHttpMethodColor(
        value
      )} ${className}`}
    >
      {includeWildcard && <option value="*">ANY (*)</option>}
      {HTTP_METHODS.map((m) => (
        <option key={m} value={m} className={getHttpMethodColor(m)}>
          {m}
        </option>
      ))}
    </select>
  );
}
