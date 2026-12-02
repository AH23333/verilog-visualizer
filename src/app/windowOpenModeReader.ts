/**
 * 批次⑭／§6-B：桌面壳读 `window.openFoldersInNewWindow` / `window.openFilesInNewWindow` 的那半颗（
 * 扩展壳那颗走 `vscode.workspace.getConfiguration('window')`，同名异壳）。
 *
 * 为什么⛔ 走 `getConfig` RPC：那颗 RPC 只认 `verilogViz.*` 折叠表（Rust 镜像在途⛔ 同步），
 * 这两颗住 VS Code 自家 `window.` 命名空间（顶层平名）——桌面壳走 `readAnyText` 直读 `.vscode/settings.json`
 * 原文＋`parseJsonc` 折出 JSON 取顶层平名（与手编同一份店＝读侧兼容；写侧住用户层，见下方 R666f 注）。
 * 读不成（档不在／JSONC 坏／RPC 抛）不拦决策——落**用户层**（R666f D-g：`vvh.windowOpenMode.*` 那两颗
 * localStorage 档，「记住我的选择」与设置页写的是它，跨工程恒效），用户层也没有＝回落 `prompt`。
 * 优先级 工程 settings.json 显式值 > 用户层 > 缺省——与 VS Code 的 workspace > user 同构；
 * 工程档里那颗⛔ 由本壳自动写（写侧住用户层），只认用户/别的编辑器手写的。
 */
import { bridgeReadAnyText } from '../lib/host/desktop';
import { parseJsonc } from '../../shared/jsonc';
import { parseOpenWindowMode, userWindowModeKey, type OpenKind, type OpenWindowMode } from '../../shared/windowOpenMode';
import { findWindowOpenSpec } from '../../shared/hostConfig';

export interface WindowOpenModes { folder: OpenWindowMode; file: OpenWindowMode }

const KINDS: readonly OpenKind[] = ['folder', 'file'];

/** 用户层那颗（localStorage；node 测试台/隐私模式没这 API＝当没挑过，⛔ 拦决策）。 */
function userMode(kind: OpenKind): OpenWindowMode | undefined {
  try {
    const raw = localStorage.getItem(userWindowModeKey(kind));
    return raw === null ? undefined : parseOpenWindowMode(raw);
  } catch {
    return undefined;
  }
}

export async function loadWindowOpenModes(): Promise<WindowOpenModes> {
  const project: Partial<Record<OpenKind, OpenWindowMode>> = {};
  try {
    const body = await bridgeReadAnyText('.vscode/settings.json');
    const r = parseJsonc(body.content);
    if (r.ok && r.value !== null && typeof r.value === 'object' && !Array.isArray(r.value)) {
      const table = r.value as Record<string, unknown>;
      for (const kind of KINDS) {
        const raw = table[findWindowOpenSpec(kind).key];
        if (typeof raw === 'string') project[kind] = parseOpenWindowMode(raw);   // 显式值才算（缺失≠prompt）
      }
    }
  } catch {
    // 档不在／读不成＝全走用户层（旧纪律：读失败⛔ 拦下决策）。
  }
  return {
    folder: project.folder ?? userMode('folder') ?? 'prompt',
    file: project.file ?? userMode('file') ?? 'prompt',
  };
}
