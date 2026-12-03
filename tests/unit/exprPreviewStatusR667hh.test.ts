import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/ExprGenDialog.tsx'), 'utf8');

describe('R667hh：表达式实时校验结果会被屏读播报', () => {
  it('错误与成功预览都是 polite 状态区', () => {
    const s = src();
    expect(s).toContain('data-expr-preview role="status" aria-live="polite"');
    expect(s).toContain('data-expr-error role="status" aria-live="polite"');
  });
});
