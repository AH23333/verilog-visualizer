import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667lo：沙盒文件夹行管辖子树', () => {
  const src = () => readFileSync(resolve(process.cwd(), 'src/components/SandboxFileTree.tsx'), 'utf8');

  it('展开时 aria-controls 指向 role=group 子树，折叠时不指', () => {
    const s = src();
    expect(s).toContain('const childGroupId = `sb-children-${encodeURIComponent(child.path)}`;');
    expect(s).toContain('aria-controls={isCollapsed ? undefined : childGroupId}');
    expect(s).toContain('<div role="group" id={childGroupId}>');
  });
});
