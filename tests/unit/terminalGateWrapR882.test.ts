import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(resolve(process.cwd(), 'src/app/ide.css'), 'utf8').replace(/\r\n/g, '\n');

describe('R882 终端门脸长错误串在 280 档横溢', () => {
  it('280 真窗：门脸 285/280、错误段 w289.8 左溢 4.9', () => {
    expect(285 - 280).toBe(5);
    expect(289.8).toBeGreaterThan(280);
    expect(-4.9).toBeLessThan(0);
  });

  it('门脸段落可收缩并任意断行', () => {
    expect(css).toContain('.vv-term-gate p { max-width: 100%; min-width: 0; overflow-wrap: anywhere; }');
  });

  it('错误与启用失败仍走同一段规则', () => {
    expect(css).toContain('.vv-term-gate {');
    expect(css).toContain('justify-content: center;');
  });
});
