// @vitest-environment node
// ============================================================================
// R525（21 号档·2026-11-21）「刷新账批」判据（W3/W4/W9/W10）：
//  · W3：HierarchyTree._defIndex 三颗病灶——并发 getChildren 各起一次全工作区重扫
//    （VS Code 恢复视图/多节点并发展开＝N 路全仓读）；refresh 打 null 后在飞结果
//    照样回写（旧数据顶掉失效标记＝刷新丢失）；`this._defMap!` 非空断言把 null 递给
//    hierInstancesOf（TypeError＝该次展开静默失败）。修法＝在飞共享＋世代守卫＋调用方本地钉。
//  · W4：watcher 每发 onDidChange 全量重读整个工作区，零防抖（autosave 500ms×
//    200 文件＝空闲 CPU 常态占用）。修法＝三臂（增/删/改）trailing 250ms 防抖折流。
//  · W9：换根只刷三棵树（module/hierarchy/sandbox），codeFiles/sandboxParts 显示
//    旧工程清单。修法＝onDidChangeWorkspaceFolders 过 refreshAllTrees（六树一把刷）。
//  · W10：watcher.onDidChange 不刷 codeFiles/sandboxFiles——保存 .v 后 KB 副标停在
//    旧值。修法＝onDidChange 的防抖折流也走 refreshAllTrees 全账。
// ============================================================================
import { describe, it, expect, beforeEach, vi } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';

type Stub = typeof import('./vscodeApiStub');
let vscode: Stub;

const ROOT = 'D:/r525';
const EXT_DIR = 'D:/vv-studio/vscode/extensions/verilog-visualizer';
const GLOBAL_HOME = 'C:/Users/x/AppData/Roaming/VV/User/globalStorage/local.verilog-visualizer-vscode';
const PROD = 1;   // 与 vscode.ExtensionMode.Production 同值
const TREE_IDS = ['verilogViz.codeFiles', 'verilogViz.modules', 'verilogViz.hierarchy',
  'verilogViz.sandboxFiles', 'verilogViz.sandboxParts', 'verilogViz.userTools'];

beforeEach(async () => {
  vi.resetModules();
  vscode = await import('vscode') as unknown as Stub;
  vscode.resetMachine();
  const { __resetAuditForTest } = await import('../../extension/src/apiAudit');
  __resetAuditForTest();
});

const ctx = () => ({
  subscriptions: [] as any[],
  extensionUri: vscode.Uri.file(EXT_DIR),
  extensionPath: EXT_DIR,
  globalStorageUri: vscode.Uri.file(GLOBAL_HOME),
  extensionMode: PROD,
});

/** 起一次宿主＋放干装载（extensionHost.test.ts 同款顺序：清场→铺盘→activate→放干）。 */
async function boot(opts: { folders?: string[], seed?: Record<string, string> } = {}) {
  process.env.VV_MCP = 'off';   // 台架⛔ 碰真命名管道
  const ext = await import('../../extension/src/extension');
  const { __resetAuditForTest } = await import('../../extension/src/apiAudit');
  __resetAuditForTest();
  vscode.resetMachine({
    workspaceFolders: (opts.folders ?? [ROOT]).map((f, i) => ({ uri: vscode.Uri.file(f), name: f, index: i })),
  });
  for (const [p, text] of Object.entries(opts.seed || {})) vscode.seedText(p, text);
  ext.activate(ctx() as any);
  await new Promise((r) => setTimeout(r, 0));   // wirePanel 的装载 IIFE 放干
  return ext;
}

/** 源码钉防注释逃逸：先剥行注释**与块注释**再钉（W3 的病灶名在块注释 docblock 里也出现——
 *  只剥行注释时「非空断言灭绝」钉被自己的教学注释撞红）。 */
const noLineComments = (s: string) => s.replace(/^[ \t]*\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
const srcOf = (rel: string) => fs.readFileSync(path.resolve(__dirname, rel), 'utf8');

/** 六棵树的刷新事件计数（onDidChangeTreeData 每树一颗——「该刷没刷」的行为判据面）。 */
function treeFireCounters() {
  const counts = new Map<string, number>();
  for (const id of TREE_IDS) {
    counts.set(id, 0);
    (vscode.state.treeProviders[id] as any).onDidChangeTreeData(() => { counts.set(id, counts.get(id)! + 1); });
  }
  return counts;
}

describe('W3：HierarchyTree 定义索引的并发重扫与 refresh 竞窗（single-flight＋世代守卫＋本地钉）', () => {
  const seedP1 = () => {
    vscode.seedText(`${ROOT}/top.v`, 'module top(input wire x, output wire y); wire s; adder u0 (.x(x), .y(s)); assign y = s; endmodule\n');
    vscode.seedText(`${ROOT}/adder.v`, 'module adder(input wire x, output wire y); assign y = x; endmodule\n');
  };

  const activeTop = async () => {
    const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(`${ROOT}/top.v`));
    vscode.state.activeEditor = { document: doc, viewColumn: 1, revealRange: () => { } };
  };

  it('并发 getChildren 共享同一次全工作区重扫（恢复视图/多节点并发展开＝一次 readDirectory，⛔ N 路各扫一遍）', async () => {
    vscode.resetMachine({ workspaceFolders: [{ uri: vscode.Uri.file(ROOT), name: 'r525', index: 0 }] });
    seedP1();
    await activeTop();
    const trees = await import('../../extension/src/trees');
    const spy = vi.spyOn(vscode.workspace.fs, 'readDirectory');
    const tree = new trees.HierarchyTree();
    const [a, b] = await Promise.all([tree.getChildren(), tree.getChildren()]);
    expect(a.map((n: any) => n.mod), '两路都拿到实例清单').toEqual(['adder']);
    expect(b.map((n: any) => n.mod), '共享的那次扫描两路同果').toEqual(['adder']);
    expect(spy.mock.calls, '并发两路＝共享一次全仓扫描（旧形每路各起一遍 buildHierDefIndex）').toHaveLength(1);
  });

  it('refresh 在飞期间到达：这次下钻照常出节点（本地钉住，⛔ null 打进 hierInstancesOf）；旧世代结果 ⛔ 回写缓存（下一查询重扫＝刷新不丢）', async () => {
    vscode.resetMachine({ workspaceFolders: [{ uri: vscode.Uri.file(ROOT), name: 'r525', index: 0 }] });
    seedP1();
    await activeTop();
    const trees = await import('../../extension/src/trees');
    let release!: (v: Array<[string, number]>) => void;
    const gated = new Promise<Array<[string, number]>>((r) => { release = r; });
    const spy = vi.spyOn(vscode.workspace.fs, 'readDirectory');
    spy.mockImplementationOnce((() => gated) as any);
    const tree = new trees.HierarchyTree();
    const nodesP = tree.getChildren();          // 起手即挂在 gated 那次重扫上
    tree.refresh();                             // 重扫在飞时来了刷新（世代＋1、缓存打 null）
    release([['adder.v', vscode.FileType.File], ['top.v', vscode.FileType.File]]);
    const nodes = await nodesP;
    expect(nodes.map((n: any) => n.mod), 'refresh 没打断这次下钻（rebuildDefIndex 交回的那份照用）').toEqual(['adder']);
    expect(nodes[0].uri!.fsPath.replace(/\\/g, '/')).toBe(`${ROOT}/adder.v`);
    // 世代守卫：在飞那份属于旧世代 ⇒ ⛔ 回写缓存——refresh 之后的首查询必须重扫
    // （旧形：`this._defMap = await buildHierDefIndex()` 在完成拍把旧结果写回去，顶掉 refresh 的 null＝刷新丢失）
    const callsBefore = spy.mock.calls.length;
    const again = await tree.getChildren();
    expect(again.map((n: any) => n.mod)).toEqual(['adder']);
    expect(spy.mock.calls.length, 'refresh 之后的首查询要重扫').toBeGreaterThan(callsBefore);
  });
});

describe('W4＋W10：watcher 风暴的防抖折流（三臂 trailing 一发）＋onDidChange 六树一把刷', () => {
  it('三连存盘（.v watcher onDidChange×3）＝防抖窗内零刷、窗尾六树各恰好一次（旧形：每发立即全量重扫且只刷 module/hierarchy 两棵）', async () => {
    await boot({ seed: { [`${ROOT}/a.v`]: 'module a; endmodule' } });
    const counters = treeFireCounters();
    const watcherOf = (glob: string) => vscode.state.watchers.find((w) => w.glob === glob)!;
    const uri = vscode.Uri.file(`${ROOT}/a.v`);
    vi.useFakeTimers();
    try {
      for (let i = 0; i < 3; i++) watcherOf('**/*.v').fireChange(uri);
      expect([...counters.values()].every((c) => c === 0), '防抖窗内 ⛔ 先刷（三连发折成窗尾一发）').toBe(true);
      vi.advanceTimersByTime(300);   // 250ms 防抖窗过界
      for (const id of TREE_IDS) {
        expect(counters.get(id), `${id} 窗尾恰好一次（W10：codeFiles/sandboxFiles 此前根本不刷）`).toBe(1);
      }
    } finally { vi.useRealTimers(); }
  });
});

describe('W9：换根六树一把刷（onDidChangeWorkspaceFolders 过 refreshAllTrees）', () => {
  it('换根事件＝六树全刷（旧形只刷 module/hierarchy/sandbox 三棵——codeFiles/sandboxParts 显示旧工程清单）', async () => {
    await boot({});
    const counters = treeFireCounters();
    expect(vscode.state.workspaceFolderListeners).toHaveLength(1);
    vscode.state.workspaceFolderListeners[0]({ added: [], removed: [] });
    await new Promise((r) => setTimeout(r, 0));   // 换根处理器里的异步尾巴（MCP 重判/工具重装）放干
    for (const id of TREE_IDS) {
      expect(counters.get(id), `${id} 换根要刷（数据源整体换轨＝refreshAllTrees 自己立的账）`).toBe(1);
    }
  });
});

describe('源码钉（防复辟的形状面；行为判据在前三 describe）', () => {
  it('W4：三臂全走防抖折流——`refreshTreesDebounced` 恰四处（定义＋增/删/改三臂），trailing 窗 250ms 且窗尾刷 refreshAllTrees 全账、重挂先清旧表', () => {
    const src = noLineComments(srcOf('../../extension/src/extension.ts'));
    const uses = src.match(/refreshTreesDebounced/g) ?? [];
    expect(uses.length, '定义一处＋watcher 三臂各一处（少一处＝某臂绕开防抖直刷）').toBe(4);
    expect(src).toContain('clearTimeout(refreshTreesTimer)');
    expect(src, '窗尾刷的是六树全账（W10 的 KB 副标随存盘动）').toContain('refreshAllTrees(); }, 250)');
  });

  it('W3：`this._defMap!` 的非空断言灭绝（refresh 打 null 直接递给下钻的形状 ⛔ 复辟）；世代守卫两件在场', () => {
    const src = noLineComments(srcOf('../../extension/src/trees.ts'));
    expect(src, '非空断言＝竞窗炸展开的形状本体').not.toContain('_defMap!');
    expect(src, 'refresh 递世代').toContain('this._defIndexGen++;');
    expect(src, '在飞共享按世代认（旧世代的在飞结果 ⛔ 喂给新世代的查询）').toContain('_defIndexInFlight.gen !== gen');
  });
});
