import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/SettingsWorkbench.tsx'), 'utf8');

describe('R667um：设置层焦点环与模态同口径', () => {
  it('按钮/输入的 tabindex=-1 与 aria-hidden/inert 子树不参与首尾回绕', () => {
    const s = src();
    expect(s).toContain(')).filter((el) => (el.offsetParent !== null || el === document.activeElement)');
    expect(s).toContain('&& el.tabIndex >= 0');
    expect(s).toContain("&& !el.closest('[aria-hidden=\"true\"], [inert]')");
  });

  it('空环仍回面板，Shift+Tab 从面板根回末项的逻辑不动', () => {
    const s = src();
    expect(s).toContain('if (stops.length === 0) { e.preventDefault(); root.focus(); return; }');
    expect(s).toContain("if (e.shiftKey && (at === first || at === root)) { e.preventDefault(); last.focus(); }");
  });
});
