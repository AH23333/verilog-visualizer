/**
 * R911：独立画布（`?src=`）右上那颗「上一版」是 `position:fixed`，与画布工具条
 * 同占 `top:8/right:8`。320/280 档工具条横滚到尽头时最右「导出」落在 232..301 /
 * 192..261，被 47.4 宽的「上一版」压住（elementFromPoint 命中悬浮钮）＝点不到。
 * 修：工具条收一个 reserveRight 净空，给悬浮钮让出宽度＋8px 间隔。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8').replace(/\r\n/g, '\n');

describe('R911：画布工具条与「上一版」悬浮钮重叠', () => {
  it('工具条右端按 reserveRight 收边', () => {
    const bar = read('src/canvas/CanvasToolbar.tsx');
    expect(bar).toContain('reserveRight?: number;');
    expect(bar).toContain('right: 8 + reserveRight');
    expect(bar).toContain('reserveRight = 0');
  });

  it('独立画布给悬浮钮留净空（R934 起按实宽回填）', () => {
    const app = read('src/canvas/CanvasApp.tsx');
    expect(app).toContain('reserveRight={selfSrc ? snapReserve : 0}');
    expect(app).toContain('setSnapReserve(Math.ceil(w) + 16)');
  });
});
