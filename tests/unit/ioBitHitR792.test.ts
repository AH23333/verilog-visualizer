import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R792：IOPanel 位格 15px 视觉＋25px 命中区', () => {
  const css = (): string => readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8').replace(/\r\n/g, '\n');
  const tsx = (): string => readFileSync(resolve(process.cwd(), 'src/components/IOPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('位格按钮定位为 relative，伪元素有锚点', () => {
    expect(tsx()).toContain("position: 'relative',\n              width: 15, height: 15");
  });

  it('透明伪元素外扩 5px，命中面 25×25', () => {
    expect(css()).toContain('[data-io-bit]::after {');
    expect(css()).toContain('inset: -5px;');
  });
});
