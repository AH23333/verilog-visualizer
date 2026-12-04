import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667ly：标题栏菜单补管辖域', () => {
  it('根钮展开时指向对应下拉，下拉按根 id 命名', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/TitleBar.tsx'), 'utf8');
    expect(s).toContain('aria-controls={open === id ? `vv-tb-menu-${id}` : undefined}');
    expect(s).toContain('id={`vv-tb-menu-${id}`}');
  });
});
