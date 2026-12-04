import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R733：画布聊天停止重试与配置钮回到 24px 点击地板', () => {
  const src = (): string => readFileSync(resolve(process.cwd(), 'src/canvas/ChatPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('停止重试/停止恢复/API 配置三颗都带 24px 下限', () => {
    const s = src();
    for (const anchor of ['data-workbench-ai-stop-retry', 'data-workbench-ai-stop-recover', 'data-workbench-ai-config-toggle']) {
      expect(s).toMatch(new RegExp(`${anchor}[\\s\\S]{0,320}?minHeight: 24`));
    }
    expect(s).not.toContain("padding: '2px 7px'");
  });

  it('Aider 模型输入框抬到 24px', () => {
    expect(src()).toContain("height: 24, boxSizing: 'border-box', padding: '2px 6px'");
  });
});
