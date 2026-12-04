import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

function lum(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function contrast(a: string, b: string): number {
  const x = lum(a); const y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

describe('R667mo：静音文字对比度', () => {
  it('默认主题的 text-muted 在 surface 上达到 AA 4.5:1', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');
    const fg = css.match(/--text-muted:\s*var\([^,]+,\s*(#[0-9a-f]{6})\)/i)?.[1] ?? '';
    const bg = css.match(/--surface:[^;]*?(#[0-9a-f]{6})\)/i)?.[1] ?? '';
    expect(fg).toMatch(/^#[0-9a-f]{6}$/i);
    expect(bg).toMatch(/^#[0-9a-f]{6}$/i);
    expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });
});
