import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R692：分叉/删除确认忙碌期不夺焦', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8');

  it('确认钮用 aria-disabled，不挂原生 disabled', () => {
    expect(source).toContain('const mutationBlocked = submitting || busy ||');
    expect(source).toContain('aria-disabled={mutationBlocked || undefined}');
    expect(source).not.toContain('disabled={submitting || busy || (mutationPanel ===');
  });

  it('忙碌时点击短路，灰态/手型同步', () => {
    expect(source).toContain('if (!mutationBlocked) void submitMutation(mutationPanel);');
    expect(source).toContain('opacity: mutationBlocked ? 0.55 : 1');
  });
});
