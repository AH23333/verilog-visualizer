import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R1027：非预设总线位宽也要有当前值选中态', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/components/BusWidthDialog.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('当前值不在 1/2/4/8/16/32 时补进钮列', () => {
    expect(src).toContain('const totals = TOTALS.includes(total) ? TOTALS : [...TOTALS, total].sort((a, b) => a - b);');
    expect(src).toContain('{totals.map(tw => (');
  });

  it('补进的当前值仍用同一颗 aria-pressed 选中臂', () => {
    expect(src).toContain('aria-pressed={tw === total}');
    expect(src).toContain('onClick={() => { onTotal(tw);');
  });

  it('预设范围内不额外长按钮', () => {
    expect(src).toContain('TOTALS.includes(total) ? TOTALS');
  });
});
