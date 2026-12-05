/**
 * R994：大纲当前行 `.ide-outline-row-active` 底色 `--ide-list-active`
 * （真窗 #04395e），行号与符号图标仍是 `--ide-chrome-muted #9d9d9d`＝4.42:1。
 * 修：当前行的行号/图标跟行文字一起升到 `--ide-chrome-fg`；非当前行保持 muted。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(resolve(process.cwd(), 'src/app/ide.css'), 'utf8').replace(/\r\n/g, '\n');

describe('R994 大纲当前行行号/图标对比度', () => {
  it('当前行元数据升到正文色', () => {
    expect(css).toContain('.ide-outline-row-active .codicon,');
    expect(css).toContain('.ide-outline-row-active .ide-outline-line { color: var(--ide-chrome-fg); }');
  });

  it('非当前行元数据仍为 muted', () => {
    expect(css).toContain('.ide-outline-row .codicon { flex: none; font-size: 14px; color: var(--ide-chrome-muted); }');
    expect(css).toContain('.ide-outline-line { flex: none; color: var(--ide-chrome-muted); font-size: 11px; }');
  });
});
