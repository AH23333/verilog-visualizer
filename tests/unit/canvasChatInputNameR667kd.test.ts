import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/canvas/ChatPanel.tsx'), 'utf8');

describe('R667kd：画布聊天输入具名', () => {
  it('聊天输入框有稳定的「消息」可读名，不靠会变的 placeholder', () => {
    expect(src()).toMatch(/<input\b[^>]*aria-label=\{t\('消息'\)\}/);
  });
});
