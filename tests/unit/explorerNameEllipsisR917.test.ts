/**
 * R917：主工作台资源管理器长文件名不收敛。`.ide-node-name` 只有 overflow/ellipsis，
 * 没有 min-width:0，flex 子项按 min-content 撑到 1010px，直接被侧栏裁断——既没有省略号，
 * 也没有 title。真窗 app.html + 假宿主 154 字文件名：800 档 span w1010.7 / sw1011，
 * 行宽 1050.8，越出 800 视口。修：CSS 补 min-width:0，行名补 title 全名。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(resolve(process.cwd(), 'src/app/ide.css'), 'utf8').replace(/\r\n/g, '\n');
const tree = readFileSync(resolve(process.cwd(), 'src/app/UnifiedTree.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R917：资源管理器长文件名裁断且无全名', () => {
  it('节点名允许收缩，省略号才生效', () => {
    expect(css).toContain('.ide-node .ide-node-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; }');
  });

  it('arborist 行壳的 max-content 被收掉', () => {
    expect(css).toContain('[id^="vv-sec-body-"] [role="treeitem"] { min-width: 0 !important; }');
  });

  it('节点名带 title 全名（截断提示行同一句）', () => {
    expect(tree).toContain("title={n.data.note ? t('此目录的清单被截断——只列出前 {n} 项。', { n: n.data.noteCount ?? 0 }) : n.data.name}");
  });
});
