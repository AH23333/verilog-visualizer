/**
 * R921：面包屑末段（文件名）与符号段都是 flex:0 0 auto，长名时总宽 560px 把 280/320 档的
 * 232/272px 条直接撑破：符号段整段被容器裁掉，文件名在容器边缘硬切、连省略号都看不见；
 * 末段 title 还是泛称「当前文件」，悬停也读不到全名。
 * 修：两段可缩（flex:0 1 auto + min-width:0 + overflow:hidden），内层 max-width 跟随；
 * 末段 title 用全名，符号段 title 用「全名 · 选择符号」。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(resolve(process.cwd(), 'src/app/ide.css'), 'utf8').replace(/\r\n/g, '\n');
const tsx = readFileSync(resolve(process.cwd(), 'src/app/Breadcrumbs.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R921：面包屑长名挤压', () => {
  it('末段与符号段可缩、内层带帽', () => {
    expect(css).toContain('.vv-crumbs-seg-leaf, .vv-crumbs-seg-symbol { flex: 0 1 auto; min-width: 0; overflow: hidden; }');
    expect(css).toContain('.vv-crumbs-symbol { max-width: min(240px, 100%); min-width: 0; }');
    expect(css).toContain('.vv-crumbs-leaf { color: var(--ide-chrome-fg); padding: 1px 3px; overflow: hidden; text-overflow: ellipsis; max-width: min(320px, 100%); min-width: 0; white-space: nowrap; }');
  });

  it('末段/符号段悬停读全名', () => {
    expect(tsx).toContain('data-workbench-crumb-leaf aria-current="page" title={s}');
    expect(tsx).toContain('title={`${activeSymbol} · ${t(\'选择符号\')}`}');
  });
});
