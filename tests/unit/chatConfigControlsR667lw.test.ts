import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667lw：画布聊天配置折叠补管辖域', () => {
  it('配置收起钮指向配置容器，容器有对应 id', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/canvas/ChatPanel.tsx'), 'utf8');
    expect(s).toContain('aria-controls="vv-chat-ai-config"');
    expect(s).toContain('id="vv-chat-ai-config"');
  });
});
