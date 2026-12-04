import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R694：消息编辑框忙碌期不夺焦', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8');

  it('分支忙碌时编辑框改 readOnly，不再原生 disabled', () => {
    const at = source.indexOf('data-workbench-ai-message-edit-editor');
    const block = source.slice(at, source.indexOf('data-workbench-ai-message-edit-cancel'));
    expect(block).toContain('readOnly={branch?.busy}');
    expect(block).toContain('aria-busy={branch?.busy || undefined}');
    expect(block).not.toContain('disabled={branch?.busy}');
  });

  it('保存链仍有 branch.busy 闸，只读期不会误提交', () => {
    expect(source).toContain('if (unchanged || !branch || branch.busy) return;');
  });
});
