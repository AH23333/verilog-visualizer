import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(__dirname, '../../src/canvas/CanvasApp.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R908 子模块面包屑长名横向出屏', () => {
  it('容器收在画布内并给右上 AI 浮球留位', () => {
    expect(src).toContain("style={{ top: 56, maxWidth: 'calc(100% - 64px)', minWidth: 0, overflow: 'hidden'");
  });

  it('返回钮不参与收缩，顶层名与各级段可省略且带全称 title', () => {
    expect(src).toContain("padding: 0, flex: 'none' }}");
    expect(src).toContain('title={(circuitJson as any)?.name || entryBase}');
    expect(src).toContain("minWidth: 0, flex: 'none', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'");
    expect(src).toContain('title={seg}');
    expect(src).toContain("flex: '0 1 auto',");
    expect(src).toContain("overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', padding: '0 4px'");
  });
});
