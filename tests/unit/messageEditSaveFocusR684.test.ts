import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R684：消息编辑保存后焦点还给编辑钮', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8');

  it('保存成功与取消共走 refocusEditButton', () => {
    expect(source).toContain('const refocusEditButton = (): void => {');
    expect(source).toContain('if (branch.edit(messageId, draft)) {');
    expect(source).toContain('refocusEditButton();');
  });

  it('保存成功先收起编辑框，再下一帧还焦', () => {
    const at = source.indexOf('const saveEdit = (): void => {');
    const block = source.slice(at, at + 420);
    expect(block).toContain('setEditing(false);');
    expect(block).toContain('refocusEditButton();');
  });
});
