import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R780：画布工具条一排按钮 24px 点击地板', () => {
  it('共享 FIT 带 minHeight: 24，七颗按钮一起抬起', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/canvas/CanvasToolbar.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect(s).toContain('const FIT = { whiteSpace: \'nowrap\', flexShrink: 0, minHeight: 24 } as const;');
    expect((s.match(/\.\.\.FIT,/g) ?? []).length).toBeGreaterThanOrEqual(7);
  });
});
