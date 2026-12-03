import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/SandboxSidebar.tsx'), 'utf8');

describe('R667jy：沙盒侧栏子电路展开可键盘操作', () => {
  it('Enter/Space 对子电路行切换展开，不只是一键定位', () => {
    const s = src();
    expect(s).toContain("if (e.key === 'Enter' || e.key === ' ') {");
    expect(s).toContain('if (isSub) {');
    expect(s).toContain('aria-controls={isSub ? `sbx-sub-${c.id}` : undefined}');
    expect(s).toContain('id={`sbx-sub-${c.id}`}');
  });
});
