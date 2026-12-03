import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/SandboxCanvas.tsx'), 'utf8');

describe('R667kn：便签编辑框具名', () => {
  it('textarea 有「编辑便签」可读名', () => {
    expect(src()).toMatch(/data-note-edit=""\s+aria-label=\{t\('编辑便签'\)\}/);
  });
});
