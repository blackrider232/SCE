import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

// shadcn/ui's cn(): clsx for conditions, tailwind-merge so a className passed in overrides the component's own class of
// the same property. Only the shadcn sources in this folder use it; the rest of the kit keeps the plain join in ../cn,
// whose callers rely on CSS order (border-l-3 after border). tailwind-merge has to know the project's theme names
// from globals.css, or it would read text-print-xs as a colour.
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ['2xs', 'md', 'print-lg', 'print-base', 'print-sm', 'print-xs', 'nd30', 'nd30-header', 'nd30-note', 'nd30-copies'],
      radius: ['badge', 'control', 'control-lg', 'control-inner', 'popover', 'card', 'tile', 'modal'],
      shadow: ['card', 'pop', 'modal', 'tile', 'panel'],
      spacing: ['touch'],
      animate: ['pulse-soft', 'toast-in', 'dialog-in', 'pop-in', 'shimmer'],
    },
  },
});

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
