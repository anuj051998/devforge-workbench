export function ToggleSwitch({
  checked,
  onChange,
  disabled = false,
  ariaLabel,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  ariaLabel?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500/40 disabled:cursor-not-allowed disabled:opacity-50 ${
        checked
          ? 'border-indigo-500 bg-indigo-600'
          : 'border-zinc-700 bg-zinc-800'
      }`}
    >
      <span
        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-4.5' : 'translate-x-0.5'
        }`}
      />
    </button>
  );
}

export function ToggleSettingRow({
  label,
  description,
  checked,
  onChange,
  disabled = false,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div
      onClick={() => !disabled && onChange(!checked)}
      className="flex cursor-pointer items-center justify-between gap-4 rounded-lg border border-zinc-800/70 bg-zinc-950/50 px-3 py-2.5 transition hover:border-zinc-700"
    >
      <div className="min-w-0">
        <div className="text-xs font-medium text-zinc-200">{label}</div>
        {description && (
          <div className="mt-0.5 text-[11px] text-zinc-500">{description}</div>
        )}
      </div>
      <div onClick={(e) => e.stopPropagation()}>
        <ToggleSwitch
          checked={checked}
          onChange={onChange}
          disabled={disabled}
          ariaLabel={label}
        />
      </div>
    </div>
  );
}
