import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/FsmTableModal.tsx'), 'utf8');

describe('R667gp：状态机校验失败会被屏读立即报出', () => {
  it('底栏错误区在有错时是 alert', () => {
    const s = src();
    expect(s).toContain("role={err ? 'alert' : undefined}");
    expect(s).toContain("aria-live={err ? 'assertive' : undefined}");
  });
});
