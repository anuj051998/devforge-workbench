import { Plus, Trash2 } from 'lucide-react';
import type { Environment, KeyValuePair } from '../../../shared/types';
import { KeyValueEditor } from '../KeyValueEditor';

export interface ScopedEnvManagerProps {
  title: string;
  subtitle?: string;
  environments: Environment[];
  activeEnvironmentId: string | null | undefined;
  onChange: (environments: Environment[], activeEnvironmentId: string | null) => void;
  availableVars?: Record<string, string>;
  keyPlaceholder?: string;
  emptyText?: string;
}

export function ScopedEnvManager({
  title,
  subtitle,
  environments,
  activeEnvironmentId,
  onChange,
  availableVars,
  keyPlaceholder = 'ENV_KEY',
  emptyText = 'No environments yet. Click + New Env to create one.',
}: ScopedEnvManagerProps) {
  const activeEnv =
    environments.find((e) => e.id === activeEnvironmentId) ?? environments[0] ?? null;

  const createEnv = () => {
    const seenKeys = new Set<string>();
    const clonedVars: KeyValuePair[] = [];
    for (const existingEnv of environments) {
      for (const v of existingEnv.variables ?? []) {
        const k = v.key.trim();
        if (!k || seenKeys.has(k)) continue;
        seenKeys.add(k);
        clonedVars.push({
          id: crypto.randomUUID(),
          key: k,
          value: '',
          enabled: true,
          secret: v.secret,
          description: v.description,
        });
      }
    }
    const newEnv: Environment = {
      id: crypto.randomUUID(),
      name: `Env ${environments.length + 1}`,
      variables: clonedVars,
    };
    onChange([...environments, newEnv], newEnv.id);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-semibold text-zinc-100">{title}</div>
          {subtitle && <p className="text-[11px] text-zinc-500">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-2">
          <select
            aria-label="Active scoped environment"
            value={activeEnvironmentId ?? ''}
            onChange={(e) => onChange(environments, e.target.value || null)}
            className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200"
          >
            <option value="">No Active Env</option>
            {environments.map((env) => (
              <option key={env.id} value={env.id}>
                {env.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={createEnv}
            className="inline-flex items-center gap-1 rounded bg-indigo-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-indigo-500"
          >
            <Plus className="h-3 w-3" /> New Env
          </button>
        </div>
      </div>

      {activeEnv ? (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <input
              type="text"
              aria-label="Environment name"
              value={activeEnv.name}
              onChange={(e) =>
                onChange(
                  environments.map((x) =>
                    x.id === activeEnv.id ? { ...x, name: e.target.value } : x
                  ),
                  activeEnvironmentId ?? null
                )
              }
              className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs font-medium text-zinc-100 focus:border-indigo-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => {
                const remaining = environments.filter((x) => x.id !== activeEnv.id);
                const nextActive =
                  activeEnvironmentId === activeEnv.id
                    ? remaining[0]?.id ?? null
                    : activeEnvironmentId ?? null;
                onChange(remaining, nextActive);
              }}
              className="inline-flex items-center gap-1 rounded border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 text-[11px] text-rose-300 hover:bg-rose-500/25"
            >
              <Trash2 className="h-3 w-3" /> Delete Env
            </button>
          </div>
          <KeyValueEditor
            items={activeEnv.variables}
            onChange={(variables) =>
              onChange(
                environments.map((x) =>
                  x.id === activeEnv.id ? { ...x, variables } : x
                ),
                activeEnvironmentId ?? null
              )
            }
            keyPlaceholder={keyPlaceholder}
            valuePlaceholder="Value"
            showSecretToggle
            availableVars={availableVars}
          />
        </div>
      ) : (
        <div className="rounded border border-zinc-800/80 bg-zinc-900/30 py-6 text-center text-xs text-zinc-500">
          {emptyText}
        </div>
      )}
    </div>
  );
}
