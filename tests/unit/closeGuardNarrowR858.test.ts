/**
 * R858：脏格关闭确认框写死 min-width 340 / max-width 560（content-box），
 * 320 档实际盒宽 374（x=-27 r347），左右都出屏；280 更糟。
 * 现在 border-box＋两端都吃视口上限。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8').replace(/\r\n/g, '\n');

describe('R858：关闭确认框窄档视口上限', () => {
  it('closeGuard 三选框：border-box 且 min/max 都不超过视口', () => {
    const src = read('src/app/closeGuard.ts');
    expect(src).toContain("box-sizing:border-box;min-width:min(340px,calc(100vw - 16px));max-width:min(560px,calc(100vw - 16px))");
    expect(src).not.toContain("'min-width:340px;max-width:560px;padding:14px 16px;border-radius:6px;'");
  });

  it('桌面仍是 340 宽，窄档才收窄', () => {
    const src = read('src/app/closeGuard.ts');
    expect(src).toContain('min-width:min(340px');
    expect(src).toContain('max-width:min(560px');
  });
});
