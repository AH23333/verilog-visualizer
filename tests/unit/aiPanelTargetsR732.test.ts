import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R732：AI 面板零星小按钮回到 24px 点击地板', () => {
  const src = (): string => readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('状态重试/模型恢复/停止重试/停止恢复/搜索重试五颗都带 24px 下限', () => {
    const s = src();
    for (const anchor of [
      'data-workbench-ai-status-retry',
      'data-workbench-ai-model-revert',
      'data-workbench-ai-stop-retry',
      'data-workbench-ai-stop-recover',
      'data-workbench-ai-thread-search-retry',
    ]) {
      expect(s).toMatch(new RegExp(`${anchor}[\\s\\S]{0,320}?minHeight: 24`));
    }
  });

  it('模型输入框也不再只有一行字高', () => {
    expect(src()).toContain("height: 24, boxSizing: 'border-box', fontSize: 11, padding: '1px 6px'");
  });
});
