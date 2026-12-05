import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = (p: string): string => readFileSync(resolve(process.cwd(), p), 'utf8').replace(/\r\n/g, '\n');
const stripComments = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

describe('R906：搜索结果不再把按钮塞进 listbox', () => {
  it('清单是 group，命中是原生 button＋aria-current', () => {
    const sv = stripComments(src('src/app/SearchView.tsx'));
    expect(sv).toContain('role="group"');
    expect(sv).toContain('data-workbench-search-list');
    expect(sv).not.toContain('role="listbox"');
    expect(sv).not.toContain('role="option"');
    expect(sv).not.toContain('aria-activedescendant');
    expect(sv).toContain('<button\n                      type="button"\n                      id={`ide-search-opt-${optIndex}`}');
    expect(sv).toContain("aria-current={optIndex === hitCur ? 'true' : undefined}");
  });

  it('高亮跟随 aria-current，CSS 不再等 aria-selected', () => {
    const css = src('src/app/ide.css');
    expect(css).toContain('.ide-search-hit[aria-current="true"]');
    expect(css).not.toContain('.ide-search-hit[aria-selected="true"]');
  });
});
