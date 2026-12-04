import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = readFileSync(resolve(process.cwd(), 'src/app/BottomPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R719：问题组收起时 controls 不指向缺席节点', () => {
  it('组头只在展开时挂 aria-controls', () => {
    expect(src).toContain('aria-controls={collapsed ? undefined : `vv-bp-group-${gi}`}');
    expect(src).not.toContain('aria-controls={`vv-bp-group-${gi}`}');
  });

  it('展开时目标 id 与组头同源', () => {
    expect(src).toContain('id={`vv-bp-group-${gi}`}');
    expect(src).toContain('{!collapsed && (');
  });
});
