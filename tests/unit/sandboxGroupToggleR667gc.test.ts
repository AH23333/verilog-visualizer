import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/SandboxSidebar.tsx'), 'utf8');

describe('R667gc：部件分组折叠头可 Tab 到、可回车/空格', () => {
  it('分组头有 button 角色、tabIndex、aria-expanded 与键盘处理', () => {
    const s = src();
    const block = s.slice(s.indexOf('<div\n                onClick={() => toggleGroup(group.group)}'), s.indexOf('data-testid="group-toggle"'));
    expect(block).toContain('role="button"');
    expect(block).toContain('tabIndex={0}');
    expect(block).toContain('aria-expanded={open}');
    expect(block).toContain("e.key === 'Enter' || e.key === ' '");
    expect(block).toContain('toggleGroup(group.group)');
  });
});
