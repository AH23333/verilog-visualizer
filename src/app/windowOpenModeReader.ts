/**
 * 批次⑭／§6-B：桌面壳读 `window.openFoldersInNewWindow` / `window.openFilesInNewWindow` 的那半颗（
 * 扩展壳那颗走 `vscode.workspace.getConfiguration('window')`，同名异壳）。
 *
 * 为什么⛔ 走 `getConfig` RPC：那颗 RPC 只认 `verilogViz.*` 折叠表（Rust 镜像在途⛔ 同步），
 * 这两颗住 VS Code 自家 `window.` 命名空间（顶层平名）——桌面壳走 `readAnyText` 直读 `.vscode/settings.json`
 * 原文＋`parseJsonc` 折出 JSON＋`readWindowOpenMode` 取顶层平名，读写走同一颗档（与手编同一份店）。
 * 读不成（档不在／JSONC 坏／RPC 抛）一律回落 `prompt`——缺省即询问，⛔ 静默折成 on/off。
 */
import { bridgeReadAnyText } from '../lib/host/desktop';
import { parseJsonc } from '../../shared/jsonc';
import { readWindowOpenMode, type OpenWindowMode } from '../../shared/windowOpenMode';

export interface WindowOpenModes { folder: OpenWindowMode; file: OpenWindowMode }

const DEFAULT: WindowOpenModes = { folder: 'prompt', file: 'prompt' };

export async function loadWindowOpenModes(): Promise<WindowOpenModes> {
  try {
    const body = await bridgeReadAnyText('.vscode/settings.json');
    const r = parseJsonc(body.content);
    if (!r.ok) return DEFAULT;
    return { folder: readWindowOpenMode(r.value, 'folder'), file: readWindowOpenMode(r.value, 'file') };
  } catch {
    return DEFAULT;
  }
}
