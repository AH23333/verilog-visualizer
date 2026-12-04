import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = (): string => readFileSync(resolve(process.cwd(), 'src/components/SandboxSidebar.tsx'), 'utf8');

describe('R667up：沙盒侧栏折叠子图不再指向不存在的子树', () => {
  it('aria-controls 只在子树真挂载时给出', () => {
    const s = src();
    expect(s).toContain('aria-controls={open ? `sbx-sub-${c.id}` : undefined}');
    expect(s).not.toContain('aria-controls={isSub ? `sbx-sub-${c.id}` : undefined}');
  });

  it('展开态与子树挂载同源', () => {
    const s = src();
    expect(s).toContain('aria-expanded={open}');
    expect(s).toContain('{isSub && open && (');
    expect(s).toContain('id={`sbx-sub-${c.id}`}');
  });
});