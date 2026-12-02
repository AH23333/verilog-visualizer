// R665：扩展壳检查更新（宿主命令半颗）——对账 `ext-v*` 版本线，与桌面 v* 线分账。
// 形状：命令＝「Verilog Visualizer: 检查扩展更新」（命令面板）；新料给按钮直开该 release 页
//（vsx 侧载升级＝下载新包重装，诚实语义同桌面 R664）；离线/读不通⛔ 报成「已是最新」。
// 纯判据（线剥离/比版/挑档）吃 shared/updateLines.ts＝与桌面壳一颗主人（webview 的「帮助 ▸
// 检查更新」在扩展壳里已改口指本命令，见 IdeShell.checkUpdate）。
import * as vscode from 'vscode';
import { RELEASES_LIST_URL, compareSemver, pickLineRelease } from '../../shared/updateLines';
import { t } from './i18n';

/** 可注入的极简 fetch 面（宿主 Node≥18 有全局 fetch；测试腿注入假通道⛔ 真联网）。 */
export type HostFetch = (url: string) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

/** 对账纯臂：回包列表 → 人话结论（三态与桌面 updateCheck 同形，线＝extension）。 */
export async function checkExtensionUpdate(current: string, doFetch: HostFetch):
  Promise<{ state: 'newer'; version: string; url: string } | { state: 'latest'; version: string } | { state: 'error'; why: string }> {
  let items: unknown;
  try {
    const resp = await doFetch(RELEASES_LIST_URL);
    if (!resp.ok) return { state: 'error', why: `http ${resp.status}` };
    items = await resp.json();
  } catch {
    return { state: 'error', why: 'unreachable' };
  }
  const best = pickLineRelease(items, 'extension');
  if (!best) return { state: 'error', why: 'no stable release on line' };
  return compareSemver(best.version, current) > 0
    ? { state: 'newer', version: best.version, url: best.url }
    : { state: 'latest', version: best.version };
}

export function registerUpdateCheckCommand(context: vscode.ExtensionContext): void {
  context.subscriptions.push(vscode.commands.registerCommand('verilogViz.checkUpdateExtension', async () => {
    const current = String(context.extension?.packageJSON?.version ?? '0.0.0');
    // tsconfig lib⛔ 吃 DOM（宿主 Node≥18 必有全局 fetch）——globalThis 现取＋形状自定＝
    // 任何 @types 组合都编译，缺 fetch 的怪宿主走 error 臂说实话。
    const globalFetch = (globalThis as unknown as {
      fetch?: (url: string, init?: { headers?: Record<string, string> }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;
    }).fetch;
    const doFetch: HostFetch = async (url) => {
      if (typeof globalFetch !== 'function') throw new Error('no fetch');
      const r = await globalFetch(url, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'verilog-visualizer' } });
      return { ok: r.ok, status: r.status, json: () => r.json() };
    };
    const res = await checkExtensionUpdate(current, doFetch);
    if (res.state === 'newer') {
      const openBtn = t('打开发布页');
      const pick = await vscode.window.showInformationMessage(
        t('发现扩展新版本 {v}——下载新 .vsix 侧载升级（扩展与桌面发布线分开计）。', { v: res.version }),
        openBtn,
      );
      if (pick === openBtn) await vscode.env.openExternal(vscode.Uri.parse(res.url));
    } else if (res.state === 'latest') {
      void vscode.window.showInformationMessage(t('扩展已是最新版本（{v}）。', { v: current }));
    } else {
      void vscode.window.showWarningMessage(t('扩展更新通道没接通（{why}）——当前版本 {v}。', { why: res.why, v: current }));
    }
  }));
}
