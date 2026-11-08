// @vitest-environment node
// ============================================================================
// 多根工作区判据（2026-11-08 深测续扫·调度线）：一个窗口开多颗文件夹时各面认哪颗根。
// 设计取舍（在册）：projectRootDomain＝只服务**第一颗**文件夹。本档钉三件事——
//   ① 一致面（今天是好的，钉住防漂）：工具面/树/模块索引/闭包全认第一颗；
//   ② 误导面（真修）：compileAndShow 点开第二颗根的 .v＝旧形报「ENTRY_UNREADABLE 可能刚被改名或删掉」
//      （文件明明在＝把多根说成坏档）；层次树跟着第二颗根的编辑器＝实例定义误解析到第一颗的同名档
//      （点跳转跳错文件＝静默错，不是 confusing 是 wrong）；
//   ③ 远程/虚拟工作区：extensionKind＋virtualWorkspaces 声明钉（不能用就如实禁用，
//      ⛔ 让用户以为是坏的）。
// ============================================================================
import { describe, it, expect, beforeEach, vi } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';

type Stub = typeof import('./vscodeApiStub');
let vscode: Stub;

const P1 = 'D:/p1';
const P2 = 'D:/p2';
const EXT_DIR = 'D:/vv-studio/vscode/extensions/verilog-visualizer';
const GLOBAL_HOME = 'C:/Users/x/AppData/Roaming/VV/User/globalStorage/local.verilog-visualizer-vscode';

beforeEach(async () => {
  vi.resetModules();
  vscode = await import('vscode') as unknown as Stub;
  vscode.resetMachine({
    workspaceFolders: [
      { uri: vscode.Uri.file(P1), name: 'p1', index: 0 },
      { uri: vscode.Uri.file(P2), name: 'p2', index: 1 },
    ],
  });
  const { __resetAuditForTest } = await import('../../extension/src/apiAudit');
  __resetAuditForTest();
});

const ctx = () => ({
  subscriptions: [] as any[],
  extensionUri: vscode.Uri.file(EXT_DIR),
  extensionPath: EXT_DIR,
  globalStorageUri: vscode.Uri.file(GLOBAL_HOME),
  extensionMode: 1,
});

function seedBothRoots() {
  // 两颗根各有一套 top→adder（同名不同内容＝误解析抓得住：P1/P2 记号）
  vscode.seedText(`${P1}/top.v`, 'module top(input wire x, output wire y); wire s; adder u0 (.x(x), .y(s)); assign y = s; endmodule\n');
  vscode.seedText(`${P1}/adder.v`, 'module adder(input wire x, output wire y); assign y = x; // P1-adder\nendmodule\n');
  vscode.seedText(`${P1}/.verilogviz.json`, JSON.stringify({ circuits: [], bindings: { adder: 'adder.v' } }));
  vscode.seedText(`${P2}/top.v`, 'module top(input wire x, output wire y); wire s; adder u0 (.x(x), .y(s)); assign y = s; endmodule\n');
  vscode.seedText(`${P2}/adder.v`, 'module adder(input wire x, output wire y); assign y = ~x; // P2-adder\nendmodule\n');
  vscode.seedText(`${P2}/.verilogviz.json`, JSON.stringify({ circuits: [], bindings: { adder: 'adder.v' } }));
}

describe('多根工作区·一致面（全认第一颗，⛔ 漂移）', () => {
  it('res.listProject 只列第一颗（第二颗在工具面不可见＝如实窄面）', async () => {
    seedBothRoots();
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const { CALLER_AGENT } = await import('../../extension/src/mcpBridge');
    const { registerDomainTools } = await import('../../extension/src/toolsDomain');
    registerDomainTools();
    const r: any = await executeTool(ctx() as any, CALLER_AGENT, 'res.listProject', {});
    const names = r.files.map((f: any) => f.name).sort();
    expect(names).toEqual(['adder.v', 'top.v']);                      // 只有 p1 的两颗
    expect(names.every((n: string) => !n.includes('p2'))).toBe(true);
  });

  it('buildHierDefIndex／模块树只扫第一颗（同名 adder 只认 p1 那颗）', async () => {
    seedBothRoots();
    const trees = await import('../../extension/src/trees');
    const defMap = await trees.buildHierDefIndex();
    expect(defMap.get('adder')!.fsPath.replace(/\\/g, '/')).toBe(`${P1}/adder.v`);
    expect([...defMap.keys()].sort()).toEqual(['adder', 'top']);
    const roots = await new trees.ModuleTree().getChildren();
    expect(roots.map((n: any) => n.uri.fsPath.replace(/\\/g, '/')).sort()).toEqual([`${P1}/adder.v`, `${P1}/top.v`]);
  });

  it('compile.closure 第一颗入口照走（绑定权威在 p1 表）', async () => {
    seedBothRoots();
    const cp = await import('../../extension/src/compilePanel');
    const job = await cp.closureOf(ctx() as any, vscode.Uri.file(`${P1}/top.v`));
    expect(job.files.map((f) => f.name).sort()).toEqual(['adder.v', 'top.v']);
    expect(job.files.find((f) => f.name === 'adder.v')!.content).toContain('P1-adder');
  });

  it('compile.hierarchy 工具：根外路径＝机读 BAD_ARGS（⛔ 静默按第一颗解）', async () => {
    seedBothRoots();
    const { executeTool, ToolError } = await import('../../extension/src/toolRegistry');
    const { CALLER_AGENT } = await import('../../extension/src/mcpBridge');
    const { registerDomainTools } = await import('../../extension/src/toolsDomain');
    registerDomainTools();
    await expect(executeTool(ctx() as any, CALLER_AGENT, 'compile.hierarchy', { entry: '../p2/top.v' }))
      .rejects.toMatchObject({ code: 'BAD_ARGS' });
    await expect(executeTool(ctx() as any, CALLER_AGENT, 'compile.hierarchy', { entry: `${P2}/top.v` }))
      .rejects.toMatchObject({ code: 'BAD_ARGS' });
    expect(ToolError).toBeTruthy();
  });
});

describe('多根工作区·误导面（真修：不能说成坏档/跳错档）', () => {
  it('compileAndShow 点开第二颗根的 .v ⇒ 如实说多根只服务第一颗（⛔ 报「读不到/刚被改名」）', async () => {
    seedBothRoots();
    const cp = await import('../../extension/src/compilePanel');
    const { vscodeFs } = await import('../../extension/src/dispatch');
    expect(typeof vscodeFs).toBe('function');
    const posted: any[] = [];
    const panel = { webview: { postMessage: (m: any) => { posted.push(m); return Promise.resolve(true); } } };
    await cp.compileAndShow(ctx() as any, vscode.Uri.file(`${P2}/top.v`), (async () => panel) as any);
    const infos = vscode.state.infoMessages.join('\n');
    expect(infos, '要如实说「只服务第一颗文件夹」，⛔ 让用户对着一颗在盘的文件查「读不到」')
      .toContain('第一颗');
    expect(vscode.state.errorMessages.join('\n')).not.toContain('ENTRY_UNREADABLE');
    expect(posted.length, '根外入口⛔ 推编译单（空单子＝装编译了）').toBe(0);
  });

  it('层次树跟着第二颗根的编辑器 ⇒ 提示节点如实说（⛔ 把实例定义误解析到第一颗同名档）', async () => {
    seedBothRoots();
    const trees = await import('../../extension/src/trees');
    const p2doc = await vscode.workspace.openTextDocument(vscode.Uri.file(`${P2}/top.v`));
    vscode.state.activeEditor = { document: p2doc, viewColumn: 1, revealRange: () => { } };
    const tree = new trees.HierarchyTree();
    const nodes = await tree.getChildren();
    // 旧形实锤：实例节点 uri＝p1/adder.v（跳转跳错根）。修后：提示节点⛔ 给跳转目标
    expect(nodes.length).toBe(1);
    expect(nodes[0].kind, '要提示节点（⛔ 冒充找到定义）').toBe('hint');
    expect(String(nodes[0].label)).toContain('第一颗');
    expect(nodes[0].uri ?? null, '提示节点⛔ 带跳转目标（带＝往错文件跳）').toBeNull();
  });
});

describe('远程/虚拟工作区·声明钉（不能用就如实禁用，⛔ 装坏）', () => {
  it('package.json：extensionKind＝["workspace"]（远程宿主确定性运行）＋虚拟工作区如实禁用', () => {
    const pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', '..', 'extension', 'package.json'), 'utf8'));
    expect(pkg.extensionKind, '声明才有确定性（缺省＝按 API 试探，远程面上行为飘）').toEqual(['workspace']);
    expect(pkg.capabilities?.virtualWorkspaces?.supported, '虚拟工作区（github.dev/web 无 Node net）要如实禁用')
      .toBe(false);
    expect(typeof pkg.capabilities?.virtualWorkspaces?.description).toBe('string');   // 禁用要配人话理由
  });
});
