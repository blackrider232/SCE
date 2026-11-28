'use client';

import { useEffect, useId, useRef, useState, type ChangeEvent, type FocusEventHandler, type Ref } from 'react';
import { useController, useWatch } from 'react-hook-form';
import type { IsoDate } from '@/core/brand';
import { formatVNDate, parseIsoDate, parseVNDate } from '@/core/dates';
import type {
  CheckboxProps, DateInputProps, MoneyInputProps, NumberInputProps, RadioGroupProps, SelectProps, SwitchProps, TextareaProps,
  TextInputProps, TimeInputProps,
} from './kit.types';
import { cn } from './cn';
import { Icon } from './icons';
import { Input } from './shadcn/input';
import { cn as mergeClass } from './shadcn/utils';
import { controlClass, errorClass, labelClass } from './control-class';
import { SelectFrame, selectClass } from './select-frame';
import { RequiredMark } from './form';
import { useAppContext } from '@/core/auth';
import { useControl, useControlMeta } from './use-control';

export function TextInput({ name, placeholder, type = 'text', autoComplete, icon, size = 'md', revealable }: TextInputProps) {
  const { id, register, aria } = useControl(name);
  const [shown, setShown] = useState(false);
  const reveal = revealable === true && type === 'password';
  const lg = size === 'lg';
  const identifierField = type === 'url' || type === 'email';
  const input = (
    <Input
      id={id}
      type={reveal && shown ? 'text' : type}
      placeholder={placeholder}
      autoComplete={autoComplete}
      autoCorrect={identifierField ? 'off' : undefined}
      autoCapitalize={identifierField ? 'none' : undefined}
      spellCheck={identifierField ? false : undefined}
      className={mergeClass(lg && 'h-13 rounded-control-lg px-5 text-base', icon && (lg ? 'pl-12' : 'pl-10'), reveal && (lg ? 'pr-13' : 'pr-11'))}
      {...register}
      {...aria}
    />
  );
  if (!icon && !reveal) return input;
  return (
    <div className="relative">
      {icon && <Icon name={icon} size={lg ? 18 : 16} className={cn('pointer-events-none absolute top-1/2 -translate-y-1/2 text-ink-muted', lg ? 'left-5' : 'left-4')} />}
      {input}
      {reveal && (
        <button
          type="button"
          onClick={() => setShown((v) => !v)}
          aria-label={shown ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
          aria-pressed={shown}
          aria-controls={id}
          className={mergeClass('absolute top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-control text-ink-muted transition-colors hover:bg-surface-3 hover:text-ink', lg ? 'right-2.5' : 'right-1.5')}
        >
          <Icon name={shown ? 'eye-off' : 'eye'} size={18} />
        </button>
      )}
    </div>
  );
}

export function NumberInput({ name, min, max, step, disabled }: NumberInputProps) {
  const { id, register, aria } = useControl(name, {
    setValueAs: (v: unknown) => (v === '' || v === null || v === undefined ? undefined : Number(v)),
  });
  return <input id={id} type="number" inputMode="decimal" min={min} max={max} step={step} disabled={disabled} className={mergeClass(controlClass, 'tabular-nums')} {...register} {...aria} />;
}

const MAX_MONEY_DIGITS = 15;

/** Whole dong with '.' thousands separators. The form value is a plain integer (or undefined when empty). */
export function MoneyInput({ name }: MoneyInputProps) {
  const { form } = useControlMeta(name);
  return form ? <MoneyInBound name={name} /> : <MoneyInFree name={name} />;
}

function MoneyInBound({ name }: MoneyInputProps) {
  const { id, aria } = useControlMeta(name);
  const { field } = useController({ name });
  const digits = typeof field.value === 'number' && Number.isFinite(field.value) ? String(Math.trunc(field.value)) : '';
  return (
    <MoneyBox
      id={id} name={name} digits={digits} aria={aria}
      inputRef={field.ref}
      onBlur={field.onBlur}
      onDigits={(clean) => field.onChange(clean === '' ? undefined : Number(clean))}
    />
  );
}

function MoneyInFree({ name }: MoneyInputProps) {
  const { id, aria } = useControlMeta(name);
  const [digits, setDigits] = useState('');
  return <MoneyBox id={id} name={name} digits={digits} aria={aria} onDigits={setDigits} />;
}

function MoneyBox({ id, name, digits, aria, inputRef, onBlur, onDigits }: {
  id: string; name: string; digits: string; aria: object;
  inputRef?: Ref<HTMLInputElement>; onBlur?: FocusEventHandler<HTMLInputElement>;
  onDigits: (clean: string) => void;
}) {
  const onChange = (e: ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/[.\s,đ]/g, '');
    if (raw !== '' && !/^\d+$/.test(raw)) return;
    onDigits(raw.slice(0, MAX_MONEY_DIGITS).replace(/^0+(?=\d)/, ''));
  };
  return (
    <div className="relative">
      <input
        id={id}
        name={name}
        ref={inputRef}
        onBlur={onBlur}
        inputMode="numeric"
        autoComplete="off"
        value={digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}
        onChange={onChange}
        className={mergeClass(controlClass, 'pr-9 text-right tabular-nums')}
        {...aria}
      />
      <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-sm text-ink-muted">đ</span>
    </div>
  );
}

/** Always displays and accepts dd/mm/yyyy while storing canonical 'YYYY-MM-DD' in the form/state. */
export function DateInput(props: DateInputProps) {
  const { id: metaId, form, aria } = useControlMeta(props.name);
  const id = props.id ?? metaId;
  const noteId = useId();
  const note = props.showHolidays && form ? <HolidayNote name={props.name} id={noteId} /> : null;
  const describedBy = [aria['aria-describedby'], note ? noteId : null].filter(Boolean).join(' ') || undefined;
  const inputAria = { ...aria, 'aria-describedby': describedBy };
  return (
    <>
      {form && props.value === undefined
        ? <DateInBound id={id} {...props} aria={inputAria} />
        : <DateInControlled id={id} {...props} aria={inputAria} />}
      {note}
    </>
  );
}

function DateInBound({ id, name, min, max, label, disabled, aria }: DateInputProps & { id: string; aria: object }) {
  const { field } = useController({ name });
  const value = typeof field.value === 'string' ? field.value : '';
  return (
    <DateBox
      id={id}
      name={name}
      min={min}
      max={max}
      label={label}
      disabled={disabled}
      value={value}
      aria={aria}
      bound
      inputRef={field.ref}
      onBlur={field.onBlur}
      onValue={(next) => field.onChange(next)}
    />
  );
}

function DateInControlled({ id, name, min, max, label, disabled, value, onChange, aria }: DateInputProps & { id: string; aria: object }) {
  const [local, setLocal] = useState<IsoDate | ''>('');
  const current = value !== undefined ? value : local;
  return (
    <DateBox
      id={id}
      name={name}
      min={min}
      max={max}
      label={label}
      disabled={disabled}
      value={current}
      aria={aria}
      bound={false}
      onValue={(next) => {
        const clean = (parseIsoDate(next) ?? '') as IsoDate | '';
        if (value === undefined) setLocal(clean);
        onChange?.(clean);
      }}
    />
  );
}

function formatTypedVNDate(raw: string, prev: string): string {
  if (raw.length <= prev.length) return raw;
  if (!/^[\d/]+$/.test(raw)) return raw;
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length < 2) return digits;
  if (digits.length === 2) return `${digits}/`;
  if (digits.length < 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  if (digits.length === 4) return `${digits.slice(0, 2)}/${digits.slice(2)}/`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

function DateBox({ id, name, min, max, label, disabled, value, aria, bound, inputRef, onBlur, onValue }: {
  id: string; name: string; min?: IsoDate; max?: IsoDate; label?: string; disabled?: boolean;
  value: string; aria: object; bound: boolean; inputRef?: Ref<HTMLInputElement>;
  onBlur?: () => void; onValue: (next: string) => void;
}) {
  const pickerRef = useRef<HTMLInputElement>(null);
  const lastEmitted = useRef(value);
  const initialIso = parseIsoDate(value);
  const [text, setText] = useState(() => (initialIso ? formatVNDate(initialIso) : value));

  useEffect(() => {
    if (value === lastEmitted.current) return;
    lastEmitted.current = value;
    const parsed = value ? parseIsoDate(value) : null;
    setText(parsed ? formatVNDate(parsed) : value);
  }, [value]);

  const emit = (next: string) => {
    lastEmitted.current = next;
    onValue(next);
  };

  const validIso = parseIsoDate(value) ?? '';

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const formatted = formatTypedVNDate(e.target.value, text);
    setText(formatted);
    const trimmed = formatted.trim();
    if (trimmed === '') {
      emit('');
      return;
    }
    const parsed = parseVNDate(trimmed);
    if (parsed) emit(parsed);
  };

  const handleBlur = () => {
    const trimmed = text.trim();
    if (trimmed === '') {
      setText('');
      emit('');
      onBlur?.();
      return;
    }
    const parsed = parseVNDate(trimmed);
    if (parsed) {
      setText(formatVNDate(parsed));
      emit(parsed);
      onBlur?.();
      return;
    }
    if (bound) {
      emit(trimmed);
    } else {
      setText(validIso ? formatVNDate(validIso) : '');
    }
    onBlur?.();
  };

  const openPicker = () => {
    const picker = pickerRef.current as (HTMLInputElement & { showPicker?: () => void }) | null;
    if (!picker || disabled) return;
    try {
      if (typeof picker.showPicker === 'function') picker.showPicker();
      else picker.click();
    } catch {
      picker.click();
    }
  };

  return (
    <div className="relative">
      <input
        id={id}
        name={name}
        ref={inputRef}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
        placeholder="dd/mm/yyyy"
        maxLength={10}
        disabled={disabled}
        aria-label={label}
        value={text}
        onChange={handleChange}
        onBlur={handleBlur}
        className={mergeClass(controlClass, 'pr-10 tabular-nums')}
        {...aria}
      />
      <input
        ref={pickerRef}
        type="date"
        tabIndex={-1}
        aria-hidden="true"
        min={min}
        max={max}
        disabled={disabled}
        value={validIso}
        onChange={(e) => {
          const picked = parseIsoDate(e.target.value);
          if (!picked) {
            setText('');
            emit('');
            return;
          }
          setText(formatVNDate(picked));
          emit(picked);
        }}
        className="pointer-events-none absolute right-2 top-1/2 size-0 opacity-0"
      />
      <button
        type="button"
        disabled={disabled}
        aria-label="Chọn ngày trên lịch"
        onClick={openPicker}
        className="absolute right-1.5 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-control text-ink-muted transition-colors hover:bg-surface-3 hover:text-ink disabled:pointer-events-none disabled:opacity-50"
      >
        <Icon name="calendar" size={16} />
      </button>
    </div>
  );
}

/** Reads the typed date from the form and names the holiday under the field. */
function HolidayNote({ name, id }: { name: string; id: string }) {
  const { holidays } = useAppContext();
  const value = useWatch({ name }) as unknown;
  const holiday = typeof value === 'string' ? holidays.find((h) => h.date === value && h.kind === 'holiday') : undefined;
  if (!holiday) return <span id={id} hidden />;
  return (
    <p id={id} className="mt-1 text-xs font-medium text-warning-ink">
      Ngày nghỉ lễ: {holiday.name}
    </p>
  );
}

export function TimeInput({ name, defaultValue }: TimeInputProps) {
  const { id, register, aria } = useControl(name);
  return <input id={id} type="time" step={60} defaultValue={defaultValue} className={controlClass} {...register} {...aria} />;
}

export function Select<K extends string>({ name, options, placeholder, defaultValue, value, onChange, label, disabled }: SelectProps<K>) {
  const { id, form, register, aria } = useControl(name);
  // Inside a Form the form owns the value; value and onChange are for a Select used on its own.
  const bound = form || value === undefined ? register : { name, value, onChange: (e: ChangeEvent<HTMLSelectElement>) => onChange?.(e.target.value as K | '') };
  return (
    <SelectFrame>
      <select id={id} aria-label={label} disabled={disabled} className={selectClass} defaultValue={form || value !== undefined ? undefined : defaultValue} {...bound} {...aria}>
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    </SelectFrame>
  );
}

export function Textarea({ name, placeholder, rows = 3 }: TextareaProps) {
  const { id, register, aria } = useControl(name);
  return <textarea id={id} rows={rows} placeholder={placeholder} className={mergeClass(controlClass, 'px-3 py-2')} {...register} {...aria} />;
}

const BOX = 'mt-0.5 size-4 shrink-0 accent-primary disabled:cursor-not-allowed';

/**
 * Own label and description, so it is used inside a form directly rather than inside FormField.
 * With checked and onChange it is a controlled checkbox outside any form (task lists).
 */
export function Checkbox({ name, label, description, checked, onChange, disabled, dim }: CheckboxProps) {
  const { id, register, aria, error } = useControl(name);
  const descId = `${id}-desc`;
  const errId = `${id}-error`;
  const controlled = checked !== undefined;
  const bound = controlled ? { name, checked, onChange: (e: ChangeEvent<HTMLInputElement>) => onChange?.(e.target.checked) } : register;
  return (
    <div>
      <label htmlFor={id} className="flex min-h-touch cursor-pointer items-start gap-3 py-1.5 has-disabled:cursor-not-allowed">
        <input
          id={id}
          type="checkbox"
          disabled={disabled}
          className={BOX}
          {...bound}
          aria-invalid={aria['aria-invalid']}
          aria-describedby={[description ? descId : null, error ? errId : null].filter(Boolean).join(' ') || undefined}
        />
        <span className="min-w-0">
          <span className={cn('block text-sm font-medium', dim && checked ? 'text-ink-muted' : 'text-ink')}>{label}</span>
          {description && <span id={descId} className="block text-xs text-ink-muted">{description}</span>}
        </span>
      </label>
      {error && <p id={errId} role="alert" className={errorClass}>{error}</p>}
    </div>
  );
}

/** A fieldset of radios with its legend, hint and error. The form value is the picked option's value. */
export function RadioGroup<K extends string>({ name, label, options, hint, required, orientation = 'vertical', defaultValue }: RadioGroupProps<K>) {
  const { id, form, register, error } = useControl(name);
  const hintId = `${id}-hint`;
  const errId = `${id}-error`;
  const describedBy = [hint ? hintId : null, error ? errId : null].filter(Boolean).join(' ') || undefined;
  return (
    <fieldset role="radiogroup" aria-describedby={describedBy} aria-invalid={error ? true : undefined} aria-required={required || undefined}>
      <legend className={labelClass}>
        {label}
        {required && <RequiredMark />}
      </legend>
      {hint && <p id={hintId} className="text-xs text-ink-muted">{hint}</p>}
      <div className={cn('mt-1 flex', orientation === 'vertical' ? 'flex-col' : 'flex-wrap gap-x-5')}>
        {options.map((o) => (
          <label key={o.value} className="flex min-h-touch cursor-pointer items-start gap-3 py-1.5">
            <input type="radio" value={o.value} defaultChecked={form ? undefined : o.value === defaultValue} className={BOX} {...register} />
            <span className="min-w-0">
              <span className="block text-sm text-ink">{o.label}</span>
              {o.description && <span className="block text-xs text-ink-muted">{o.description}</span>}
            </span>
          </label>
        ))}
      </div>
      {error && <p id={errId} role="alert" className={errorClass}>{error}</p>}
    </fieldset>
  );
}

/** role="switch": the change applies at once, so the caller saves on onChange and toasts the result. */
export function Switch({ checked, onChange, label, description, disabled }: SwitchProps) {
  const id = useId();
  const descId = `${id}-desc`;
  return (
    <div className="flex min-h-touch items-start justify-between gap-4 py-1.5">
      <span className="min-w-0">
        <label htmlFor={id} className="block cursor-pointer text-sm font-medium text-ink">{label}</label>
        {description && <span id={descId} className="block text-xs text-ink-muted">{description}</span>}
      </span>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-describedby={description ? descId : undefined}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50',
          checked ? 'bg-primary' : 'bg-control-border',
        )}
      >
        <span aria-hidden="true" className={cn('size-4 rounded-full bg-on-primary shadow-card transition-transform', checked ? 'translate-x-4.5' : 'translate-x-0.5')} />
      </button>
    </div>
  );
}
