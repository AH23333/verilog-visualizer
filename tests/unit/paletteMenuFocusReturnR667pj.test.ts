import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667pj：命令面板关闭焦点归还菜单钮', () => {
  it('开单前把 menuitem 归还目标上提到 data-titlebar-menu-btn', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/IdeShell.tsx'), 'utf8');
    expect(s).toContain("a.closest<HTMLElement>('[data-titlebar-menu]')");
    expect(s).toContain("document.querySelector<HTMLElement>(`[data-titlebar-menu-btn=\"${menuId}\"]`)");
  });
});
