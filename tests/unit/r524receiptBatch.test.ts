// @vitest-environment node
// ============================================================================
// R524（21 号档·2026-11-21）「回执半环批」判据（W11/W13/W14/W15/W16/W17/W18）：
//  · W11：extension.ts 六颗（档载五处＋fs.move 档外补漏第六处）UI 命令的
//    `.catch(() => undefined)` 吞单改上脸——拒单/炸单一条「{what}失败：{err}」红字
//    （toolRegistry.toolFailToast），materialize 拒后 ⛔ 再落「没有需要固化」谎脸。
//    CALLER_UI 走 isOwnUi 豁免 ⇒ NOT_APPROVED 到不了命令层，catch 所见皆该有脸。
//  · W13：wirePanel 装载竞态——面板关闭后装载 IIFE 复苏 ⛔ 再写 html/登记画布。
//    ⚠ `WebviewPanel` 公开 API **没有** disposed 属性（@types/vscode 实证）：旗只能
//    在 onDidDispose 里置（面板关闭的唯一官方信号），IIFE 复苏先看旗再动。
//  · W14：openExamples 漏 Workspace Trust 前置闸（三颗新建命令都有，独它没有——
//    它直写工作区 examples/）。
//  · W15：examples.ts 三新建命令吞单上脸＋裸中文 prompt/value/placeHolder 过 t()。
//  · W16：bindingPanel 写回 IIFE 无 catch＝unmanaged rejection；挂 catch 上脸
//    「绑定未写入：{err}」（单数 err＝工具层那句；复数 errs＝validateBindingTarget 那句，两键分立）。
//  · W17：bindingDataFor 裸 JSON.parse——坏 .djs 档整个弹窗炸死；改零实例静默降级
//    （对照 customEditors.subcircuitsOf 同款）。
//  · W18：VvCircuitDocument._history 无帽——长会话（每步一颗全量序列化）内存无帽涨；
//    帽 50 剪最老（undo 保最近 50 步；redo 是闭包捕获 ⛔ 读栈，剪枝不影响）。
// ============================================================================
import { describe, it, expect, beforeEach, vi } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';

type Stub = typeof import('./vscodeApiStub');
let vscode: Stub;

const ROOT = 'D:/r524';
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

const untrust = () => { (vscode.state.workspace as { trusted?: boolean }).trusted = false; };

/** activate 后**不**放干装载 IIFE（W13 竞态案要在装载挂起时动手；其余案用 boot 的放干形）。 */
async function bootRaw(opts: { folders?: string[], seed?: Record<string, string> } = {}) {
  process.env.VV_MCP = 'off';
  const ext = await import('../../extension/src/extension');
  const { __resetAuditForTest } = await import('../../extension/src/apiAudit');
  __resetAuditForTest();
  vscode.resetMachine({
    workspaceFolders: (opts.folders ?? [ROOT]).map((f, i) => ({ uri: vscode.Uri.file(f), name: f, index: i })),
  });
  for (const [p, text] of Object.entries(opts.seed || {})) vscode.seedText(p, text);
  ext.activate(ctx() as any);
  return ext;
}

/** 起一次宿主＋放干装载（extensionHost.test.ts 同款顺序：清场→铺盘→activate→放干）。 */
async function boot(opts: { folders?: string[], seed?: Record<string, string> } = {}) {
  const ext = await bootRaw(opts);
  await new Promise((r) => setTimeout(r, 30));
  return ext;
}

/** 源码钉防注释逃逸：先剥行注释再钉（变异验证实证：调用被 `//` 注掉时裸 toMatch 照样命中） */
const noLineComments = (s: string) => s.replace(/^[ \t]*\/\/.*$/gm, '');
const srcOf = (rel: string) => fs.readFileSync(path.resolve(__dirname, rel), 'utf8');

describe('W11：六颗命令的拒单/炸单上脸（⛔ 吞成"点了没反应"）', () => {
  it('受限模式里重命名：红字含「重命名失败」与拒因（旧形＝静默无下文）', async () => {
    await boot({ seed: { [`${ROOT}/fsm.djs`]: '{"cells":[]}' } });
    untrust();
    vscode.state.inputBoxResult = 'gates';
    await vscode.commands.executeCommand('verilogViz.renameFile', vscode.Uri.file(`${ROOT}/fsm.djs`));
    const face = vscode.state.errorMessages.find((m: string) => m.includes('重命名失败'));
    expect(face, '拒单必须上脸（W11 正身）').toBeTruthy();
    expect(face).toContain('fs.rename');          // 拒因来自工具层那串（⛔ 自编文案）
  });

  it('受限模式里固化自动绑定：「固化自动绑定失败」上脸＋「没有需要固化」谎脸死（旧形 r=undefined 落谎脸）', async () => {
    await boot({ seed: {
      [`${ROOT}/top.djs`]: '{"cells":[{"type":"Subcircuit","celltype":"counter"}]}',
      [`${ROOT}/counter.djs`]: '{"cells":[]}',
      [`${ROOT}/.verilogviz.json`]: JSON.stringify({ circuits: [], bindings: {} }),
    } });
    untrust();
    await vscode.commands.executeCommand('verilogViz.materializeBindings', vscode.Uri.file(`${ROOT}/top.djs`));
    expect(vscode.state.errorMessages.some((m: string) => m.includes('固化自动绑定失败')), '拒单上脸').toBe(true);
    expect(vscode.state.infoMessages.some((m: string) => m.includes('没有需要固化')), '谎脸＝把工具层拒单说成"本来就没有"，⛔').toBe(false);
  });

  it('受限模式里删除/翻转/移动到/卸载同款上脸（四臂同环，抽样删除臂）', async () => {
    await boot({ seed: { [`${ROOT}/fsm.djs`]: '{"cells":[]}' } });
    untrust();
    vscode.state.modalChoice = '删除';
    await vscode.commands.executeCommand('verilogViz.deleteFile', vscode.Uri.file(`${ROOT}/fsm.djs`));
    expect(vscode.state.errorMessages.some((m: string) => m.includes('删除失败') && m.includes('fs.delete'))).toBe(true);
  });

  it('源码钉：extension.ts／examples.ts 里 `.catch(() => undefined)` 灭绝（吞单形⛔ 复辟）', () => {
    expect(noLineComments(srcOf('../../extension/src/extension.ts')), 'extension.ts 吞单形复辟').not.toContain('.catch(() => undefined)');
    expect(noLineComments(srcOf('../../extension/src/examples.ts')), 'examples.ts 吞单形复辟').not.toContain('.catch(() => undefined)');
  });

  it('源码钉：失败脸的主人——showErrorMessage＋`{what}失败：{err}` 两参模板；toolErrText 拼入 hint', () => {
    const tr = noLineComments(srcOf('../../extension/src/toolRegistry.ts'));
    expect(tr).toContain("showErrorMessage(t('{what}失败：{err}', { what, err: toolErrText(e) }))");
    expect(tr).toContain('`${e.message}（${e.hint}）`');   // 拒单只复述 message＝丢"下一步打哪颗"半句
  });
});

describe('W13：装载竞态——面板关在 html 装完之前', () => {
  it('activate 后、装载放干前关面板：复苏 ⛔ 再写 html（旧形照写死面板）', async () => {
    await bootRaw({});                     // activate 返回＝IIFE 挂在第一颗 await 上（微任务未跑）
    const panel: any = vscode.state.panels[0];
    expect(panel, '自动开面板（PROD＋内置扩展）').toBeTruthy();
    panel.dispose();                       // 用户在 index.html 还没读完时关面板
    await new Promise((r) => setTimeout(r, 50));
    expect(panel.html, '死面板 ⛔ 再写 html（写＝给已关窗口装载内容）').toBe('');
    expect(vscode.state.errorMessages.join(''), '已关的装载 ⛔ 拿「打不开」吓活人').not.toContain('打不开');
  });

  it('对照组：不关面板照常装载（守卫⛔ 误伤正常路径）', async () => {
    await boot({});
    expect(vscode.state.panels[0].html).toContain('<!DOCTYPE html>');
  });

  it('源码钉：旗在 onDidDispose 里置；IIFE 复苏先看旗、后写 html（顺序即正身）', () => {
    const src = srcOf('../../extension/src/extension.ts');
    const iFlag = src.indexOf('panelDisposed = true;');
    const iGuard = src.indexOf('if (panelDisposed) return;');
    const iHtml = src.indexOf('webview.html = html ??');
    expect(iFlag, '旗挂在 onDidDispose（公开 API 无 disposed 属性——onDidDispose 是唯一官方信号）').toBeGreaterThan(-1);
    expect(iGuard, '装载 IIFE 复苏先看旗').toBeGreaterThan(-1);
    expect(iHtml).toBeGreaterThan(-1);
    expect(iGuard, '看旗在写 html 之前（看了再写＝白写）').toBeLessThan(iHtml);
  });
});

describe('W14：openExamples 的 Workspace Trust 前置闸（旧形直写工作区）', () => {
  it('受限模式：亮「受限模式…打开示例电路」且用户真选了一颗也零写盘（闸在选择器之前）', async () => {
    await boot({ seed: { [`${ROOT}/top.v`]: 'module top; endmodule' } });
    untrust();
    // ⚠ 桩的 showQuickPick 只认 quickPickResult（缺省 undefined＝取消）——不喂这颗，
    //   「没写盘」就可能是"用户取消"的假绿（刀 4 实证）。喂真选中：闸在不在，盘见分晓。
    const { VERILOG_EXAMPLES } = await import('../../shared/examples');
    vscode.state.quickPickResult = { label: VERILOG_EXAMPLES[0].title, example: VERILOG_EXAMPLES[0] };
    await vscode.commands.executeCommand('verilogViz.openExamples');
    expect(vscode.state.infoMessages.some((m: string) => m.includes('受限模式') && m.includes('打开示例电路'))).toBe(true);
    expect([...vscode.state.files.keys()].some((k: string) => k.includes('examples/')), '受限模式 ⛔ 写盘（选中了也拦）').toBe(false);
  });
});

describe('W15：三颗新建命令的失败脸（examples.ts）', () => {
  it('消毒后为空（BAD_REQUEST）：「新建沙盒电路失败」上脸＋拒因在脸里（旧形＝静默）', async () => {
    await boot({});
    vscode.state.inputBoxResult = '   ';   // 消毒后为空（只剩空格）
    await vscode.commands.executeCommand('verilogViz.newSandboxFile');
    const face = vscode.state.errorMessages.find((m: string) => m.includes('新建沙盒电路失败'));
    expect(face, '拒单必须上脸（W15 正身）').toBeTruthy();
    expect(face).toContain('消毒后为空');  // 拒因来自工具层那串
  });

  it('源码钉：Trust 闸/提示文案过 t()（W19 面上的裸中文字面量随批清）', () => {
    const ex = noLineComments(srcOf('../../extension/src/examples.ts'));
    expect(ex).toContain("workspaceWriteTrusted(t('打开示例电路'))");
    expect(ex).toContain("prompt: t('新沙盒电路名（自动补 .djs 后缀）')");
    expect(ex).toContain("value: t('电路.djs')");
    expect(ex).toContain("prompt: t('新 Verilog 文件名（自动补 .v 后缀）')");
  });
});

describe('W16：绑定弹窗写回 IIFE 的 catch 上脸', () => {
  it('写回那枪被工具层拒（装载后转受限）：「绑定未写入」红字含拒因（旧形＝unmanaged rejection）', async () => {
    await boot({ seed: {
      [`${ROOT}/top.djs`]: '{"cells":[{"type":"Subcircuit","celltype":"counter"}]}',
      [`${ROOT}/counter.djs`]: '{"cells":[]}',
      [`${ROOT}/.verilogviz.json`]: JSON.stringify({ circuits: [], bindings: {} }),
    } });
    await vscode.commands.executeCommand('verilogViz.bindParts', vscode.Uri.file(`${ROOT}/top.djs`));
    const qp: any = vscode.state.quickPicks.at(-1);
    expect(qp, '弹窗开着（一级＝实例清单）').toBeTruthy();
    qp.activeItems = qp.items.filter((it: any) => it.label === 'counter');
    qp.accept();                                        // 进二级（部件清单；同一颗 picker 换 items）
    untrust();                                          // 写回那枪让工具层拒（bindings.set＝config-write）
    const part = qp.items.filter((it: any) => !it.back && !it.clear && !it.cfg).find((it: any) => /\.djs$/.test(it.label));
    expect(part, '二级里有部件可选').toBeTruthy();
    qp.activeItems = [part];
    qp.accept();                                        // 写回 IIFE 起跑
    await new Promise((r) => setTimeout(r, 30));        // 放干写回
    const face = vscode.state.errorMessages.find((m: string) => m.includes('绑定未写入'));
    expect(face, '写回半环的拒单必须上脸（W16 正身）').toBeTruthy();
    expect(face).toContain('bindings.set');
  });

  it('源码钉：IIFE 尾挂 catch、脸键＝单数 err（与 {errs} 复数句分立）', () => {
    const bp = noLineComments(srcOf('../../extension/src/bindingPanel.ts'));
    expect(bp).toContain("})().catch((e) => void vscode.window.showErrorMessage(t('绑定未写入：{err}', { err: toolErrText(e) })))");
  });
});

describe('W17：bindingDataFor 坏 .djs 档＝零实例下落（⛔ 裸抛炸弹窗）', () => {
  it('手编写坏的 .djs：instances 空、mode 照 djs、⛔ 抛（旧形＝JSON.parse 裸抛）', async () => {
    await boot({ seed: {
      [`${ROOT}/bad.djs`]: 'not-json{{{',
      [`${ROOT}/.verilogviz.json`]: JSON.stringify({ circuits: [], bindings: {} }),
    } });
    const bp = await import('../../extension/src/bindingPanel');
    const data = await bp.bindingDataFor(ctx() as any, vscode.Uri.file(`${ROOT}/bad.djs`));
    expect(data.mode).toBe('djs');
    expect(data.instances, '坏档＝零实例（弹窗照开，实例栏空）').toEqual([]);
  });
});

describe('W18：undo 栈帽（VvCircuitDocument）', () => {
  it('60 步编辑后栈恒 ≤50：undo 走 50 步回到第 10 版，第 51 步空转（⛔ undefined 填空）', async () => {
    await boot({});
    const ce = await import('../../extension/src/customEditors');
    const doc = new ce.VvCircuitDocument(vscode.Uri.file(`${ROOT}/x.djs`), '{"cells":[0]}');
    let lastUndo: (() => Promise<void>) | undefined;
    for (let i = 1; i <= 60; i++) doc.pushEdit(`{"cells":[${i}]}`, (e) => { lastUndo = async () => { await e.undo(); }; });
    expect(lastUndo, 'fire 每步都发（VS Code 撤销栈的料）').toBeTruthy();
    for (let i = 0; i < 50; i++) await lastUndo!();       // 栈里只有 c10..c59（超帽剪掉了 c0..c9）
    expect(doc.content, 'undo 保最近 50 步：50 步后＝第 10 版').toBe('{"cells":[10]}');
    await lastUndo!();
    expect(doc.content, '栈空＝空转（⛔ 把 undefined 写进 content）').toBe('{"cells":[10]}');
  });

  it('源码钉：帽 50 在 push 之后剪最老', () => {
    const ce = noLineComments(srcOf('../../extension/src/customEditors.ts'));
    expect(ce).toContain('HISTORY_CAP = 50');
    const iPush = ce.indexOf('this._history.push(previous)');
    const iSplice = ce.indexOf('this._history.splice(0');
    expect(iPush).toBeGreaterThan(-1);
    expect(iSplice, '剪枝在（不在＝帽是句空话）').toBeGreaterThan(-1);
    expect(iPush).toBeLessThan(iSplice);
  });
});
