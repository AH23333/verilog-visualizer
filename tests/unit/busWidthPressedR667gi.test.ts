import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/BusWidthDialog.tsx'), 'utf8');

describe('R667gi：位宽方案两个选择组报出选中态', () => {
  it('总线位宽与每组位宽都用 aria-pressed 报当前选择', () => {
    const s = src();
    expect(s).toContain('aria-pressed={tw === total}');
    expect(s).toContain('aria-pressed={w === groupWidth}');
  });
});
