/**
 * R937：画布工具条 overflowX:auto，但滚动条被全局样式藏掉；鼠标纵向滚轮落在条上
 * scrollLeft 恒 0，280/320 档暂停之后的按钮鼠路不可达。修：非 passive wheel 监听，
 * 确横溢且纵向滚轮为主时把 deltaY 翻译成 scrollLeft。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const tsx = readFileSync(resolve(process.cwd(), 'src/canvas/CanvasToolbar.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R937：画布工具条滚轮横滚', () => {
  it('只对确有横溢的纵向滚轮翻译', () => {
    expect(tsx).toContain("el.addEventListener('wheel', onWheel, { passive: false });");
    expect(tsx).toContain('if (el.scrollWidth <= el.clientWidth) return;');
    expect(tsx).toContain('if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;');
    expect(tsx).toContain('el.scrollLeft = before + e.deltaY;');
  });

  it('监听挂在工具条本体', () => {
    expect(tsx).toContain('const barRef = useRef<HTMLDivElement>(null);');
    expect(tsx).toContain('ref={barRef}');
    expect(tsx).toContain("return () => el.removeEventListener('wheel', onWheel);");
  });
});
