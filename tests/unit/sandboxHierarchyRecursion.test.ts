// @vitest-environment node
// ============================================================================
// 2026-11-23 用户报障③「扩展中显示打开部件的模块多层级结构完全没做到」判据：
// 旧形 SandboxHierarchyTree.getChildren() **不吃 el**＝一层平铺、实例展不开下一层
// （.v 侧 HierarchyTree 早已递归——两副层次树两副面孔）。现形与 .v 侧同构：
// 实例→解析部件 .djs（绑定权威优先・同名兜底）→展开其子电路→递归・chain 环守卫。
// 判据＝源码钉（扩展壳测试惯例同 r524 形）＋唯一主人钉（subcircuitsOf 挪进 trees）。
// ============================================================================
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (p: string) => readFileSync(join(__dirname, '..', '..', p), 'utf8');

describe('沙盒层次树多层递归（用户报障③）', () => {
  const trees = read('extension/src/trees.ts');
  it('① getChildren 吃 el・子层腿读那颗 .djs 再下钻（旧形一层平铺）', () => {
    expect(trees, 'getChildren 带 el').toContain('async getChildren(el?: Node): Promise<Node[]> {');
    expect(trees, '子层＝读实例档再抽 celltype').toContain('return this._layers(el.uri, subcircuitsOf(content), el.chain ?? el.label);');
    expect(trees, '读不到＝空 children 诚实').toContain('catch { return []; }');
  });
  it('② 解析判据与 .v 侧同尺：绑定权威优先・同名兜底・环守卫・展开态随解析成败', () => {
    expect(trees, '表值命中优先，没说话才同名').toContain('this._bindingUriOf ? await this._bindingUriOf(ownerUri, ct) : null) ?? defs.get(ct) ?? null');
    expect(trees, '环守卫按类型链').toContain('if (seen.has(ct)) continue;');
    expect(trees, '解得出才给展开箭头').toContain('collapsible: uri ? vscode.TreeItemCollapsibleState.Collapsed : vscode.TreeItemCollapsibleState.None');
  });
  it('③ 点击归属上移：bindParts 吃实例所在档（n.docUri），⛔ 子层还指活动文档', () => {
    expect(trees, 'Node 带 docUri 字段').toContain('docUri?: vscode.Uri | null;');
    expect(trees, '点击目标先问 docUri').toContain('const owner = n.docUri ?? (activeSandboxDoc.name ? this._docUri(activeSandboxDoc.name) : null);');
  });
  it('④ 装配注入绑定权威（⛔ 无参构造＝旧形没接解析链）', () => {
    expect(read('extension/src/extension.ts'), 'extension 装配带 resolver').toContain('new SandboxHierarchyTree(makeHierBindingResolver(context))');
  });
  it('⑤ subcircuitsOf 唯一主人＝trees（customEditors 改 import・⛔ 第二套判据）', () => {
    const ce = read('extension/src/customEditors.ts');
    expect(ce, 'customEditors 从 trees 吃那颗').toContain("import { setActiveSandboxDoc, subcircuitsOf } from './trees';");
    expect(ce, '⛔ 本地再写一份').not.toMatch(/function subcircuitsOf/);
    expect(trees, '主人在 trees 导出').toContain('export function subcircuitsOf(content: string): string[]');
  });
});
