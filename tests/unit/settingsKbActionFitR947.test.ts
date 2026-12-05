/** R947：280 档快捷键表宽越过表体，行尾铅笔被裁到只剩 15px。 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');

describe('R947：窄档快捷键表收回行尾操作列', () => {
  it('容器 ≤270 时收内边距/标题列/操作列', () => {
    const css = readFileSync(join(REPO, 'src/app/ide.css'), 'utf8').replace(/\r\n/g, '\n');
    expect(css).toMatch(/@container ide-kb \(max-width: 270px\) \{[\s\S]*?\.ide-kb-head \{ padding-left: 8px; padding-right: 8px; \}/);
    expect(css).toMatch(/@container ide-kb \(max-width: 270px\) \{[\s\S]*?\.ide-kb-body \{ padding-left: 8px; padding-right: 8px; \}/);
    expect(css).toMatch(/@container ide-kb \(max-width: 270px\) \{[\s\S]*?\.ide-kb-table \.ide-kb-col-title \{ min-width: 7em; \}/);
    expect(css).toMatch(/@container ide-kb \(max-width: 270px\) \{[\s\S]*?\.ide-kb-col-act \{ width: 48px; \}/);
  });
});
