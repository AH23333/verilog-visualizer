/**
 * 批次⑭／§6-B：「打开工程/文件要不要换新窗口」那颗决策的**唯一主人**
 * （VS Code `window.openFoldersInNewWindow` / `window.openFilesInNewWindow` 两键的本地化）。
 *
 * 为什么要有这颗档：最近项目、打开文件夹、打开文件三条入口从前各走各的（`vvh_open_project` 直开新窗、
 * 卡片直开本窗标签），"在哪一扇窗打开"这件事⛔ 有一处说了算。本文件＝那"一处"：
 * 档位名单/缺省住在 `shared/hostConfig.ts::VV_WINDOW_OPEN_MODE`（名册），取舍/决策/保形改写住这里，
 * ⛔ 在调用点各写一套（#138 那族"没主人"的设置版）。
 *
 * ⚠ 「本窗口打开」＝真换根（批次⑮：`swap_project_root` 已落地——原子切换、失败回滚保旧根，
 * 拒单码文案主人＝`src/app/rootSwap.ts`）。诚实回退只剩**旧壳/桥不在场**一条腿（openWindowDecision.ts），
 * 同窗换根机制本身⛔ 再挂"待落地"名分。
 */
import { findWindowOpenSpec } from './hostConfig';

export type OpenWindowMode = 'on' | 'off' | 'prompt';
export type OpenKind = 'folder' | 'file';
/** 决策结果：`ask`＝弹询问框（prompt 档）。 */
export type WindowDecision = 'newWindow' | 'currentWindow' | 'ask';

/** 原始值→档位。认不出（缺省／类型不合／名单外）一律 `prompt`——缺省即询问＝VS Code 口径，
 *  ⛔ 静默折成 on/off（把"没挑过"演成"挑过了"＝#116 那颗假权威的开法）。
 *  R666f（D-m）：VS Code 自家名单里"询问"那一档的字面是 `'default'`（它没有 'prompt' 这颗）——
 *  读侧认它＝与我们的 'prompt' 同档（用户在别的编辑器里写过的值不白吃）；写侧的 'prompt' 已不
 *  进 settings.json（档住用户层，见 openWindowDecision.writeWindowMode），⛔ 往 VS Code 值域里产字面。 */
export function parseOpenWindowMode(raw: unknown): OpenWindowMode {
  if (raw === 'default') return 'prompt';
  return raw === 'on' || raw === 'off' || raw === 'prompt' ? raw : 'prompt';
}

/** 用户层档位（localStorage）那颗键的名字——写家（openWindowDecision.writeWindowMode）与
 *  读家（windowOpenModeReader）共用这一颗拼法（⛔ 两处各写字符串＝迟早漂成两颗键，#138 那族）。 */
export function userWindowModeKey(kind: OpenKind): string {
  return `vvh.windowOpenMode.${kind}`;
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
 * - 不在＝插到第一个 `{` 之后（`{}`／空档＝插一颗⛔ 带尾逗号，合法 JSON 落地）；
 * - 档里没有 `{`（纯注释/非 JSON 的怪档）＝**原文之后**附一份完整 JSON 档（R666f D-e）——
 *   旧形直接重建整份＝把用户原文吞了；纯注释那形，「注释 + 档」恰好还是合法 JSONC，原样能读回。
 * ⚠ 只认顶层平名那一形（`"window.openFoldersInNewWindow": "…"`）：真嵌套写法（`{"window":{…}}`）
 * 本仓读写两头都不产（VS Code 自家写的是平名），命中不了＝插平名那颗，读侧按平名取。
 */
export function setTopLevelJsonString(text: string, key: string, value: string): string {
  const hit = new RegExp('("' + esc(key) + '"\\s*:\\s*)"[^"]*"').exec(text);
  if (hit) return text.slice(0, hit.index) + hit[1] + JSON.stringify(value) + text.slice(hit.index + hit[0].length);
  const open = text.indexOf('{');
  const json = JSON.stringify(key) + ': ' + JSON.stringify(value);
  if (open < 0) return (/\S/.test(text) ? text.replace(/\s+$/, '') + '\n' : '') + '{\n  ' + json + '\n}\n';
  const rest = text.slice(open + 1);
  if (/^\s*\}/.test(rest)) return text.slice(0, open + 1) + '\n  ' + json + '\n' + rest;   // 空档＝插一颗⛔ 带尾逗号
  return text.slice(0, open + 1) + '\n  ' + json + ',' + rest;
}
