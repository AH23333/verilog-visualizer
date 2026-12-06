import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R1028：非预设每组位宽也要有当前值选中态', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/components/BusWidthDialog.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('当前组宽不在 1/2/4/8 时补进钮列', () => {
    expect(src).toContain('const groupWidths = widths.includes(groupWidth) ? widths : [...widths, groupWidth].sort((a, b) => a - b);');
    expect(src).toContain('{groupWidths.map(w => (');
  });

  it('组宽钮沿用同一颗 aria-pressed 选中臂', () => {
    expect(src).toContain('aria-pressed={w === groupWidth}');
    expect(src).toContain('onClick={() => onGroupWidth(w)}');
  });
});
