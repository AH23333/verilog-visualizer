import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R790：画布仿真速度滑杆有稳定可及名', () => {
  it('range 带 aria-label，不靠外层 label 文案碰运气', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/canvas/CanvasToolbar.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect(s).toMatch(/aria-valuetext=\{`\$\{speedMs\} ms`\}\s+aria-label=\{t\('仿真速度'\)\}/);
  });
});
