// @vitest-environment node
// ============================================================================
// R530（20 号档·2026-11-21）「壳尾批」判据（X17/X20/X21/X23/X24）：
//  · X17：编译泵指纹闸——closureSignature 搬 shared/compileClosure（两壳共主），
//    泵上「同面板＋同指纹＝零重推」（连按 Ctrl+S 三次不再三发全单重推惊动画布）；
//    换面板/ready 握手/换根 reset 三例外必重推（⛔ 让闸吃出「改了没反应」）。
//  · X20：受限模式双闸——ensureDirMeta 静默跳过（打开敌工程 .djs ⛔ 自动建表）；
//    OS 拖入直写盘（writeDropped）有声拦（workspaceWriteTrusted 先例族）。
//  · X21：写并发锁 per-rel（writeSourceText 补 appendChains 同形链——同档两枪并发写
//    字节静默丢）；mcpBridge 连接帽 32（桌面 MAX_LIVE_CONNS 同数）＋派发注释改实话
//    （逐枪并发、回包不保序、配对靠 id）。
//  · X23：整读字节帽补挂 13 读点（res.parseFile＋graph 十颗＋user.runTool graphPath）——
//    主人 SOURCE_READ_CAP_BYTES 2MB，stat 过帽即拒（⛔ 先读后量），桌面 N13 同句式。
//  · X24：sim.* 宿主投递改真广播（桌面 app.emit 同形）——activeCanvas 从单颗 current
//    升级注册表；标题栏命令单发照旧走 current（那族语义是「正在看的那颗」）。
// ============================================================================
import { describe, it, expect, beforeEach, vi } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';

type Stub = typeof import('./vscodeApiStub');
let vscode: Stub;

const ROOT = 'D:/r530';
const EXT_DIR = 'D:/vv-studio/vscode/extensions/verilog-visualizer';
const GLOBAL_HOME = 'C:/Users/x/AppData/Roaming/VV/User/globalStorage/local.verilog-visualizer-vscode';
const PROD = 1;   // 与 vscode.ExtensionMode.Production 同值

beforeEach(async () => {
  vi.resetModules();
  vscode = await import('vscode') as unknown as Stub;
  vscode.resetMachine();
});

const ctx = () => ({
  subscriptions: [] as any[],
  extensionUri: vscode.Uri.file(EXT_DIR),
  extensionPath: EXT_DIR,
  globalStorageUri: vscode.Uri.file(GLOBAL_HOME),
  extensionMode: PROD,
});

/** 泵级直调环境（compilePump.test.ts 同款：workspaceFolders＋panelOpen 旗——⛔ 全 boot） */
async function pumpEnv() {
  vscode.resetMachine({ workspaceFolders: [{ uri: vscode.Uri.file(ROOT), name: 'r530', index: 0 }] });
  const { hostState } = await import('../../extension/src/hostState');
  hostState.panelOpen = true;
}

function seedBase() {
  vscode.seedText(`${ROOT}/top.v`, 'module top(input wire x, output wire y); wire s, t; a u0 (.x(x), .y(s)); c u1 (.x(x), .y(t)); assign y = s & t; endmodule\n');
  vscode.seedText(`${ROOT}/a.v`, 'module a(input wire x, output wire y); assign y = x; endmodule\n');
  vscode.seedText(`${ROOT}/c.v`, 'module c(input wire x, output wire y); assign y = x;\nendmodule\n');
  vscode.seedText(`${ROOT}/.verilogviz.json`, JSON.stringify({ circuits: [], bindings: { a: 'a.v', c: 'c.v' } }));
}

/** 面板记录桩：postMessage 全落流水；与 compilePanel 的 EnsurePanel 同签名 */
function recorder() {
  const msgs: any[] = [];
  const panel = { webview: { postMessage: (m: any) => { msgs.push(m); return Promise.resolve(true); } } };
  return { msgs, panel, ensurePanel: (async () => panel) as any };
}

/** 起一次宿主＋放干装载（r529 册同款顺序：清场→铺盘→activate→放干） */
async function boot(opts: { folders?: string[], seed?: Record<string, string> } = {}) {
  process.env.VV_MCP = 'off';
  const ext = await import('../../extension/src/extension');
  const { __resetAuditForTest } = await import('../../extension/src/apiAudit');
  __resetAuditForTest();
  vscode.resetMachine({
    workspaceFolders: (opts.folders ?? [ROOT]).map((f, i) => ({ uri: vscode.Uri.file(f), name: f, index: i })),
  });
  for (const [p, text] of Object.entries(opts.seed || {})) vscode.seedText(p, text);
  ext.activate(ctx() as any);
  await new Promise((r) => setTimeout(r, 30));
  return ext;
}

/** 源码钉防注释逃逸：先剥行注释再钉（r529 册同款——调用被 `//` 注掉时裸 toMatch 照样命中） */
const noLineComments = (s: string) => s.replace(/^[ \t]*\/\/.*$/gm, '');
const srcOf = (rel: string) => fs.readFileSync(path.resolve(__dirname, rel), 'utf8');

const agent = { surface: 'mcp' as const, subject: 'agent', interactive: false };

describe('X17：编译泵指纹闸（同指纹零重推＋三例外必重推）', () => {
  it('① 同指纹零重推：compileAndShow 后连发 3 次保存重编译（内容未变）⇒ 推单恒 1 发（修前＝4 发全单重推惊动画布）', async () => {
    await pumpEnv();
    seedBase();
    const cp = await import('../../extension/src/compilePanel');
    const { msgs, ensurePanel } = recorder();
    const c = ctx() as any;
    const topUri = vscode.Uri.file(`${ROOT}/top.v`);
    await cp.compileAndShow(c, topUri, ensurePanel);
    expect(msgs.length).toBe(1);
    const doc = { uri: topUri } as any;
    for (let i = 0; i < 3; i++) await cp.recompileOnSave(c, doc, ensurePanel);
    expect(msgs.length, '同面板＋同指纹＝零重推（重复内容重推＝画布白闪）；修前每次保存一发全单').toBe(1);
    expect(cp.lastJobInfo()?.entry.replace(/\\/g, '/'), 'lastJob 照更（跳过的只是重推，⛔ 丢最近单的锚）').toBe(`${ROOT}/top.v`);
  });

  it('② 换面板必重推：同指纹但面板对象换了（关了重开）⇒ 新画布重推（⛔ 让闸吃出「重开画布空屏」）', async () => {
    await pumpEnv();
    seedBase();
    const cp = await import('../../extension/src/compilePanel');
    const a = recorder();
    const b = recorder();
    const c = ctx() as any;
    const topUri = vscode.Uri.file(`${ROOT}/top.v`);
    await cp.compileAndShow(c, topUri, a.ensurePanel);
    expect(a.msgs.length).toBe(1);
    const doc = { uri: topUri } as any;
    await cp.recompileOnSave(c, doc, b.ensurePanel);   // 内容未变但换面板对象
    expect(b.msgs.length, '新画布内存是空的——同指纹也必推（闸只比「与已上屏那张」）').toBe(1);
  });

  it('③ ready 握手（flushPendingCompile）同指纹必重推：先清指纹再补推（⛔ 闸把补推当「没变」吞了＝空屏到下次保存）', async () => {
    await pumpEnv();
    seedBase();
    const cp = await import('../../extension/src/compilePanel');
    const { msgs, panel, ensurePanel } = recorder();
    const c = ctx() as any;
    const topUri = vscode.Uri.file(`${ROOT}/top.v`);
    await cp.compileAndShow(c, topUri, ensurePanel);
    expect(msgs.length).toBe(1);
    await cp.flushPendingCompile(c, panel as any);   // webview 刚装载＝屏幕空
    expect(msgs.length, 'ready＝刚装载的空画布——同指纹必须重推（清指纹在前）').toBe(2);
  });

  it('④ 换根 reset 后必重推：resetCompilePanelForRootSwitch 清指纹＋面板，新根第一张必推', async () => {
    await pumpEnv();
    seedBase();
    const cp = await import('../../extension/src/compilePanel');
    const { msgs, ensurePanel } = recorder();
    const c = ctx() as any;
    const topUri = vscode.Uri.file(`${ROOT}/top.v`);
    await cp.compileAndShow(c, topUri, ensurePanel);
    expect(msgs.length).toBe(1);
    cp.resetCompilePanelForRootSwitch();
    await cp.compileAndShow(c, topUri, ensurePanel);   // 同入口同内容但换过根
    expect(msgs.length, 'reset 清指纹——新根首单必推（⛔ 旧根指纹把新根首单当「没变」吞了）').toBe(2);
  });

  it('⑤ 源码钉：指纹主人＝shared/compileClosure（R473 注随迁）＋autoRecompile 原路 re-export＋泵闸/清指纹三处', () => {
    const shared = noLineComments(srcOf('../../shared/compileClosure.ts'));
    expect(shared, 'closureSignature 主人在 shared（两壳共主——⛔ 在哪一颗壳里再养第二份 djb2）')
      .toContain('export function closureSignature(job: CompileJob): string');
    expect(shared, 'R473：bindingErrors/anchors 必须进指纹（只改表不改源＝错误面全换）')
      .toContain('bindingErrors/anchors **必须进指纹**');
    const auto = noLineComments(srcOf('../../src/canvas/autoRecompile.ts'));
    expect(auto, 'autoRecompile 原路 re-export（既有 import 面 tests/unit/autoRecompile.test.ts 零动）')
      .toContain('export { closureSignature };');
    const cp = noLineComments(srcOf('../../extension/src/compilePanel.ts'));
    expect(cp, '泵闸：同面板＋同指纹＝跳过重推（lastJob 照更、done 照结）')
      .toContain('if (panel === lastPushedPanel && sig === lastPushedSig) { req.done(); continue; }');
    expect(cp, 'ready 握手先清指纹（空画布同指纹也必推）').toContain('lastPushedSig = null;');
    expect(cp, '换根 reset 同清（新根首单必推）').toContain('lastPushedPanel = undefined;');
  });
});

describe('X20：受限模式双闸（自动路径静默＋用户动作有声）', () => {
  const untrust = () => { (vscode.state.workspace as { trusted?: boolean }).trusted = false; };
  const trust = () => { (vscode.state.workspace as { trusted?: boolean }).trusted = true; };

  it('① ensureDirMeta 受限直调：返回 null＋零写盘（打开敌工程 .djs ⛔ 自动建表）；信任恢复照建（闸⛔ 误杀常态）', async () => {
    vscode.resetMachine({ workspaceFolders: [{ uri: vscode.Uri.file(ROOT), name: 'r530', index: 0 }] });
    const { ensureDirMeta } = await import('../../extension/src/sandboxFiles');
    vscode.state.writeCalls.length = 0;
    untrust();
    const r = await ensureDirMeta(ctx() as any, 'sub');
    expect(r, '受限＝静默跳过（自动路径不弹噪音——与 normalizeBindingsDisk 同款姿态）').toBeNull();
    expect(vscode.state.writeCalls.filter((w) => w.path.endsWith('.verilogviz.json')).length, '受限＝零建表写盘').toBe(0);
    let threw = false;
    try { await vscode.workspace.fs.readFile(vscode.Uri.file(`${ROOT}/sub/.verilogviz.json`)); } catch { threw = true; }
    expect(threw, '盘上真没有那颗表（⛔ 假 null 真写盘）').toBe(true);
    trust();
    const ok = await ensureDirMeta(ctx() as any, 'sub');
    expect(ok && String((ok as any).path), '信任恢复＝照建空模板（闸只拦受限，⛔ 误杀常态）').toContain('.verilogviz.json');
  });

  it('② 源码钉：ensureDirMeta 静默闸＋writeDropped 有声闸（拖入直写盘＝没走工具层的直调写面）', () => {
    const sbx = noLineComments(srcOf('../../extension/src/sandboxFiles.ts'));
    expect(sbx, 'ensureDirMeta 的 isTrusted 静默闸').toContain('if (!vscode.workspace.isTrusted) return null;');
    const ext = noLineComments(srcOf('../../extension/src/extension.ts'));
    expect(ext, 'OS 拖入直写盘前置闸（workspaceWriteTrusted 先例族；feature 名走 t()）')
      .toContain("if (!workspaceWriteTrusted(t('拖入导入'))) return;");
  });
});

describe('X21：写并发锁＋连接帽＋派发实话', () => {
  it('① writeSourceText 两枪并发同档：各完整落笔（链式串行——⛔ 交错写丢字节），终态＝某一发全文', async () => {
    vscode.resetMachine({ workspaceFolders: [{ uri: vscode.Uri.file(ROOT), name: 'r530', index: 0 }] });
    const { writeSourceText } = await import('../../extension/src/toolsFs');
    const root = vscode.Uri.file(ROOT);
    const pA = writeSourceText(root, 'w.v', 'module w(input wire x, output wire y); assign y = x; endmodule\n', false);
    const pB = writeSourceText(root, 'w.v', 'module w2(input wire a, output wire b); assign b = a; endmodule\n', false);
    const rs = await Promise.all([pA, pB]);
    expect(rs[0].bytes, 'A 完整落笔').toBeGreaterThan(0);
    expect(rs[1].bytes, 'B 完整落笔（链式串行——两枪都活着，⛔ 交错半途）').toBeGreaterThan(0);
    const final = new TextDecoder().decode(await vscode.workspace.fs.readFile(vscode.Uri.file(`${ROOT}/w.v`)));
    expect(['module w(', 'module w2('].some((m) => final.startsWith(m)), '终态＝某一发全文（写帽/stat 都读到稳定现场）').toBe(true);
  });

  it('② 源码钉：writeChains 接棒形（appendChains 同形）＋MAX_LIVE_CONNS 32＋到帽 destroy＋派发实话两句', () => {
    const tf = noLineComments(srcOf('../../extension/src/toolsFs.ts'));
    expect(tf, '写链接棒：prev.catch 接棒（前一枪成败都放行下一枪）')
      .toContain('const next = prev.catch(() => undefined).then(() => writeSourceTextLocked(root, rel, content));');
    expect(tf, '链尾才摘（⛔ 把别人的下一棒摘掉）').toContain('if (writeChains.get(rel) === next) writeChains.delete(rel);');
    const mb = noLineComments(srcOf('../../extension/src/mcpBridge.ts'));
    expect(mb, '并发连接帽＝桌面 mcpserver.rs::MAX_LIVE_CONNS 同数 32').toContain('const MAX_LIVE_CONNS = 32;');
    expect(mb, '到帽拒这一发（⛔ 无界涨 socket）').toContain('if (conns.size >= MAX_LIVE_CONNS)');
    expect(mb, '拒法＝断线＋stderr 记').toContain('sock.destroy();');
    expect(mb, '派发实话①：逐枪并发（慢审批 ⛔ 挡快枪）').toContain('派发是**逐枪并发**的');
    expect(mb, '派发实话②：回包不保序、配对靠 id').toContain('**回包不保序**');
  });
});

describe('X23：整读字节帽补挂 13 读点（stat 过帽即拒——⛔ 先读后量）', () => {
  it('① 超帽 .v 打 res.parseFile：TOO_LARGE 同句式＋readFile 零读入（只 stat）', async () => {
    const { SOURCE_READ_CAP_BYTES } = await import('../../shared/verilogDomain');
    const fat = 'module big(input wire x); endmodule\n' + '// ' + 'x'.repeat(SOURCE_READ_CAP_BYTES);
    await boot({ seed: { [`${ROOT}/fat.v`]: fat } });
    const spy = vi.spyOn(vscode.workspace.fs, 'readFile');
    const { executeTool } = await import('../../extension/src/toolRegistry');
    await expect(executeTool(ctx() as any, agent, 'res.parseFile', { path: 'fat.v' }),
      '超帽巨物在 stat 那一关就拒（⛔ 整颗进内存后才见 judgment）').rejects.toThrow(/API_TOO_LARGE.*2MB/);
    expect(spy.mock.calls.filter((c) => String(c[0]?.path ?? '').endsWith('/fat.v')).length, '拒在 readFile 之前＝零读入').toBe(0);
    spy.mockRestore();
  });

  it('② 超帽 .djs 打 graph.read：TOO_LARGE＋零读入（修前＝2MB+ 巨物整颗进折图内核）', async () => {
    const { SOURCE_READ_CAP_BYTES } = await import('../../shared/verilogDomain');
    const fatDjs = '{"cells":[]}' + ' '.repeat(SOURCE_READ_CAP_BYTES);
    await boot({ seed: { [`${ROOT}/fat.djs`]: fatDjs } });
    const spy = vi.spyOn(vscode.workspace.fs, 'readFile');
    const { executeTool } = await import('../../extension/src/toolRegistry');
    await expect(executeTool(ctx() as any, agent, 'graph.read', { path: 'fat.djs' }),
      'graph 族读点同帽（桌面 graph 族无帽＝两壳分叉注册销账残余；扩展侧先收口）').rejects.toThrow(/API_TOO_LARGE.*2MB/);
    expect(spy.mock.calls.filter((c) => String(c[0]?.path ?? '').endsWith('/fat.djs')).length, '折图内核前就拒＝零读入').toBe(0);
    spy.mockRestore();
  });

  it('③ 帽下常态照走（闸⛔ 误杀）：parseFile/graph.read 帽内文件照常回包', async () => {
    await boot({ seed: {
      [`${ROOT}/ok.v`]: 'module ok(input wire a, output wire b); assign b = a; endmodule\n',
      [`${ROOT}/ok.djs`]: '{"cells":[{"type":"Input","net":"a"},{"type":"Output","net":"y"}]}',
    } });
    const { executeTool } = await import('../../extension/src/toolRegistry');
    const pf = await executeTool(ctx() as any, agent, 'res.parseFile', { path: 'ok.v' }) as any;
    expect(pf.kind).toBe('verilog');
    const gr = await executeTool(ctx() as any, agent, 'graph.read', { path: 'ok.djs' }) as any;
    expect(gr.cells.length).toBe(2);
  });

  it('④ 源码钉：assertReadCap 判官＋13 读点全挂（parseFile＋graph 十颗＋runTool graphPath）', () => {
    const td = noLineComments(srcOf('../../extension/src/toolsDomain.ts'));
    expect(td, '判官本体：stat 过帽即拒 TOO_LARGE 同句（桌面 N13 镜像）')
      .toContain('if (st.size > SOURCE_READ_CAP_BYTES)');
    expect(td, '拒语与 res.readProjectFile:1758 同句').toContain('`[API_TOO_LARGE] 文件过大（${st.size}B > 2MB）：⛔ 整读`');
    const n = (td.match(/await assertReadCap\(/g) || []).length;
    expect(n, '挂点恰 13：res.parseFile＋graph.read/cone/loops/paths/drc/hierarchy/impact(×2)/timingShape/cdc/expr＋user.runTool graphPath（摘一颗＝少一颗）').toBe(13);
  });
});

describe('X24：sim.* 宿主投递真广播（桌面 app.emit 同形）', () => {
  it('① 双注册画布各收一份；标题栏单发只打最近注册那颗；全清＝false（NOT_FOUND 支）', async () => {
    const ac = await import('../../extension/src/activeCanvas');
    const mk = () => { const got: any[] = []; const webview: any = { postMessage: (m: any) => { got.push(m); return Promise.resolve(true); } }; return { got, webview }; };
    const a = mk(); const b = mk();
    ac.setActiveCanvas(a.webview, 'panel');
    ac.setActiveCanvas(b.webview, 'doc');
    expect(await ac.pushToAllCanvases({ vvh: 'push', op: 'canvasCmd', cmd: 'sim.stepOnce' }), '双注册任一成＝true').toBe(true);
    expect(a.got.length, 'panel 画布也收到（修前只发最近一颗＝另一颗永远收不到 sim 推送）').toBe(1);
    expect(b.got.length, 'doc 画布收到').toBe(1);
    expect(await ac.pushToActiveCanvas({ op: 'sim' }), '标题栏命令单发照旧（那族语义是「正在看的那颗」）').toBe(true);
    expect(a.got.length, '单发⛔ 抢答后台画布').toBe(1);
    expect(b.got.length, '单发只打最近注册那颗').toBe(2);
    ac.clearActiveCanvas(b.webview);
    expect(await ac.pushToAllCanvases({ x: 2 })).toBe(true);
    expect(a.got.length, '摘一颗＝其余照播').toBe(2);
    expect(b.got.length, '已摘的那颗不再收').toBe(2);
    ac.clearActiveCanvas(a.webview);
    expect(await ac.pushToAllCanvases({ x: 3 }), '全清＝false（消费方折 NOT_FOUND）').toBe(false);
  });

  it('② 源码钉：注册表形＋toolsDomain 消费改真广播（⛔ 标题栏命令跟着改成广播）', () => {
    const ac = noLineComments(srcOf('../../extension/src/activeCanvas.ts'));
    expect(ac, '注册表本体').toContain('const registry = new Map<vscode.Webview, CanvasKind>();');
    expect(ac, '广播＝全部注册画布各投一份（宿主零过滤——前端按 args.canvas 自滤，两壳同形）')
      .toContain('Promise.all([...registry.keys()].map((w) => w.postMessage(msg)');
    const td = noLineComments(srcOf('../../extension/src/toolsDomain.ts'));
    expect(td, 'simPushTool 消费＝pushToAllCanvases（修前 pushToActiveCanvas 单发）')
      .toContain("await pushToAllCanvases({ vvh: 'push', op: 'canvasCmd', cmd, id, args: effective })");
    const ext = noLineComments(srcOf('../../extension/src/extension.ts'));
    expect(ext, '标题栏三命令照旧单发（pushToActiveCanvas ⛔ 跟着改——广播会把命令发给后台画布）')
      .toContain("registerCommand('verilogViz.exportSvg', () => void pushToActiveCanvas(");
  });
});
