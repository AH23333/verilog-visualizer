import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R776：聊天「回到底部」补 24px 点击地板', () => {
  it('悬浮钮带 minHeight: 24', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/canvas/ChatPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect(s).toMatch(/data-chat-follow-latest[^>]*style=\{\{ position: 'sticky'[^}]*minHeight: 24/);
  });
});
