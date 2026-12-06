import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R1034：全局过渡不再动画布局属性', () => {
  const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8').replace(/\r\n/g, '\n');

  it('按钮只过渡外观属性', () => {
    expect(css).toContain('transition: background-color var(--transition-fast), color var(--transition-fast),');
    expect(css).toContain('border-color var(--transition-fast), box-shadow var(--transition-fast),');
    expect(css).toMatch(/button \{[\s\S]*?transition: background-color var\(--transition-fast\)/);
  });

  it('输入/下拉/文本域只过渡外观属性', () => {
    expect(css).toMatch(/input, select, textarea \{[\s\S]*?transition: background-color var\(--transition-fast\)/);
  });

  it('活动栏也不再 transition: all', () => {
    expect(css).toMatch(/\.activity-btn \{[\s\S]*?transition: background-color var\(--transition-fast\)/);
  });

  it('源码里不再有生效的 transition: all', () => {
    const code = css.replace(/\/\*[\s\S]*?\*\//g, '');
    expect(code).not.toMatch(/transition:\s*all\b/);
  });
});
