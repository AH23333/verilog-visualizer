import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R798：输入/下拉全局 24px 地板', () => {
  const css = (): string => readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8').replace(/\r\n/g, '\n');

  it('文本类 input 与 select 有 min-height 24', () => {
    expect(css()).toContain("input:not([type='checkbox']):not([type='radio']):not([type='range']):not([type='color']),");
    expect(css()).toMatch(/input:not\(\[type='checkbox'\]\)[\s\S]*?select \{\s*min-height: 24px;\s*\}/);
  });

  it('复选框/单选/滑杆/取色器被排除', () => {
    const s = css();
    expect(s).toContain(":not([type='checkbox'])");
    expect(s).toContain(":not([type='radio'])");
    expect(s).toContain(":not([type='range'])");
    expect(s).toContain(":not([type='color'])");
  });
});
