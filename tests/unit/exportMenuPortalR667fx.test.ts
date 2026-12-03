import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = (): string => readFileSync(resolve(process.cwd(), 'src/canvas/CanvasToolbar.tsx'), 'utf8');

describe('R667fx：导出下拉不被工具条横滚裁掉', () => {
  it('菜单挂 body 的 fixed 浮层，不再留在 overflowY:hidden 的工具条里', () => {
    const ct = src();
    expect(ct).toContain("import { createPortal } from 'react-dom';");
    expect(ct).toContain('createPortal(');
    expect(ct).toContain('document.body,');
    expect(ct).toContain("position: 'fixed'");
    expect(ct).toContain('zIndex: 1000');
    expect(ct, '旧绝对定位仍挂在工具条盒里').not.toContain("position: 'absolute', top: 'calc(100% + 4px)'");
  });

  it('点外收起同时认触发钮与 portal 菜单；键盘环走菜单自身 ref', () => {
    const ct = src();
    expect(ct).toContain('!exportBoxRef.current?.contains(node) && !exportMenuRef.current?.contains(node)');
    expect(ct).toContain('exportMenuRef.current?.querySelectorAll<HTMLButtonElement>');
  });
});
