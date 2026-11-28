// The one look of a text field, select and combobox: the shadcn/ui Input's. Kit-internal: features get it only
// through the controls.
import { inputClass } from './shadcn/input';

export const controlClass = inputClass;

/** Label of every field in a form. */
export const labelClass = 'block text-sm font-medium text-ink';

/** Label of a filter in a filter bar: smaller and quieter than a form label, the controls carry the weight. */
export const filterLabelClass = 'block text-xs font-medium text-ink-2';

export const errorClass = 'text-sm font-medium text-danger-ink';
