import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R791：沙盒仿真速度滑杆有稳定可及名', () => {
  it('range 带 aria-label', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/components/SandboxToolbar.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect(s).toMatch(/aria-valuetext=\{`\$\{settings\.simSpeedMs\} ms`\}\s+aria-label=\{t\('仿真速度'\)\}/);
  });
});
