import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667md：管理菜单补管辖域', () => {
  const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

  it('上下文菜单按 menuId 落稳定 id；齿轮展开时指向管理菜单', () => {
    expect(read('src/components/ContextMenu.tsx')).toContain('id={menuId ? `vv-menu-${menuId}` : undefined}');
    expect(read('src/app/IdeShell.tsx')).toContain("aria-controls={gearMenu ? 'vv-menu-ide-gear-menu' : undefined}");
    expect(read('src/app/IdeShell.tsx')).toContain('menuId="ide-gear-menu"');
  });
});
