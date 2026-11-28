import { describe, expect, it } from 'vitest';
import { derivePalette, seedOf } from './gen-palette';
import { readStylesheets } from './ui-contrast';

const lightToken = (css: string, name: string) => new RegExp(`${name}:\\s*(#[0-9a-f]{6});`).exec(css)?.[1];

describe('globals.css light core tokens come from the seed', () => {
  const { globalsCss } = readStylesheets();
  const palette = derivePalette(seedOf(globalsCss));

  it.each([
    ['--primary', palette.primary],
    ['--app', palette.app],
    ['--primary-hover', palette.primaryHover],
    ['--ink', palette.ink],
  ])('%s', (token, expected) => {
    expect(lightToken(globalsCss, token)).toBe(expected);
  });

  it('keeps a seed that already passes 4.5:1 and darkens one that fails', () => {
    expect(derivePalette('#2652a0').primary).toBe('#2652a0');
    expect(derivePalette('#ba7543').primary).not.toBe('#ba7543');
  });
});
