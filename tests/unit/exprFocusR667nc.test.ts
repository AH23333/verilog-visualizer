import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667nc：表达式生成框焦点环', () => {
  const tsx = readFileSync(resolve(process.cwd(), 'src/components/ExprGenDialog.tsx'), 'utf8');
  const css = readFileSync(resolve(process.cwd(), 'src/app/ide.css'), 'utf8');

  it('两个输入挂同一焦点类，样式不再清 outline', () => {
    expect((tsx.match(/className="vv-expr-input"/g) ?? []).length).toBe(2);
    expect(tsx).not.toContain("outline: 'none'");
  });

  it('样式表给出可见焦点环', () => {
    expect(css).toContain('.vv-expr-input:focus-visible');
    expect(css).toContain('outline-offset: 1px');
  });
});
