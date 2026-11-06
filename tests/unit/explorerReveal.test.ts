/**
 * UI 拉齐批 B12 闸：Explorer 自动 reveal 活动文件——
 *  ① 祖先链算子（根层空链／单层／多层／自根向下序）；
 *  ② 格 → rel 算子（src/doc 认 path／welcome/canvas/ai/keybindings＝null／缺 path＝null）；
 *  ③ 接线源码钉（激活钩发请求／UnifiedTree 两拍编排〔open 记账＋渲染后 select/scrollTo＋tries ref 帽〕）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { revealAncestorDirs, revealTargetOfPanel } from '../../src/app/explorerReveal';

describe('B12 ①：祖先链算子', () => {
  it('根层文件＝空链；单层＝一颗', () => {
    expect(revealAncestorDirs('top.v')).toEqual([]);
    expect(revealAncestorDirs('src/top.v')).toEqual(['src']);
  });
  it('多层＝自根向下序（⛔ 反转——懒树上层数据落了下层行才在场）', () => {
    expect(revealAncestorDirs('a/b/c/deep.v')).toEqual(['a', 'a/b', 'a/b/c']);
  });
});

describe('B12 ②：格 → rel 算子', () => {
  it('src/doc 格认 params.path', () => {
    expect(revealTargetOfPanel('src:a/b.v', { path: 'a/b.v' })).toBe('a/b.v');
    expect(revealTargetOfPanel('src:a/b.v#3', { path: 'a/b.v' })).toBe('a/b.v');   // 去重后缀格
    expect(revealTargetOfPanel('doc', { path: 'docs/x.djs' })).toBe('docs/x.djs');
  });
  it('其余格＝null（⛔ 编一颗——canvas.src 是编译源不是文件身份）', () => {
    expect(revealTargetOfPanel('welcome', undefined)).toBeNull();
    expect(revealTargetOfPanel('canvas', { src: 'a/b.v' })).toBeNull();
    expect(revealTargetOfPanel('ai', undefined)).toBeNull();
    expect(revealTargetOfPanel('workbench:keybindings', undefined)).toBeNull();
    expect(revealTargetOfPanel('src:x.v', undefined)).toBeNull();
    expect(revealTargetOfPanel('src:x.v', { path: '' })).toBeNull();
  });
});

describe('B12 ③：接线源码钉', () => {
  it('激活钩发请求（revealTargetOfPanel＋tick 递增）', () => {
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell).toContain('revealTargetOfPanel(e.panel.id, e.panel.params as Record<string, unknown> | undefined)');
    expect(shell).toContain('setUReveal({ rel, tick: uRevealTick.current += 1 })');
    expect(shell).toContain('revealRequest={uReveal}');
  });
  it('UnifiedTree 两拍编排（open 记账／渲染后 select+scrollTo／tries ref 帽）', () => {
    const tree = readFile('src/app/UnifiedTree.tsx');
    expect(tree, '拍 1 逐层拉＋开').toContain("treeApi.current?.open(`dir:u:${d}`);");
    expect(tree, '拍 1 挂账').toContain('setPendingReveal(`u:${revealRequest.rel}`);');
    expect(tree, '拍 2 行在场才 select').toContain('treeApi.current.get(pendingReveal)');
    expect(tree, '拍 2 select+scrollTo').toContain('treeApi.current.scrollTo(pendingReveal);');
    expect(tree, 'tries 住 ref（⛔ state 自旋烧帽）').toContain('const revealTries = useRef(0);');
    expect(tree, '帽＝链长＋2').toContain('revealCap.current = dirs.length + 2;');
    expect(tree, 'props 口').toContain('revealRequest?: { rel: string; tick: number } | null;');
  });
});

function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}
