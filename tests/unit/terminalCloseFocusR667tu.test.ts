import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/TerminalPanel.tsx'), 'utf8');

describe('R667tu：终端关闭后的焦点归位', () => {
  it('closeSession 回报是否真关（取消/不在册＝false）', () => {
    const s = src();
    expect(s).toContain('const closeSession = async (id: number): Promise<boolean> => {');
    expect(s).toContain('if (!m) return false;');
    expect(s).toContain('if (!ok) return false;');
    expect(s).toContain('return true;');
  });

  it('Delete 与关闭当前会话钮都在真关后还焦', () => {
    const s = src();
    expect(s.match(/\.then\(\(closed\) => \{ if \(closed\) focusAfterTerminalClose\(\); \}\)/g)).toHaveLength(2);
  });

  it('还焦顺序：新活动页签 → 任一颗页签 → 新建终端', () => {
    const s = src();
    const arm = s.slice(s.indexOf('const focusAfterTerminalClose'), s.indexOf('const focusAfterTerminalClose') + 600);
    expect(arm).toContain("[data-workbench-term-tab][aria-selected=\"true\"]");
    expect(arm).toContain("document.querySelector<HTMLElement>('[data-workbench-term-tab]')");
    expect(arm).toContain("document.querySelector<HTMLElement>('[data-workbench-terminal-new]')");
    expect(arm).toContain('.focus()');
  });
});
