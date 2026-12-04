import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R701：会话重命名输入框与取消钮忙碌不夺焦', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8');
  const at = source.indexOf('data-workbench-ai-thread-rename-input');
  const block = source.slice(at, source.indexOf('data-workbench-ai-thread-rename-save'));

  it('输入框改 readOnly，提交期焦点留在框内', () => {
    expect(block).toContain('readOnly={renaming}');
    expect(block).toContain('aria-busy={renaming || undefined}');
    expect(block).not.toContain('disabled={renaming}');
  });

  it('取消钮改 aria-disabled，提交期点击不关窗', () => {
    expect(block).toContain('data-workbench-ai-thread-rename-cancel="" aria-disabled={renaming || undefined}');
    expect(block).toContain('onClick={() => { if (!renaming) closePanel(); }}');
  });
});
