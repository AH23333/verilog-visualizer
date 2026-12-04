import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R768：画布临时会话记录进入 live region', () => {
  it('消息流容器为 role=log', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/canvas/ChatPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect(s).toMatch(/data-vv-chat-review-epoch=\{reviewEpoch\}\s*role="log"\s*aria-live="polite"/);
  });
});
