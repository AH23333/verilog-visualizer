import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/ExprGenDialog.tsx'), 'utf8');

describe('R667hf：表达式输出名输入框与标签关联', () => {
  it('label htmlFor 指到输入框 id', () => {
    const s = src();
    expect(s).toContain('<label htmlFor="expr-outname"');
    expect(s).toContain('<input id="expr-outname"');
  });
});
