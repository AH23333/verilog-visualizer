import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667nb：部件搜索框焦点环', () => {
  const tsx = readFileSync(resolve(process.cwd(), 'src/components/PartSearchDialog.tsx'), 'utf8');
  const css = readFileSync(resolve(process.cwd(), 'src/app/ide.css'), 'utf8');

  it('输入不再内联清零 outline，改挂可聚焦样式类', () => {
    expect(tsx).toContain('className="vv-part-search-input"');
    const i = tsx.indexOf('data-part-search-input');
    expect(tsx.slice(i, tsx.indexOf('placeholder={t(', i))).not.toContain("outline: 'none'");
  });

  it('样式表给出可见焦点环', () => {
    expect(css).toContain('.vv-part-search-input:focus-visible');
    expect(css).toContain('outline-offset: -1px');
  });
});
