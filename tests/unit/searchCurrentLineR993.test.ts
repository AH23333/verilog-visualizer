/**
 * R993：搜索侧栏当前命中行 `aria-current=true` 把整行底换成 `--ide-list-active`
 * （真窗 #04395e），行号仍是 `--ide-chrome-muted #9d9d9d`＝4.42:1。
 * 修：当前行的行号与截断省略号一起升到 `--ide-chrome-fg`（≈9.9:1）；
 * 非当前行仍保持 muted，不扩大改动面。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(resolve(process.cwd(), 'src/app/ide.css'), 'utf8').replace(/\r\n/g, '\n');

describe('R993 搜索当前命中行行号对比度', () => {
  it('当前行行号与截断号跟行文字升亮', () => {
    expect(css).toContain('.ide-search-hit[aria-current="true"] .ide-search-lineno,');
    expect(css).toContain('.ide-search-hit[aria-current="true"] .ide-search-cut { color: var(--ide-chrome-fg); }');
  });

  it('非当前行行号仍为次级灰', () => {
    expect(css).toContain('.ide-search-lineno { flex: none; color: var(--ide-chrome-muted);');
  });
});
