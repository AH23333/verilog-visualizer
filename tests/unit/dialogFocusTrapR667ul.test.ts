import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/lib/useDialogFocus.ts'), 'utf8');

describe('R667ul：模态焦点环也排斥伪停点', () => {
  it('button[tabindex=-1] / hidden / inert 不再被 first-last 收编', () => {
    const s = src();
    expect(s).toContain('&& el.tabIndex >= 0');
    expect(s).toContain("&& !el.closest('[aria-hidden=\"true\"], [inert]')");
  });

  it('可见性过滤保留，空环仍回面板本身', () => {
    const s = src();
    expect(s).toContain('(el.offsetParent !== null || el === document.activeElement)');
    expect(s).toContain('root.focus();');
  });
});
