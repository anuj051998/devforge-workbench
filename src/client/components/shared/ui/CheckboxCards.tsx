import { type ReactNode } from 'react';
import { Checkbox } from './Checkbox';

export interface CheckboxCardOption {
  value: string;
  title: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
}

export interface CheckboxCardsProps {
  options: CheckboxCardOption[];
  values: string[];
  onValuesChange: (values: string[]) => void;
  className?: string;
}

/** Multi-select card grid backed by Radix Checkbox. */
export function CheckboxCards({ options, values, onValuesChange, className = '' }: CheckboxCardsProps) {
  const toggle = (val: string, checked: boolean) => {
    if (checked) {
      if (!values.includes(val)) onValuesChange([...values, val]);
    } else {
      onValuesChange(values.filter((v) => v !== val));
    }
  };

  return (
    <div className={`grid gap-2 sm:grid-cols-2 ${className}`.trim()}>
      {options.map((opt) => {
        const checked = values.includes(opt.value);
        return (
          <label
            key={opt.value}
            className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 text-xs transition-colors ${
              checked
                ? 'border-indigo-500/60 bg-indigo-500/10 text-zinc-100'
                : 'border-zinc-800 bg-zinc-900/40 text-zinc-300 hover:border-zinc-700'
            } ${opt.disabled ? 'cursor-not-allowed opacity-50' : ''}`.trim()}
          >
            <Checkbox
              checked={checked}
              disabled={opt.disabled}
              onCheckedChange={(c) => toggle(opt.value, c === true)}
              className="mt-0.5"
            />
            <div className="min-w-0 flex-1">
              <div className="font-medium">{opt.title}</div>
              {opt.description && <div className="mt-0.5 text-[11px] text-zinc-400">{opt.description}</div>}
            </div>
          </label>
        );
      })}
    </div>
  );
}
