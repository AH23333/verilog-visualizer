/**
 * R1041：侧栏宽度与底部面板高度拖拽的性能契约。
 * 拖拽帧只改 CSS 变量（浏览器做布局），⛔ 每帧 setState 重渲染整壳；
 * 松手那一拍才提交 React state 并落盘。安装包必须包含这两颗主人，
 * 否则用户仍会看到旧版「拖动一顿一顿」。
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const shell = readFileSync(join(process.cwd(), 'src/app/IdeShell.tsx'), 'utf8').replace(/\r\n/g, '\n');
const terminal = readFileSync(join(process.cwd(), 'src/app/TerminalPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');

function between(src: string, start: string, end: string): string {
  const a = src.indexOf(start);
  const b = src.indexOf(end, a + start.length);
  expect(a, `missing start: ${start}`).toBeGreaterThanOrEqual(0);
  expect(b, `missing end: ${end}`).toBeGreaterThan(a);
  return src.slice(a, b);
}

describe('R1041：布局拖拽只走 CSS 变量', () => {
  it('侧栏拖动帧不 setState，松手才提交', () => {
    const move = between(shell, 'const onResizeMove', 'const onResizeUp');
    expect(move).toContain("rootRef.current?.style.setProperty('--ide-side'");
    expect(move).not.toContain('setSideWidth');
    const up = between(shell, 'const onResizeUp', 'const onSideResizeKeyDown');
    expect(up).toContain('setSideWidth(finalW);');
  });

  it('底面板拖动帧不 setState，松手才提交', () => {
    const move = between(shell, 'const onPanelResizeMove', 'const onPanelResizeUp');
    expect(move).toContain("rootRef.current?.style.setProperty('--ide-panel-h'");
    expect(move).not.toContain('setPanelHeight');
    const up = between(shell, 'const onPanelResizeUp', 'const onPanelResizeKeyDown');
    expect(up).toContain('setPanelHeight(finalH);');
  });

  it('拖拽期间 sideFit effect 不抢回 CSS 变量', () => {
    expect(shell).toContain('const sideDrag = useRef<{ startX: number; startW: number; nextW: number; raf: number } | null>(null);');
    expect(shell).toContain('if (sideDrag.current) return;');
  });

  it('终端尺寸腿合并到尾帧，拖拽期不逐帧 reflow', () => {
    const ro = between(terminal, 'const ro = new ResizeObserver', 'ro.observe(el);');
    expect(ro).toContain('window.setTimeout');
    expect(ro).toContain('}, 80);');
    expect(ro).toContain('if (disposed || el.offsetWidth === 0) return;');
    expect(terminal).toContain('if (roFitTimer !== null) window.clearTimeout(roFitTimer);');
  });
});
