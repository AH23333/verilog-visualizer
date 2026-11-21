// @vitest-environment node
// ============================================================================
// R526（21 号档·2026-11-21）「树导航批」判据（W5/W6/W7/W8；W19 闸挂 i18n.test.ts）：
//  · W5：openAtModule 裸 indexOf 两颗误命中——搜 `module adder` 撞上 `module adder16`
//    （前缀同名＝跳错行）与 `// module adder`（注释行冒充定义行）。修法＝词边界正则
//    （\b：防前缀同名与 endmodule）＋逐行剥注释后判定（行注释截断＋块注释状态机）。
//  · W6：view/item/context 只递一颗 TreeItem——「打开定义」菜单拿层次树项的 label（实例名
//    「u0」）搜＝跳不到定义。修法＝HierarchyTree.getTreeItem 把 mod（模块类型名）搭
//    TreeItem 带出去，命令侧优先读它；ModuleTree 的项无 mod（label 本就是模块名）照旧回落。
//  · W7：SandboxTree 的 vscode.openWith title 直写中文——英文宿主的命令面板/进度条露脸。t() 补。
//  · W8：活动编辑器开着别的文本文件（README.md）时，层次树落粘滞兜底＝上一颗 .v 的层次
//    冒充当前文件。修法＝跟随语言过滤（hint 如实说）；粘滞只留 editor 不在的场景（R160 保留）。
// ============================================================================
import { describe, it, expect, beforeEach, vi } from 'vitest';

type Stub = typeof import('./vscodeApiStub');
let vscode: Stub;

const ROOT = 'D:/r526';
const EXT_DIR = 'D:/vv-studio/vscode/extensions/verilog-visualizer';
const GLOBAL_HOME = 'C:/Users/x/AppData/Roaming/VV/User/globalStorage/local.verilog-visualizer-vscode';
const PROD = 1;   // 与 vscode.ExtensionMode.Production 同值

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

/** 把活动编辑器切到某文件（层次树/命令路径的 Arrange）。 */
const activeAt = async (abs: string) => {
  const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(abs));
  vscode.state.activeEditor = { document: doc, viewColumn: 1, revealRange: () => { } };
  return doc;
};

/** revealRange 流水账：最后一颗编辑器跳到的行（openAtModule 的行为判据面；stub Range＝四数形） */
const lastRevealedLine = (): number | undefined => {
  const ed = vscode.state.editors[vscode.state.editors.length - 1] as any;
  return ed?.revealed?.[0]?.startLine;
};

describe('W5：openAtModule 词边界＋剥注释（前缀同名与注释行⛔ 冒充定义行）', () => {
  const SEED_LIB = [
    '// module adder 行注释里的假行',
    'module adder16(input wire a, output wire b); assign b = a; endmodule',
    '/* module adder 块注释里的假行 */',
    'module adder(input wire x, output wire y); assign y = x; endmodule',
  ].join('\n');

  it('搜 adder 跳过 adder16 与两处注释假行，落在真定义行；搜 adder16 照样词边界命中；搜不存在的模块零跳转', async () => {
    vscode.resetMachine({ workspaceFolders: [{ uri: vscode.Uri.file(ROOT), name: 'r526', index: 0 }] });
    vscode.seedText(`${ROOT}/lib.v`, SEED_LIB);
    const trees = await import('../../extension/src/trees');
    await trees.openAtModule(vscode.Uri.file(`${ROOT}/lib.v`), 'adder');
    expect(lastRevealedLine(), '真 adder 定义在第 4 行（0 基 3）——旧形 indexOf 撞上注释假行（第 1 行）或 adder16（第 2 行）').toBe(3);
    await trees.openAtModule(vscode.Uri.file(`${ROOT}/lib.v`), 'adder16');
    expect(lastRevealedLine(), '搜 adder16 也词边界命中（旧形 `module adder16` 的 indexOf 搜 adder 会误撞它，反向则漏）').toBe(1);
    const before = vscode.state.editors.length;
    await trees.openAtModule(vscode.Uri.file(`${ROOT}/lib.v`), 'nope');
    const ed = vscode.state.editors[vscode.state.editors.length - 1] as any;
    expect(vscode.state.editors.length, '找不到定义照旧开文件（打开本身没错）').toBe(before + 1);
    expect(ed?.revealed, '但没有可跳的行＝零跳转').toBeUndefined();
  });

  it('跨行块注释（/* … */ 换行）里的 module 行⛔ 命中——块注释状态机跨行剥净', async () => {
    vscode.resetMachine({ workspaceFolders: [{ uri: vscode.Uri.file(ROOT), name: 'r526', index: 0 }] });
    vscode.seedText(`${ROOT}/blk.v`, [
      '/* 跨行块注释起：',
      '   module adder 仍在块注释里',
      '   到这里才收 */',
      'module adder(input wire x);',
    ].join('\n'));
    const trees = await import('../../extension/src/trees');
    await trees.openAtModule(vscode.Uri.file(`${ROOT}/blk.v`), 'adder');
    expect(lastRevealedLine(), '真定义在块注释收口之后那行（0 基 3）').toBe(3);
  });
});

describe('W6：层次树右键「打开定义」拿 mod（模块类型名），⛔ 拿实例名 label 搜', () => {
  const SEED_TOP = 'module top(input wire x, output wire y); wire s; adder u0 (.x(x), .y(s)); assign y = s; endmodule\n';
  const SEED_ADDER = [
    '// module adder 注释假行',
    'module adder16(input wire a, output wire b); assign b = a; endmodule',
    'module adder(input wire x, output wire y); assign y = x; endmodule',
  ].join('\n');

  it('TreeItem 搭车带出 mod；右键命令端到端跳到定义行（旧形拿 label「u0」搜＝零跳转）', async () => {
    await boot({ seed: { [`${ROOT}/top.v`]: SEED_TOP, [`${ROOT}/adder.v`]: SEED_ADDER } });
    await activeAt(`${ROOT}/top.v`);
    const trees = await import('../../extension/src/trees');
    const tree = new trees.HierarchyTree();
    const nodes = await tree.getChildren();
    expect(nodes.map((n: any) => n.label), '层次树第一层＝实例 u0（类型 adder）').toEqual(['u0']);
    const item = tree.getTreeItem(nodes[0]);
    expect((item as any).mod, 'TreeItem 搭车带出模块类型名（view/item/context 只递 TreeItem——Node 字段全丢）').toBe('adder');
    // 端到端：右键菜单实参＝单颗 TreeItem（view/item/context 形，package.json 两张菜单共用）
    await (vscode.state.commands.get('verilogViz.openModuleItem') as any)(item);
    await new Promise((r) => setTimeout(r, 0));
    expect(lastRevealedLine(), '跳到 adder 真定义行（0 基 2）——旧形拿 label「u0」搜＝零跳转；W5 复辟则撞注释假行（0 基 0）').toBe(2);
  });

  it('ModuleTree 的项无 mod（label 本就是模块名）⇒ 命令照旧回落 label，旧行为零变化', async () => {
    await boot({ seed: { [`${ROOT}/top.v`]: SEED_TOP, [`${ROOT}/adder.v`]: SEED_ADDER } });
    const trees = await import('../../extension/src/trees');
    const mt = new trees.ModuleTree();
    const files = await mt.getChildren();
    const target = files.find((f: any) => f.label === 'adder.v');
    if (!target) throw new Error('adder.v 应在模块树根层（seed 铺过盘）');
    const mods = await mt.getChildren(target);
    const mod = mods.find((m: any) => m.label === 'adder');
    if (!mod) throw new Error('adder 应在 adder.v 的模块清单里');
    const item = mt.getTreeItem(mod);
    expect((item as any).mod, '模块树项不塞 mod（⛔ 冒充 W6 的搭车面）').toBeUndefined();
    // 命令侧回落链：a.mod 无 → b.mod 无 → label（模块名）
    await (vscode.state.commands.get('verilogViz.openModuleItem') as any)(item);
    await new Promise((r) => setTimeout(r, 0));
    expect(lastRevealedLine(), '回落 label（模块名）照旧跳到定义行').toBe(2);
  });
});

describe('W7：SandboxTree 的 openWith title 走 t()（英文宿主命令面板里露脸）', () => {
  it('en 下 title＝英文；zh-CN 下回中文', async () => {
    vscode.resetMachine({ workspaceFolders: [{ uri: vscode.Uri.file(ROOT), name: 'r526', index: 0 }] });
    const trees = await import('../../extension/src/trees');
    const { setLocaleForTest } = await import('../../extension/src/i18n');
    // getTreeItem ⛔ 碰 store（只做节点→TreeItem 的形状变换）
    const st = new trees.SandboxTree((() => { throw new Error('getTreeView ⛔ 碰 store'); }) as any);
    const node = { label: '电路.djs', name: '电路.djs', kind: 'file' } as any;
    setLocaleForTest('en');
    expect(st.getTreeItem(node).command?.title, '英文宿主读到英文 title（旧形直写中文）').toBe('Open circuit canvas');
    setLocaleForTest('zh-CN');
    expect(st.getTreeItem(node).command?.title).toBe('打开电路画布');
  });
});

describe('W8：层次树跟随语言过滤——活动编辑器是别的文本文件时⛔ 粘滞冒充（editor 不在则粘滞保留，R160）', () => {
  it('开 top.v→看 README.md：hint 如实说（⛔ 上一颗 .v 的实例冒充当前文件的层次）；editor 不在→粘滞兜底照旧', async () => {
    vscode.resetMachine({ workspaceFolders: [{ uri: vscode.Uri.file(ROOT), name: 'r526', index: 0 }] });
    vscode.seedText(`${ROOT}/top.v`, 'module top(input wire x, output wire y); wire s; adder u0 (.x(x), .y(s)); assign y = s; endmodule\n');
    vscode.seedText(`${ROOT}/adder.v`, 'module adder(input wire x, output wire y); assign y = x; endmodule\n');
    vscode.seedText(`${ROOT}/README.md`, '# 项目说明\n');
    const trees = await import('../../extension/src/trees');
    const tree = new trees.HierarchyTree();
    // ① 活动编辑器 top.v → 实例清单（并让粘滞吃到 _lastVerilogUri）
    await activeAt(`${ROOT}/top.v`);
    expect((await tree.getChildren()).map((n: any) => n.mod)).toEqual(['adder']);
    // ② 换 README.md（活动编辑器活着但非 .v）→ hint 如实说，⛔ 粘滞把 top.v 的层次冒充
    await activeAt(`${ROOT}/README.md`);
    const hinted = await tree.getChildren();
    expect(hinted).toHaveLength(1);
    expect(hinted[0].kind, '提示节点（⛔ 冒充层次）').toBe('hint');
    expect(String(hinted[0].label)).toContain('不是 Verilog 源码');
    expect(hinted[0].uri ?? null, '提示节点⛔ 带跳转目标').toBeNull();
    // ③ editor 不在（webview/画布激活）→ 粘滞兜底保留（R160 真机实锤的保留面）
    vscode.state.activeEditor = undefined;
    expect((await tree.getChildren()).map((n: any) => n.mod), '粘滞只留 editor 不在的场景——画布激活时树照常').toEqual(['adder']);
  });
});
