import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667mv：表达式生成框让位输入法', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/components/ExprGenDialog.tsx'), 'utf8');

  it('表达式与输出名两个输入都先判组合态', () => {
    const guards = src.match(/if \(imeComposing\(e\.nativeEvent\)\) return;/g) ?? [];
    expect(guards.length).toBe(2);
    const expr = src.slice(src.indexOf('data-expr-input'), src.indexOf('data-expr-outname'));
    expect(expr.indexOf('imeComposing')).toBeLessThan(expr.indexOf("e.key === 'Enter'"));
  });
});
