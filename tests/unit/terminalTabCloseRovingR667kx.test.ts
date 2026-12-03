import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667kx：终端会话关闭钮随活动页走', () => {
  it('非活动会话的关闭钮退出 Tab 序，活动会话保留', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/TerminalPanel.tsx'), 'utf8');
    const close = s.match(/<button[^>]*data-workbench-term-close=\{m\.id\}[\s\S]*?>/);
    expect(close?.[0]).toContain('tabIndex={m.id === activeId ? 0 : -1}');
  });
});
