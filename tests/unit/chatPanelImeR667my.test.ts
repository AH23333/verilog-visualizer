import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667my：画布聊天输入让位输入法', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/canvas/ChatPanel.tsx'), 'utf8');

  it('消息框 Enter 发送前判组合态，避免确认候选直接发送半截消息', () => {
    const i = src.indexOf("aria-label={t('消息')}");
    const handler = src.slice(i, src.indexOf('placeholder={busy', i));
    expect(handler).toContain("if (e.key === 'Enter' && !imeComposing(e.nativeEvent)) void send();");
  });

  it('模型框 Enter 失焦前判组合态', () => {
    const i = src.indexOf('data-workbench-ai-model');
    const handler = src.slice(i, src.indexOf('<button', i));
    expect(handler).toContain("if (e.key === 'Enter' && !imeComposing(e.nativeEvent))");
  });
});
