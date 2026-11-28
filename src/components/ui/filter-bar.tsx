'use client';

import { useId } from 'react';
import type { FilterBarProps } from './kit.types';
import { Icon } from './icons';
import { controlClass, filterLabelClass } from './control-class';
import { SelectFrame, selectClass } from './select-frame';
import { cn } from './shadcn/utils';

export function FilterBar({ search, filters, trailing, compact }: FilterBarProps) {
  const searchId = useId();
  return (
    <search className={cn('flex flex-wrap gap-x-2.5 gap-y-2', compact ? 'items-center' : 'items-end gap-x-3')}>
      <div className={cn('min-w-0 flex-1', compact ? 'basis-52' : 'basis-56')}>
        <label htmlFor={searchId} className={compact ? 'sr-only' : `mb-1 ${filterLabelClass}`}>{search.label ?? 'Tìm kiếm'}</label>
        <div className="relative">
          <span className={cn('pointer-events-none absolute inset-y-0 flex items-center text-ink-muted', compact ? 'left-3' : 'left-4')}>
            <Icon name="search" size={16} />
          </span>
          <input
            id={searchId}
            type="search"
            value={search.value}
            onChange={(e) => search.onChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && search.onSubmit) {
                e.preventDefault();
                search.onSubmit(e.currentTarget.value);
              }
            }}
            placeholder={search.placeholder}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            className={cn(controlClass, compact ? 'h-9 pl-9 text-sm' : 'pl-10')}
          />
        </div>
      </div>
      {filters?.map((f) => (
        <FilterSelect key={f.id} filter={f} compact={compact} />
      ))}
      {trailing && <div className={cn('flex flex-wrap items-center', compact ? 'gap-1.5' : 'gap-2')}>{trailing}</div>}
    </search>
  );
}

function FilterSelect({ filter, compact }: { filter: NonNullable<FilterBarProps['filters']>[number]; compact?: boolean }) {
  const id = useId();
  return (
    <div className={compact ? 'min-w-0 flex-none' : 'min-w-36 flex-1 basis-40 sm:flex-none'}>
      <label htmlFor={id} className={compact ? 'sr-only' : `mb-1 ${filterLabelClass}`}>{filter.label}</label>
      <SelectFrame>
        <select id={id} value={filter.value} onChange={(e) => filter.onChange(e.target.value)} className={cn(selectClass, compact && 'h-9 text-sm')}>
          {filter.options.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      </SelectFrame>
    </div>
  );
}
