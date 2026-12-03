import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/PartSearchDialog.tsx'), 'utf8');

describe('R667hb：部件搜索结果可上下键走位', () => {
  it('输入框↓进首条，结果行上下/Home/End 走位且聚焦有底色', () => {
    const s = src();
    expect(s).toContain("if (e.key === 'ArrowDown') { e.preventDefault(); focusResult('first'); }");
    expect(s).toContain("focusResult(1)");
    expect(s).toContain("focusResult(-1)");
    expect(s).toContain("focusResult('last')");
    expect(s).toContain('onFocus={(e) => { (e.currentTarget as HTMLElement).style.background');
  });
});
