// webview 资产装载：Panel 与 custom editor 两条线共用的"找到入口 HTML → 改写成壳能吃的"。
// 打包态在 `extension/webview/`，仓库内开发态直接用 Vite 的 `../dist/`（两处都认，⛔ 让 dev 必须打包才能跑）。
import * as vscode from 'vscode';
import { rewriteWebviewHtml } from './html';
import { resolveLanguage } from '../../shared/languageOwner';

/** webview 能读到的最大范围：只给 webview 产物与 dist 两处（⛔ 把整个 appRoot 交出去） */
export function webviewRoots(context: vscode.ExtensionContext): vscode.Uri[] {
  return [vscode.Uri.joinPath(context.extensionUri, 'webview'), vscode.Uri.joinPath(context.extensionUri, '..', 'dist')];
}

/** 在两处候选根里找指定入口（`index.html`＝编译画布，`doc.html`＝.djs custom editor） */
export async function findEntryHtml(context: vscode.ExtensionContext, entry: string): Promise<{ uri: vscode.Uri, root: vscode.Uri } | null> {
  for (const root of webviewRoots(context)) {
    const uri = vscode.Uri.joinPath(root, entry);
    try {
      await vscode.workspace.fs.stat(uri);
      return { uri, root };
    } catch { /* 换下一处候选 */ }
  }
  return null;
}

/** 读入口 HTML → CSP/nonce/资产改写（两颗宿主线共用；读不到回 null，调用方给补救话） */
export async function loadWebviewHtml(context: vscode.ExtensionContext, webview: vscode.Webview, entry: string): Promise<string | null> {
  const found = await findEntryHtml(context, entry);
  if (!found) return null;
  const raw = new TextDecoder().decode(await vscode.workspace.fs.readFile(found.uri));
  const nonce = Array.from({ length: 32 }, () =>
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(Math.random() * 62)]).join('');
  return rewriteWebviewHtml({
    rawHtml: raw,
    assetUri: (rel) => webview.asWebviewUri(rel ? vscode.Uri.joinPath(found.root, ...rel.split('/')) : found.root).toString(),
    cspSource: webview.cspSource,
    nonce,
    // i18n R200／#158：`verilogViz.language`（contributes 里 enum 是 auto／zh-CN／en）从此**有人读**——
    // 用户显式挑的那一档盖过 IDE 显示语言；`auto`／没写＝照旧用 `vscode.env.language`（I18N_DESIGN §一语义⛔ 动）。
    // R261 现读改口（原句写"那颗『点名上屏』仍欠"＝一句随实现过期的欠账陈述）：认不得的值现在**已经上屏**——
    // `getConfig` 交 `languageRaw`，面板那一行念「写了「fr」而⛔ 认这一档」（`data-testid="set-lang-ignored"`，
    // 由 `writeRoster.test.ts` 钉着），两壳共用同一颗组件。#158 仍开的那半＝另一维：拼错／名单外的键
    // 在扩展壳进不了 `foldVVSettings`（本文件那条线⛔ 读整份 `settings.json`，`dispatch.getConfig` 只遍历 VV_SPECS），
    // 所以 `why:'unknown'` 那一档两壳两张脸——桌面读整份档答得出，扩展壳静默。
    locale: resolveLanguage(vscode.workspace.getConfiguration('verilogViz').get('language'),
      (vscode as { env?: { language?: string } }).env?.language).value ?? undefined,
    // R245／#172：宿主显示语言另注一颗 meta（html.ts 的 `vv-host-locale`）——面板把 language 改回
    // auto 时**当屏**回落要读它；装载期那颗 vv-locale 已折过工程设置，问不出"纯 IDE 语言"是什么。
    hostLocale: (vscode as { env?: { language?: string } }).env?.language,
  });
}
