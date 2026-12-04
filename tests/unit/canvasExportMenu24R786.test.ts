import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R786：画布导出菜单项 24px 点击地板', () => {
  it('导出下拉三颗菜单项都带 minHeight: 24', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/canvas/CanvasToolbar.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect(s).toMatch(/display: 'block', width: '100%', textAlign: 'left', padding: '5px 10px', minHeight: 24,/);
  });
});
