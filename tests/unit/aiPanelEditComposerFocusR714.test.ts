import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R714：AI 面板编辑钮与输入框状态变化不夺焦', () => {
  it('消息编辑钮改 aria-disabled，进入编辑态后点击短路', () => {
    expect(src).toContain('aria-disabled={branchDisabled || editing || undefined}');
    expect(src).toContain('if (!branchDisabled && !editing) beginEdit();');
    expect(src).not.toContain('disabled={branchDisabled || editing}');
  });

  it('无宿主时输入框改只读 + aria-disabled，保住输入焦点', () => {
    expect(src).toContain('readOnly={noHost || !canSend}');
    expect(src).toContain('aria-disabled={noHost || undefined}');
    expect(src).not.toContain('disabled={noHost}');
  });
});
