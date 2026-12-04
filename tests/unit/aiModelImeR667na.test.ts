import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667na：AI 面板模型输入让位输入法', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8');

  it('模型框 Enter 失焦前判组合态', () => {
    const i = src.indexOf('data-workbench-ai-model');
    const handler = src.slice(i, src.indexOf('/>', i));
    expect(handler).toContain("if (e.key === 'Enter' && !imeComposing(e.nativeEvent))");
    expect(handler).toContain('blur()');
  });
});
