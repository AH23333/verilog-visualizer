import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/TerminalPanel.tsx'), 'utf8');

describe('R667tt：终端页签 nested-interactive 治理', () => {
  it('role=tab 子树里没有按钮：关闭钮搬到 tablist 外', () => {
    const s = src();
    const at = s.indexOf('role="tab" aria-selected={m.id === activeId}');
    expect(at).toBeGreaterThan(0);
    const end = s.indexOf('</div>', s.indexOf('vv-term-tab-title', at));
    expect(s.slice(at, end)).not.toContain('<button');
    expect(s.indexOf('data-workbench-term-close-active')).toBeGreaterThan(end);
    expect(s).toContain('aria-keyshortcuts="Delete"');
  });

  it('Delete 键关当前页签，方向键在整条 tablist 里搬焦点', () => {
    const s = src();
    expect(s).toContain("else if (e.key === 'Delete')");
    expect(s).toContain('closeSession(m.id)');
    expect(s).toContain('focusAfterTerminalClose();');
    expect(s).toContain("e.currentTarget.closest('[role=\"tablist\"]')?.querySelectorAll<HTMLElement>('[data-workbench-term-tab]')");
  });
});
