import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R849：280 档画布提示条给右侧圆钮留出侧轨', () => {
  it('宽度帽取 70% 与「整宽减 96px」的较小者', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/canvas/CanvasApp.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect(src).toContain("maxWidth: 'min(70%, calc(100% - 96px))'");
  });
});
