import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/ExprGenDialog.tsx'), 'utf8');

describe('R667hi：部件名非法提示可被屏读播报', () => {
  it('名字错误行是 polite 状态区', () => {
    expect(src()).toContain('data-expr-gate-err role="status" aria-live="polite"');
  });
});
