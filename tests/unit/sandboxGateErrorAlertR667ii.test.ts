import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/SandboxCanvas.tsx'), 'utf8');

describe('R667ii：沙盒门错误对屏读报警', () => {
  it('gateError 浮条 role=alert', () => {
    expect(src()).toContain('<div role="alert" style={{ position: \'absolute\', top: 52, left: 10');
  });
});
