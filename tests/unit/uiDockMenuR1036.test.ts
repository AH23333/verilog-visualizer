import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(process.cwd());
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');

function between(src: string, start: string, end: string): string {
  const a = src.indexOf(start);
  const b = src.indexOf(end, a + start.length);
  expect(a, `missing start: ${start}`).toBeGreaterThanOrEqual(0);
  expect(b, `missing end: ${end}`).toBeGreaterThan(a);
  return src.slice(a, b);
}

describe('R1036 UI 坞空场与菜单下拉', () => {
  it('AI 坞空场没有锚点也必须补开，不再提前 return', () => {
    const src = read('src/app/IdeShell.tsx');
    const block = between(src, 'const addAuxPanel = (dock: DockviewApi): void => {', '\n};');
    expect(block).not.toContain('if (!anchor) return');
    // R1038：空场不再直接 addPanel(base) 铺满整行（会把侧栏判成 starved）；改成先立空编辑组锚。
    expect(block).not.toContain('dock.addPanel(base);');
    expect(block).toContain('const host = dock.groups[0] ?? dock.addGroup();');
    expect(block).toContain('referenceGroup: host');
    expect(block).toContain('initialWidth: AI_PANEL_WIDTH');
    expect(block).not.toContain('.api.group.api.setSize');
  });

  it('layout 事件同一帧合并成一拍，避免一次开格把整壳重渲染多次', () => {
    const src = read('src/app/IdeShell.tsx');
    const block = between(src, 'const ev = api.onDidLayoutChange(bump);', 'return () => { ev.dispose();');
    expect(block.length).toBeGreaterThan(0);
    const guard = between(src, 'const bump = (): void => {', '};');
    expect(guard).toContain('if (raf) return;');
    expect(guard).toContain('requestAnimationFrame');
    expect(guard).toContain('setAuxTick');
  });

  it('标题栏拖拽闸必须排除菜单下拉层，滚动条/分隔线不拖整窗', () => {
    const src = read('src/app/TitleBar.tsx');
    const block = between(src, 'const dragGap = (target: EventTarget | null): boolean => {', '\n  };');
    expect(block).toContain('.tb-dropdown');
  });
});
