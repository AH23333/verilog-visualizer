import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R688：会话重命名保存忙碌期不夺焦', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8');

  it('保存钮用 aria-disabled，不挂原生 disabled', () => {
    expect(source).toContain('aria-disabled={renaming || !draft.trim() || undefined}');
    expect(source).not.toContain('disabled={renaming || !draft.trim()}');
  });

  it('空名/忙碌不进保存链，避免 aria-disabled 后 Enter 仍提交', () => {
    expect(source).toContain('if (!activeMeta || renaming || !draft.trim()) return;');
    expect(source).toContain("opacity: renaming || !draft.trim() ? 0.55 : 1");
  });
});
