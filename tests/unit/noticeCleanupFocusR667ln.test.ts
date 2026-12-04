import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667ln：通知中心卸载用捕获元素还焦', () => {
  const src = () => readFileSync(resolve(process.cwd(), 'src/app/StatusBar.tsx'), 'utf8');

  it('effect 开头捕获 panel/bell，cleanup 不再读可能被清空的 ref', () => {
    const s = src();
    expect(s).toMatch(/const panel = panelRef\.current;\s+const bell = bellRef\.current;/);
    expect(s).toContain('if (panel?.contains(document.activeElement)) bell?.focus();');
  });
});
