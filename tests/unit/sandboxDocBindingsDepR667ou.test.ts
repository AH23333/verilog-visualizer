import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = readFileSync(resolve(process.cwd(), 'src/components/SandboxCanvas.tsx'), 'utf8');

describe('R667ou：文档绑定通道只认 initialBindings 这一颗输入', () => {
  it('先摘 docInitialBindings，再在 effect 里用', () => {
    expect(src).toContain('const docInitialBindings = doc?.initialBindings;');
    expect(src).toContain('if (!docInitialBindings) return;');
    expect(src).toContain('partBindings: { ...docInitialBindings }');
    expect(src).toContain('}, [docInitialBindings]);');
  });
});
