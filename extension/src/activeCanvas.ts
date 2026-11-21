// 画布 webview 的登记处：Panel（verilogVisualizer）与 custom editor（verilogViz.doc）两条装载线，
// 各自 dispose 时机不同——收成一个小登记处，装载线各自 setActive/Clear，命令侧只管 push。
// X24（20 号档·2026-11-21）：登记处从「单颗 current」升级为**注册表**（Map<webview, kind>）——
//   桌面侧 app.emit("vvh-message", …) 是**广播**（全部 webview 收，画布按 args.canvas 自滤），
//   扩展侧旧形只发「最近登记的那颗」＝双画布同开时另一颗永远收不到 sim 推送（R502 A1 的隐落差）。
//   pushToAllCanvases 兑现桌面同形：全部注册画布各投一份，Promise.all 聚合（任一成＝true）。
//   `current`（最近注册的那颗——无焦点跟踪）保留：标题栏命令（仿真控制/导出）单发照旧走它
//   ——那族语义是「正在看的那颗」，广播会把命令发给后台画布（⛔ 抢答/双跑）。
import * as vscode from 'vscode';

export type CanvasKind = 'panel' | 'doc';

const registry = new Map<vscode.Webview, CanvasKind>();
let current: { webview: vscode.Webview, kind: CanvasKind } | undefined;

export function setActiveCanvas(webview: vscode.Webview, kind: CanvasKind): void {
  registry.set(webview, kind);
  current = { webview, kind };
}

export function clearActiveCanvas(webview: vscode.Webview): void {
  registry.delete(webview);
  if (current?.webview === webview) current = undefined;
}

/** 标题栏按钮/快捷键 → 画布内部（sim/export 等单向推；没人听就静默落空）——单发，只打最近登记的那颗 */
export function pushToActiveCanvas(msg: unknown): Thenable<boolean> {
  return current ? current.webview.postMessage(msg) : Promise.resolve(false);
}

/** sim.* 工具族 → **全部**注册画布各投一份（桌面 app.emit 同形广播——宿主零过滤，画布按
 *  args.canvas 自滤：panel 侧 CanvasApp 只吃 'sandbox'，doc 侧 SandboxCanvas 只吃 'compile'）。
 *  任一投递成＝true（与桌面 emit 不回执同姿态：单颗投坏 ⛔ 拖累全家）。 */
export function pushToAllCanvases(msg: unknown): Promise<boolean> {
  if (registry.size === 0) return Promise.resolve(false);
  return Promise.all([...registry.keys()].map((w) => w.postMessage(msg).then(() => true, () => false)))
    .then((rs) => rs.some((ok) => ok));
}
