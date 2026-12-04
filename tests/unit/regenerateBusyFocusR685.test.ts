import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R685：重新生成忙碌期不夺焦', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8');

  it('branchDisabled 时用 aria-disabled，不挂原生 disabled', () => {
    expect(source).toContain('aria-disabled={branchDisabled || undefined}');
    expect(source).not.toContain('disabled={branchDisabled}');
  });

  it('忙碌时点击短路，焦点留在重新生成钮', () => {
    expect(source).toContain('if (!branchDisabled) branch.regenerate(messageId);');
  });
});
