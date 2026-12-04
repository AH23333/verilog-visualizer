import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667mg：独立画布主地标', () => {
  it('画布窗口根提供 main 地标与可访问名', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/canvas/CanvasApp.tsx'), 'utf8');
    expect(s).toContain('role="main" aria-label={t(\'电路画布\')}');
  });
});
