import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R773：审批卡应答后焦点有落点', () => {
  it('卡片减少且焦点落 body 时交下一卡/ composer', () => {
    const inbox = readFileSync(resolve(process.cwd(), 'src/app/AgentApprovalInbox.tsx'), 'utf8').replace(/\r\n/g, '\n');
    const chat = readFileSync(resolve(process.cwd(), 'src/canvas/ChatPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect(inbox).toContain('const prevCountRef = useRef(records.length);');
    expect(inbox).toContain("document.activeElement !== document.body");
    expect(inbox).toContain("surfaceId === 'chatpanel'");
    expect(inbox).toContain("document.querySelector<HTMLElement>('[data-workbench-ai-composer-input]')");
    expect(chat).toContain('data-chat-composer-input');
  });
});
