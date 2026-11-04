/**
 * 批次⑭／§6-B：「打开工程/文件要不要换新窗口」那颗决策的**唯一主人**
 * （VS Code `window.openFoldersInNewWindow` / `window.openFilesInNewWindow` 两键的本地化）。
 *
 * 为什么要有这颗档：最近项目、打开文件夹、打开文件三条入口从前各走各的（`vvh_open_project` 直开新窗、
 * 卡片直开本窗标签），"在哪一扇窗打开"这件事⛔ 有一处说了算。本文件＝那"一处"：
 * 档位名单/缺省住在 `shared/hostConfig.ts::VV_WINDOW_OPEN_MODE`（名册），取舍/决策/保形改写住这里，
 * ⛔ 在调用点各写一套（#138 那族"没主人"的设置版）。
 *
 * ⚠ 「本窗口打开」在桌面壳是**诚实回退**：同窗换根需 Rust 侧根交换机制（`main.rs:466` 现注
 * project_dir 进程内不变），⛔ 静默退化成新开标签、也⛔ 假装"已在本窗口打开"——选中本窗口时
 * 调用方必须明示"暂未支持，已在新窗口打开"（backlog §6-B 挂账：待根交换落地后接真）。
 */
import { findWindowOpenSpec } from './hostConfig';

export type OpenWindowMode = 'on' | 'off' | 'prompt';
export type OpenKind = 'folder' | 'file';
/** 决策结果：`ask`＝弹询问框（prompt 档）。 */
export type WindowDecision = 'newWindow' | 'currentWindow' | 'ask';

/** 原始值→档位。认不出（缺省／类型不合／名单外）一律 `prompt`——缺省即询问＝VS Code 口径，
 *  ⛔ 静默折成 on/off（把"没挑过"演成"挑过了"＝#116 那颗假权威的开法）。 */
export function parseOpenWindowMode(raw: unknown): OpenWindowMode {
  return raw === 'on' || raw === 'off' || raw === 'prompt' ? raw : 'prompt';
}

/** 从一份 `.vscode/settings.json` 折出来的 JSON 里取那颗（顶层平名，VS Code 自家形状；⛔ 在 `verilogViz` 子对象里找）。 */
export function readWindowOpenMode(table: unknown, kind: OpenKind): OpenWindowMode {
  const spec = findWindowOpenSpec(kind);
  const t = table && typeof table === 'object' && !Array.isArray(table) ? table as Record<string, unknown> : {};
  return parseOpenWindowMode(t[spec.key]);
}

/** 决策：`on`→新窗、`off`→本窗、`prompt`→问。三入口共用这一颗，⛔ 各写一套。 */
export function decideOpenWindow(mode: OpenWindowMode): WindowDecision {
  return mode === 'on' ? 'newWindow' : mode === 'off' ? 'currentWindow' : 'ask';
}

/** 「记住我的选择，不再询问」勾上＝把档位写成这颗（新窗→`on`、本窗→`off`）。 */
export function modeForRememberedChoice(choice: 'newWindow' | 'currentWindow'): OpenWindowMode {
  return choice === 'newWindow' ? 'on' : 'off';
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * 保形文本编辑：把 `.vscode/settings.json` 原文里那颗**顶层字符串键**写成新值。
 * 规矩照 `protocol.rs` 的 settings 改写腿（R200／#147 那一族）：注释／尾逗号／BOM／换行风格⛔ 动——
 * 那颗档的格式主人是编辑器，拿 `JSON.parse` 整份重灌＝把用户的注释吃掉（#147 吃过的那次）。
 * - 已在（顶层平名 + 字符串值）＝只替换值那一颗；
 * - 不在＝插到第一个 `{` 之后（`{}`／空档／无 `{`＝插一颗⛔ 带尾逗号，合法 JSON 落地）。
 * ⚠ 只认顶层平名那一形（`"window.openFoldersInNewWindow": "…"`）：真嵌套写法（`{"window":{…}}`）
 * 本仓读写两头都不产（VS Code 自家写的是平名），命中不了＝插平名那颗，读侧按平名取。
 */
export function setTopLevelJsonString(text: string, key: string, value: string): string {
  const hit = new RegExp('("' + esc(key) + '"\\s*:\\s*)"[^"]*"').exec(text);
  if (hit) return text.slice(0, hit.index) + hit[1] + JSON.stringify(value) + text.slice(hit.index + hit[0].length);
  const open = text.indexOf('{');
  const json = JSON.stringify(key) + ': ' + JSON.stringify(value);
  if (open < 0) return '{\n  ' + json + '\n}\n';
  const rest = text.slice(open + 1);
  if (/^\s*\}/.test(rest)) return text.slice(0, open + 1) + '\n  ' + json + '\n' + rest;   // 空档＝插一颗⛔ 带尾逗号
  return text.slice(0, open + 1) + '\n  ' + json + ',' + rest;
}
