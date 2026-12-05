/**
 * R918：命令面板「转到文件」长路径被 ellipsis 截断后没有 title。真窗 app.html +
 * 154 字文件名，Ctrl+P：1120/800 档 `.vv-palette-title` 宽 550、scrollWidth 1011，
 * 悬停不给全名。修：标题 span 补 `title={item.title}`（文件/符号/命令三种 item 都有该字段）。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(process.cwd(), 'src/app/CommandPalette.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R918：命令面板候选长标题无补全', () => {
  it('候选标题 span 带 title', () => {
    expect(src).toContain('<span className="vv-palette-title" title={item.title}>{item.title}</span>');
  });
});
