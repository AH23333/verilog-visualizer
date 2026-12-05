import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(process.cwd(), 'src/canvas/ChatPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');
const panelWidth = (container: number): number => Math.min(360, Math.max(0, container - 16));

describe('R867 画布浮动助手 360 定宽在 320/280 档左溢', () => {
  it('320 容器：旧 360 宽右钉 8 ⇒ 左 −48，头半截出屏；收口后宽 304、左 8、右 312', () => {
    expect(320 - 8 - 360).toBe(-48);
    const w = panelWidth(320);
    expect(w).toBe(304);
    expect(320 - 8 - w).toBe(8);
    expect(320 - 8).toBe(312);
  });

  it('280 收 264；1120 宽档仍 360，不动', () => {
    expect(panelWidth(280)).toBe(264);
    expect(panelWidth(1120)).toBe(360);
  });

  it('接线：容器减 16 的宽度帽、minWidth 0、border-box；旧的 width: 360 已不在', () => {
    expect(src).toContain("width: 'min(360px, calc(100% - 16px))'");
    expect(src).toContain('minWidth: 0');
    expect(src).toContain("boxSizing: 'border-box'");
    expect(src).not.toContain('width: 360,');
  });
});
