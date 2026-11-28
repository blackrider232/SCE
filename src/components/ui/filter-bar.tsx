'use client';

import { useId } from 'react';
import type { FilterBarProps } from './kit.types';
import { Icon } from './icons';
import { controlClass, filterLabelClass } from './control-class';
import { SelectFrame, selectClass } from './select-frame';
import { cn } from './shadcn/utils';

export function FilterBar({ search, filters, trailing }: FilterBarProps) {
  const searchId = useId();
  return (
    <search className="flex flex-wrap items-end gap-x-3 gap-y-2">
      <div className="min-w-0 flex-1 basis-56">
        <label htmlFor={searchId} className={`mb-1 ${filterLabelClass}`}>{search.label ?? 'Tìm kiếm'}</label>
        <div className="relative">
          <span className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-ink-muted">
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
            className={cn(controlClass, 'pl-10')}
          />
        </div>
      </div>
      {filters?.map((f) => (
        <FilterSelect key={f.id} filter={f} />
      ))}
      {trailing && <div className="flex flex-wrap items-center gap-2">{trailing}</div>}
    </search>
  );
}

function FilterSelect({ filter }: { filter: NonNullable<FilterBarProps['filters']>[number] }) {
  const id = useId();
  return (
    <div className="min-w-36 flex-1 basis-40 sm:flex-none">
      <label htmlFor={id} className={`mb-1 ${filterLabelClass}`}>{filter.label}</label>
      <SelectFrame>
        <select id={id} value={filter.value} onChange={(e) => filter.onChange(e.target.value)} className={selectClass}>
          {filter.options.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      </SelectFrame>
    </div>
  );
}
