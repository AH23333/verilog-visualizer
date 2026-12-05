/**
 * R860：总线位宽方案框 minWidth 340（content-box）＋18px 内边距，
 * 320 档盒宽 376、x=-28 r348，左右各出屏 28px；280 档 x=-48。
 * 现在 border-box＋视口上限。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8').replace(/\r\n/g, '\n');

describe('R860：BusWidthDialog 窄档视口上限', () => {
  it('面板 border-box，min/max 不超过视口', () => {
    const src = read('src/components/BusWidthDialog.tsx');
    expect(src).toContain("boxSizing: 'border-box'");
    expect(src).toContain("minWidth: 'min(340px, calc(100vw - 16px))'");
    expect(src).toContain("maxWidth: 'calc(100vw - 16px)'");
  });
});
