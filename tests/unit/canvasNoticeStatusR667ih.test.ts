import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/canvas/CanvasApp.tsx'), 'utf8');

describe('R667ih：画布提示条可播报', () => {
  it('data-canvas-notice 是 polite 状态区', () => {
    expect(src()).toContain('data-canvas-notice role="status" aria-live="polite"');
  });
});
