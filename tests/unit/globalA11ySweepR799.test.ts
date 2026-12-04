import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const css = (): string => readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8').replace(/\r\n/g, '\n');

describe('R799–R802：全局可及性兜底', () => {
  it('R799 占位符不再半透明', () => {
    expect(css()).toMatch(/input::placeholder,\s*textarea::placeholder \{\s*color: var\(--text-muted\);\s*opacity: 1;\s*\}/);
  });

  it('R800 链接/输入/下拉/文本域/tabIndex 面都有焦点环', () => {
    const s = css();
    expect(s).toContain('a[href]:focus-visible,');
    expect(s).toContain('input:focus-visible,');
    expect(s).toContain('select:focus-visible,');
    expect(s).toContain('textarea:focus-visible,');
    expect(s).toContain("[tabindex]:not([tabindex='-1']):focus-visible {");
  });

  it('R801 hidden 压过内联 display', () => {
    expect(css()).toMatch(/\[hidden\] \{\s*display: none !important;\s*\}/);
  });

  it('R802 prefers-contrast: more 提边框与次要文字', () => {
    const s = css();
    expect(s).toContain('@media (prefers-contrast: more)');
    expect(s).toContain('border-color: var(--text) !important;');
    expect(s).toContain('--border-subtle: var(--border, var(--text-muted));');
  });
});
