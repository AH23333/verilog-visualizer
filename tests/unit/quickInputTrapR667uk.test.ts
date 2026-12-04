import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/quickInput/QuickInputLayer.tsx'), 'utf8');

describe('R667uk：快速输入焦点陷阱只收真 Tab 停点', () => {
  it('tabindex=-1 / disabled / 隐藏结点不进 first-last', () => {
    const s = src();
    expect(s).toContain(").filter((el) => !el.hasAttribute('disabled')");
    expect(s).toContain('&& el.tabIndex >= 0');
    expect(s).toContain("&& !el.closest('[hidden], [aria-hidden=\"true\"]')");
    expect(s).not.toContain("'input,button,[tabindex]:not([tabindex=\"-1\"])'");
  });

  it('补上 select/textarea/链接，别让它们成为陷阱外的漏网', () => {
    expect(src()).toContain("'input, button, select, textarea, a[href], [tabindex]'");
  });
});
