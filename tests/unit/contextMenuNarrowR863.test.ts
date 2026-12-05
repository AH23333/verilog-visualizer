/**
 * R863：画布右键菜单 `.min-w-[280px]` 没有视口上限。280 CSS px 档实测
 * x=8 w=280 r=288（视口 280）＝右侧 8px 整条出屏；菜单本身比“视口−两侧 8px 边距”
 * 还宽，placeFloating 只能把原点夹到 8，宽度仍越界。
 * 现在 minWidth/maxWidth 都收在 calc(100vw - 16px)，标签可省略、快捷键不收缩。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { placeFloating } from '../../src/components/floatPlacement';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8').replace(/\r\n/g, '\n');

describe('R863：右键菜单 280 档视口上限', () => {
  it('菜单宽度收在视口内，且按 border-box 计量', () => {
    const src = read('src/components/ContextMenu.tsx');
    expect(src).toContain("minWidth: 'min(280px, calc(100vw - 16px))'");
    expect(src).toContain("maxWidth: 'calc(100vw - 16px)'");
    expect(src).toContain("boxSizing: 'border-box'");
    expect(src).not.toContain('min-w-[280px]');
  });

  it('菜单行标签可省略，快捷键保留不收缩', () => {
    const src = read('src/components/ContextMenu.tsx');
    expect(src).toContain("minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'");
    // R990：提示块改次级色，并随行色在悬停/聚焦时升到 --text。
    expect(src).toContain("flex: 'none', color: 'var(--text-secondary)', fontSize: 'var(--fs-xs)'");
  });

  it('280 视口下 264 宽的菜单落在 8..272，不再出屏', () => {
    const p = placeFloating(10, 60, 264, 277, { left: 0, top: 0, right: 280, bottom: 720 }, { w: 280, h: 720 });
    expect(p.left).toBe(8);
    expect(p.left + 264).toBeLessThanOrEqual(280);
  });
});
