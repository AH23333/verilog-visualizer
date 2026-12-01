// @vitest-environment node
// ============================================================================
// 编译泵判据（2026-11-08 深测续扫 T4）：重编译竞窗与保存风暴。
// 病灶（compilePanel.ts 旧形）：recompileOnSave/compileAndShow/flushPendingCompile 三颗各自
//   `await closureOf → postMessage`，零串行零合并——
//   ① 竞窗：两发重编译重叠，先发后至把**旧单**盖在新单上（面板停在陈旧电路）；
//   ② 风暴：watcher/保存连发 N 发 ⇒ N 份全价闭包重叠跑（2403 工程每发 121 读 ≈ 0.65s）。
// 判据在 compilePanel 级直调（⛔ 全 boot），桩 fs 内存盘＋readFile 延迟注入。
// ============================================================================
import { describe, it, expect, beforeEach, vi } from 'vitest';

type Stub = typeof import('./vscodeApiStub');
let vscode: Stub;

const ROOT = 'D:/race';
const EXT_DIR = 'D:/vv-studio/vscode/extensions/verilog-visualizer';
const GLOBAL_HOME = 'C:/Users/x/AppData/Roaming/VV/User/globalStorage/local.verilog-visualizer-vscode';

beforeEach(async () => {
  vi.resetModules();
  vscode = await import('vscode') as unknown as Stub;
  vscode.resetMachine({ workspaceFolders: [{ uri: vscode.Uri.file(ROOT), name: 'race', index: 0 }] });
  // X9（20 号档·2026-11-20）：recompileOnSave 从此带「面板在场」闸（hostState.panelOpen）——
  // 本册老判据（①②③）量的是泵的串行/合并，测的全是「面板开着」的世界，先把旗立真。
  const { hostState } = await import('../../extension/src/hostState');
  hostState.panelOpen = true;
});

const ctx = () => ({
  subscriptions: [] as any[],
  extensionUri: vscode.Uri.file(EXT_DIR),
  extensionPath: EXT_DIR,
  globalStorageUri: vscode.Uri.file(GLOBAL_HOME),
  extensionMode: 1,
});

function seedBase() {
  vscode.seedText(`${ROOT}/top.v`, 'module top(input wire x, output wire y); wire s, t; a u0 (.x(x), .y(s)); c u1 (.x(x), .y(t)); assign y = s & t; endmodule\n');
  vscode.seedText(`${ROOT}/a.v`, 'module a(input wire x, output wire y); assign y = x; // V2\nendmodule\n');
  vscode.seedText(`${ROOT}/c.v`, 'module c(input wire x, output wire y); assign y = x;\nendmodule\n');
  vscode.seedText(`${ROOT}/.verilogviz.json`, JSON.stringify({ circuits: [], bindings: { a: 'a.v', c: 'c.v' } }));
}

/** 面板记录桩：postMessage 全落流水；ensurePanel 与 compilePanel 的 EnsurePanel 同签名 */
function recorder() {
  const msgs: any[] = [];
  const panel = { webview: { postMessage: (m: any) => { msgs.push(m); return Promise.resolve(true); } } };
  return { msgs, ensurePanel: (async () => panel) as any };
}

const aContentOf = (msg: any): string => String((msg?.files || []).find((f: any) => f.name === 'a.v')?.content ?? '');

describe('编译泵（重编译竞窗与保存风暴）', () => {
  it('① 竞窗：并发两发重编译，最后上屏的必须是最新一发（⛔ 先发后至盖新单）', async () => {
    seedBase();
    const cp = await import('../../extension/src/compilePanel');
    const { msgs, ensurePanel } = recorder();
    const c = ctx() as any;
    const topUri = vscode.Uri.file(`${ROOT}/top.v`);
    await cp.compileAndShow(c, topUri, ensurePanel);   // 首编译（V2 时代）＋lastJob 落
    expect(msgs.length).toBe(1);

    // 竞窗复现（双读收口后每颗实档每轮读一遍：A 的读序＝top → a → c 各一次）。
    // 注入：A 读 a.v（aReads=1）那一刻交 V2 字节并把盘上 a.v 翻成 V3（＝两次保存之间的改盘）；
    // A 余下的 IO 只剩 c.v（cReads=1）——拖 80ms＝A 慢尾。B 在翻盘后发，全量读 V3 秒完。
    // 旧形下 A 晚到 ⇒ A 的 V2 单盖在 B 的 V3 单上＝面板停在陈旧电路。
    const origRead = vscode.workspace.fs.readFile;
    let aReads = 0, cReads = 0;
    (vscode.workspace.fs as any).readFile = (u: any) => {
      const p = String(u?.path ?? '');
      if (p.endsWith('/a.v')) {
        aReads++;
        if (aReads === 1) {
          const bytes = new TextEncoder().encode('module a(input wire x, output wire y); assign y = x; // V2\nendmodule\n');
          vscode.seedText(`${ROOT}/a.v`, 'module a(input wire x, output wire y); assign y = ~x; // V3\nendmodule\n');   // 改盘事件
          return Promise.resolve(bytes);
        }
        return origRead(u);
      }
      if (p.endsWith('/c.v')) {
        cReads++;
        if (cReads === 1) {
          const bytes = new TextEncoder().encode('module c(input wire x, output wire y); assign y = x;\nendmodule\n');
          return new Promise((res) => setTimeout(() => res(bytes), 80));
        }
      }
      return origRead(u);
    };

    const doc = { uri: topUri } as any;
    const pA = cp.recompileOnSave(c, doc, ensurePanel);
    await new Promise((r) => setTimeout(r, 0));   // A 走到 c.v 的 80ms 慢尾（a.v 的 V2 已抓、盘已翻 V3）
    const pB = cp.recompileOnSave(c, doc, ensurePanel);
    await Promise.all([pA, pB]);

    // X17（20 号档·2026-11-21）指纹闸翻新口径：A 抓的是改盘前的 V2 现场——与**已上屏**那张全同
    // （首编译就是 V2）⇒ 指纹闸跳过 A 的重推（重复内容重推＝画布白闪）；B 的 V3 压尾上屏。
    expect(msgs.length).toBe(2);
    // 唯一不变式＝**最后上屏的是最新一发**：旧形这里＝A 迟到的 V2 盖回（竞窗实锤）；
    // 泵化后 A 的在飞旧单与上屏单同指纹＝不惊动画布，B 的新单恒压尾。
    expect(aContentOf(msgs[1])).toContain('V3');
  });

  it('② 风暴：连发 20 发重编译触发，合并上屏（⛔ 20 份全价闭包重叠跑）', async () => {
    seedBase();
    const cp = await import('../../extension/src/compilePanel');
    const { msgs, ensurePanel } = recorder();
    const c = ctx() as any;
    const topUri = vscode.Uri.file(`${ROOT}/top.v`);
    await cp.compileAndShow(c, topUri, ensurePanel);
    expect(msgs.length).toBe(1);

    const pending: Promise<void>[] = [];
    for (let i = 0; i < 20; i++) pending.push(cp.recompileOnExternalChange(c, topUri, ensurePanel));
    await Promise.all(pending);

    // 合并口径：在飞 1 发＋待发并成 1 发 ⇒ 最多 2 次重编译（总推单 ≤3）。
    expect(msgs.length).toBeLessThanOrEqual(3);
    expect(aContentOf(msgs[msgs.length - 1])).toContain('V2');   // 内容没被搅乱
  });

  it('③ 顺序：recompile 与 compileAndShow（换入口）并发 ⇒ 推单序＝请求序（FIFO），lastJob 落新入口', async () => {
    seedBase();
    vscode.seedText(`${ROOT}/b.v`, 'module b(input wire x, output wire y); assign y = x; // B1\nendmodule\n');
    const cp = await import('../../extension/src/compilePanel');
    const { msgs, ensurePanel } = recorder();
    const c = ctx() as any;
    const topUri = vscode.Uri.file(`${ROOT}/top.v`);
    const bUri = vscode.Uri.file(`${ROOT}/b.v`);
    await cp.compileAndShow(c, topUri, ensurePanel);

    // 先发重编译（拖 40ms）＋后发换入口 compileAndShow（秒回）——旧形下 compileAndShow 先上完，
    // 迟到的重编译再盖回去＝面板回退到 top.v（用户刚点了 b.v）。
    const origRead = vscode.workspace.fs.readFile;
    (vscode.workspace.fs as any).readFile = (u: any) => {
      if (String(u?.path ?? '').endsWith('/a.v')) {
        return new Promise((res) => setTimeout(() => res(new TextEncoder().encode('module a(input wire x, output wire y); assign y = x; // V2\nendmodule\n')), 40));
      }
      return origRead(u);
    };
    const doc = { uri: topUri } as any;
    const pA = cp.recompileOnSave(c, doc, ensurePanel);
    const pB = cp.compileAndShow(c, bUri, ensurePanel);
    await Promise.all([pA, pB]);

    // X17 指纹闸翻新口径：A 的重算内容与已上屏那张全同（top.v V2 现场未变）⇒ 指纹闸跳过 A 重推；
    // B 换入口（b.v）指纹必异 ⇒ 必推。旧形下 A/B 各自全单上屏＝3 发。
    expect(msgs.length).toBe(2);
    expect(msgs[1].entryName).toBe('b.v');   // 最后上屏＝最后请求的那颗（换入口不被旧重编译盖回）
    expect(cp.lastJobInfo()?.entry.replace(/\\/g, '/')).toBe(`${ROOT}/b.v`);
  });

  it('④ X9 面板在场闸（20 号档·2026-11-20）：面板已关 ⇒ recompileOnSave 一颗不排、ensurePanel 一颗不叫（⛔ 无邀请重开抢焦点）；开回来照走（闸⛔ 误杀常态）', async () => {
    seedBase();
    const cp = await import('../../extension/src/compilePanel');
    const { hostState } = await import('../../extension/src/hostState');
    const c = ctx() as any;
    const topUri = vscode.Uri.file(`${ROOT}/top.v`);
    const doc = { uri: topUri } as any;
    // 先在「面板开着」的世界落 lastJob（老判据的原样环境）
    await cp.compileAndShow(c, topUri, recorder().ensurePanel);
    // 面板关了（extension.ts 的 onDidDispose 清 hostState.panelOpen）：保存钩子整颗静默
    hostState.panelOpen = false;
    const msgs: any[] = [];
    const panel = { webview: { postMessage: (m: any) => { msgs.push(m); return Promise.resolve(true); } } };
    let ensureCalls = 0;
    const ensure = (async () => { ensureCalls++; return panel; }) as any;
    await cp.recompileOnSave(c, doc, ensure);
    expect(ensureCalls, '面板关了＝ensurePanel ⛔ 被叫（无邀请重开）').toBe(0);
    expect(msgs.length, '面板关了＝编译单 ⛔ 排队 ⛔ 上屏').toBe(0);
    // 外部改盘路（fs watcher→recompileOnExternalChange）走同一颗闸：agent 改闭包内源码也一颗不发
    await cp.recompileOnExternalChange(c, topUri, ensure);
    expect(ensureCalls, '外部改盘路同闸：ensure ⛔ 被叫').toBe(0);
    expect(msgs.length, '外部改盘路同闸：零推单').toBe(0);
    // 开回来：同一发钩子照走（闸只拦「面板不在场」，⛔ 误杀常态）
    hostState.panelOpen = true;
    await cp.recompileOnSave(c, doc, ensure);
    expect(ensureCalls, '面板开着＝ensure 被叫').toBeGreaterThanOrEqual(1);
    expect(msgs.length, '面板开着＝重编译推单照走').toBe(1);
  });
});

const readTextAt = async (rel: string): Promise<string> =>
  new TextDecoder().decode(await vscode.workspace.fs.readFile(vscode.Uri.file(`${ROOT}/${rel}`)));

describe('编译入口自动生成目录配置', () => {
  it('缺表＋传递依赖：入口与各依赖宿主目录分别建表，并逐层补齐可解析绑定', async () => {
    vscode.seedText(`${ROOT}/src/top.v`, 'module top(); child u0(); endmodule\n');
    vscode.seedText(`${ROOT}/lib/child.v`, 'module child(); leaf u1(); endmodule\n');
    vscode.seedText(`${ROOT}/lib/leaf.v`, 'module leaf(); endmodule\n');
    const cp = await import('../../extension/src/compilePanel');
    const { msgs, ensurePanel } = recorder();
    await cp.compileAndShow(ctx() as any, vscode.Uri.file(`${ROOT}/src/top.v`), ensurePanel);
    expect(msgs).toHaveLength(1);
    expect(msgs[0].bindingErrors).toBeUndefined();
    expect(msgs[0].files.map((f: any) => f.name).sort()).toEqual(['lib/child.v', 'lib/leaf.v', 'src/top.v']);
    const table = JSON.parse(await readTextAt('src/.verilogviz.json'));
    expect(Object.keys(table).sort()).toEqual(['bindings', 'circuits']);
    expect(table.circuits).toEqual([]);
    expect(table.bindings['top.v::child']).toBe('../lib/child.v');
    const childTable = JSON.parse(await readTextAt('lib/.verilogviz.json'));
    expect(childTable.bindings['child.v::leaf']).toBe('leaf.v');
    await expect(vscode.workspace.fs.readFile(vscode.Uri.file(`${ROOT}/.verilogviz.json`))).rejects.toBeTruthy();
  });

  it('已有完整表＝编译后字节原样，⛔ 覆盖用户配置', async () => {
    vscode.seedText(`${ROOT}/top.v`, 'module top(); child u0(); endmodule\n');
    vscode.seedText(`${ROOT}/child.v`, 'module child(); endmodule\n');
    const raw = '{\n  "custom": {"keep": true},\n  "bindings": {"child": "child.v"},\n  "circuits": []\n}\n';
    vscode.seedText(`${ROOT}/.verilogviz.json`, raw);
    const cp = await import('../../extension/src/compilePanel');
    const { msgs, ensurePanel } = recorder();
    await cp.compileAndShow(ctx() as any, vscode.Uri.file(`${ROOT}/top.v`), ensurePanel);
    expect(msgs[0].bindingErrors).toBeUndefined();
    expect(await readTextAt('.verilogviz.json')).toBe(raw);
  });

  it('已有表缺字段＝补 circuits，保留私货与旧绑定，只新增缺失绑定', async () => {
    vscode.seedText(`${ROOT}/top.v`, 'module top(); child u0(); leaf u1(); endmodule\n');
    vscode.seedText(`${ROOT}/child.v`, 'module child(); endmodule\n');
    vscode.seedText(`${ROOT}/leaf.v`, 'module leaf(); endmodule\n');
    vscode.seedText(`${ROOT}/.verilogviz.json`, JSON.stringify({ custom: { keep: 1 }, bindings: { child: 'child.v' } }));
    const cp = await import('../../extension/src/compilePanel');
    const { msgs, ensurePanel } = recorder();
    await cp.compileAndShow(ctx() as any, vscode.Uri.file(`${ROOT}/top.v`), ensurePanel);
    expect(msgs[0].bindingErrors).toBeUndefined();
    expect(JSON.parse(await readTextAt('.verilogviz.json'))).toEqual({
      custom: { keep: 1 }, circuits: [], bindings: { child: 'child.v', 'top.v::leaf': 'leaf.v' },
    });
  });

  it('坏表＝拒绝编译且盘字节原样，不会静默重建', async () => {
    vscode.seedText(`${ROOT}/top.v`, 'module top(); endmodule\n');
    const bad = '{broken';
    vscode.seedText(`${ROOT}/.verilogviz.json`, bad);
    const cp = await import('../../extension/src/compilePanel');
    await expect(cp.compileAndShow(ctx() as any, vscode.Uri.file(`${ROOT}/top.v`), recorder().ensurePanel))
      .rejects.toMatchObject({ code: 'HANDLER_ERROR' });
    expect(await readTextAt('.verilogviz.json')).toBe(bad);
  });

  it('根外实参 ⇒ 零配置写入（路径只取工程内编译实参）', async () => {
    vscode.seedText('D:/outside/top.v', 'module top(); endmodule\n');
    const cp = await import('../../extension/src/compilePanel');
    await cp.compileAndShow(ctx() as any, vscode.Uri.file('D:/outside/top.v'), recorder().ensurePanel);
    expect(vscode.state.writeCalls.filter((w) => w.path.endsWith('.verilogviz.json'))).toHaveLength(0);
  });
});
