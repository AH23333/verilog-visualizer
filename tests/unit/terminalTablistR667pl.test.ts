import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667pl：终端会话 tablist 只装 tab', () => {
  it('新建终端钮移出 tablist，空会话不挂 tablist 角色', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/TerminalPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect(s).toContain("role={tabs.length ? 'tablist' : undefined}");
    const listEnd = s.indexOf('        </div>\n        {activeTab && (');
    expect(listEnd).toBeGreaterThan(-1);
    const newBtn = s.indexOf('data-workbench-terminal-new', listEnd);
    expect(newBtn).toBeGreaterThan(listEnd);
  });
});
