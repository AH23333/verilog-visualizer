import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8').replace(/\r\n/g, '\n');

describe('R716：aria-disabled 统一灰态', () => {
  it('按钮/输入/下拉/文本域都吃灰态与禁用光标', () => {
    const block = css.slice(css.indexOf("button[aria-disabled='true']"), css.indexOf('}', css.indexOf("button[aria-disabled='true']")) + 1);
    expect(block).toContain("input[aria-disabled='true']");
    expect(block).toContain("select[aria-disabled='true']");
    expect(block).toContain("textarea[aria-disabled='true']");
    expect(block).toContain('opacity: 0.4;');
    expect(block).toContain('cursor: not-allowed;');
  });

  it('不设 pointer-events:none，焦点保留仍可 Tab 到达', () => {
    const at = css.indexOf("button[aria-disabled='true']");
    const block = css.slice(at, css.indexOf('}', at) + 1);
    expect(block).not.toContain('pointer-events');
  });
});
