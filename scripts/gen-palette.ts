// Derives the light-theme core colours of src/app/globals.css from one seed colour, after Francis Wu,
// "A systematic approach to generating enterprise UI color palettes" (UX Collective, 2024-12-11).
// Each step moves the seed's lightness until a contrast ratio is met; hue and saturation stay.
//   --primary        the seed, darkened only if it fails 4.5:1 on white
//   --app            the seed lightened until it is CANVAS_RATIO against white
//   --primary-hover  the primary darkened until it is 1.7:1 against the primary
//   --ink            the hover colour darkened until it is 1.3:1 against black
// The seed is `--brand-seed` in globals.css.
// Usage: pnpm tsx scripts/gen-palette.ts [seed] [canvasRatio]

import { pathToFileURL } from 'node:url';
import { luminance, ratio, readStylesheets, type Rgba } from './ui-contrast';

/** Wu's canvas is 1.1:1. SCE uses 1.17:1 so cards read clearly against the page (a 1.1:1 canvas looks white). */
export const CANVAS_RATIO = 1.17;

type Hsl = { h: number; s: number; l: number };

const WHITE: Rgba = { r: 1, g: 1, b: 1, a: 1 };
const BLACK: Rgba = { r: 0, g: 0, b: 0, a: 1 };

function parseHex(v: string): Rgba {
  const n = (i: number) => parseInt(v.slice(i, i + 2), 16) / 255;
  return { r: n(1), g: n(3), b: n(5), a: 1 };
}

function toHex(c: Rgba): string {
  return `#${[c.r, c.g, c.b].map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('')}`;
}

function toHsl({ r, g, b }: Rgba): Hsl {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const l = (max + min) / 2;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s, l };
}

function fromHsl({ h, s, l }: Hsl): Rgba {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const sector = Math.floor(h / 60) % 6;
  const [r, g, b] = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][sector] as [number, number, number];
  return { r: r + m, g: g + m, b: b + m, a: 1 };
}

/** The colour with `hsl`'s hue and saturation that sits `target`:1 from `against`, on its lighter or darker side. */
function seek(hsl: Hsl, against: Rgba, target: number, lighter: boolean): Rgba {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    const c = fromHsl({ ...hsl, l: mid });
    const onSide = lighter ? luminance(c) > luminance(against) : luminance(c) < luminance(against);
    const ok = onSide && ratio(c, against) >= target;
    if (lighter === ok) hi = mid;
    else lo = mid;
  }
  return fromHsl({ ...hsl, l: lighter ? hi : lo });
}

/** The seed colour: `--brand-seed` in the light theme of globals.css. */
export function seedOf(globalsCss: string): string {
  const seed = /--brand-seed:\s*(#[0-9a-f]{6});/.exec(globalsCss)?.[1];
  if (!seed) throw new Error('--brand-seed is missing from globals.css');
  return seed;
}

export interface CorePalette {
  primary: string;
  app: string;
  primaryHover: string;
  ink: string;
}

export function derivePalette(seed: string, canvasRatio: number = CANVAS_RATIO): CorePalette {
  const start = parseHex(seed);
  const baseline = ratio(start, WHITE) >= 4.5 ? start : seek(toHsl(start), WHITE, 4.5, false);
  const hover = seek(toHsl(baseline), baseline, 1.7, false);
  const ink = seek(toHsl(hover), BLACK, 1.3, true);
  return { primary: toHex(baseline), app: toHex(seek(toHsl(baseline), WHITE, canvasRatio, false)), primaryHover: toHex(hover), ink: toHex(ink) };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const palette = derivePalette(process.argv[2] ?? seedOf(readStylesheets().globalsCss), process.argv[3] ? Number(process.argv[3]) : undefined);
  for (const [token, value] of Object.entries(palette)) console.log(`${token.padEnd(13)} ${value}`);
}
