/**
 * UI 拉齐批 B7b：编辑器命令族——自动换行（Alt+Z）／缩略图开关／字体缩放。
 *
 * 为什么独立一颗：三颗都是「读当前→算下一档→写回→记档」的纯壳流程，命令与将来的
 * 菜单/状态栏入口共用这颗主人（gotoLine/editorPrefs 同款格局）；真源在 Monaco
 * resolved options（workbenchFocus 台账臂现读⛔ 快照）。
 * 口径（照 VS Code，⛔ 自发明）：
 *   · 自动换行＝**按编辑器**切（VS Code 的 per-editor 档）——没有活动源码格＝诚实拒；
 *   · 缩略图/字体缩放＝**全局视觉档**（所有注册源码格同改＋记 localStorage，新建格铺这颗；
 *     一颗不在场也照记——⛔ 拿「没有编辑器」当失败，那是未来格的事）；
 *   · 字体缩放记**相对基准 14 的差**（VS Code EditorFontZoom 语义的最小面），夹紧 [-8, +12]。
 */
import { t } from '../i18n';
import { showNotice } from './noticeService';
import {
  currentFocusOptions, updateFocusOptions, updateAllEditorOptions, notifyFocus,
} from './workbenchFocus';
import { editorSettingsCurrent } from './editorSettings';   // B77：editor.fontSize 设置＝缩放基准（⛔ 两颗基准真源）

/** 基准字号（SourcePanel 建格缺省——缩放的零点）。 */
export const BASE_FONT_SIZE = 14;
/** B77：缩放的有效基准（editor.fontSize 设置在场＝它〔设置是项目级显式〕，缺席＝壳基准 14）。 */
export function zoomBaseFontSize(): number {
  return editorSettingsCurrent().fontSize ?? BASE_FONT_SIZE;
}
const ZOOM_MIN = -8;
const ZOOM_MAX = 12;
const MINIMAP_KEY = 'vvh.wb.minimap';
const FONT_ZOOM_KEY = 'vvh.wb.fontZoom';
// B13：两颗新全局视觉档（缩进参考线／黏着滚动）——与缩略图同档（localStorage＋建格铺档＋全格广播）。
const INDENT_GUIDES_KEY = 'vvh.wb.indentGuides';
const STICKY_SCROLL_KEY = 'vvh.wb.stickyScroll';
// B28：面包屑显隐档（React 面视觉档——不走 Monaco 选项链，toggle 靠 notifyFocus 广播重渲染）。
const BREADCRUMBS_KEY = 'vvh.wb.breadcrumbs';
// B47：显示空白字符档（renderWhitespace——'selection' 是 VS Code/Monaco 缺省〔false〕，'all'＝开〔true〕）。
const WHITESPACE_KEY = 'vvh.wb.renderWhitespace';
// B71：列选择模式档（columnSelection——VS Code「Toggle Column Selection Mode」的持久形；缺省关〔VS Code 同缺省〕）。
const COLUMN_SELECTION_KEY = 'vvh.wb.columnSelection';

/** '0'/'1' 档的读写共用（缺档/坏档＝null——调用方给缺省）。 */
const readBoolPref = (key: string): boolean | null => {
  try {
    const v = localStorage.getItem(key);
    if (v === '0') return false;
    if (v === '1') return true;
    return null;
  } catch { return null; }
};
const writeBoolPref = (key: string, on: boolean): void => {
  try { localStorage.setItem(key, on ? '1' : '0'); } catch { /* 写不进＝内存里还留着 */ }
};

/** 读全局缩略图档（'0'/'1'；缺档/坏档＝null——SourcePanel 建格 fallback true）。 */
export function readMinimapPref(): boolean | null {
  return readBoolPref(MINIMAP_KEY);
}

/** 写全局缩略图档（写不进＝本窗内仍生效）。 */
export function writeMinimapPref(on: boolean): void {
  writeBoolPref(MINIMAP_KEY, on);
}

/** B13：读缩进参考线档（缺档＝null——建格 fallback true〔VS Code 缺省开〕）。 */
export function readIndentGuidesPref(): boolean | null {
  return readBoolPref(INDENT_GUIDES_KEY);
}

/** B13：写缩进参考线档。 */
export function writeIndentGuidesPref(on: boolean): void {
  writeBoolPref(INDENT_GUIDES_KEY, on);
}

/** B13：读黏着滚动档（缺档＝null——建格 fallback true〔VS Code 1.70+ 缺省开〕）。 */
export function readStickyScrollPref(): boolean | null {
  return readBoolPref(STICKY_SCROLL_KEY);
}

/** B13：写黏着滚动档。 */
export function writeStickyScrollPref(on: boolean): void {
  writeBoolPref(STICKY_SCROLL_KEY, on);
}

/** B28：读面包屑显隐档（缺档＝null——SourcePanel 渲染 fallback true〔VS Code 缺省开〕）。 */
export function readBreadcrumbsPref(): boolean | null {
  return readBoolPref(BREADCRUMBS_KEY);
}

/** B28：写面包屑显隐档。 */
export function writeBreadcrumbsPref(on: boolean): void {
  writeBoolPref(BREADCRUMBS_KEY, on);
}

/** 读字体缩放（差值；坏档/越界夹回 0——⛔ 编一档）。 */
export function readFontZoom(): number {
  try {
    const n = Number(localStorage.getItem(FONT_ZOOM_KEY));
    if (!Number.isSafeInteger(n)) return 0;
    return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, n));
  } catch { return 0; }
}

/** 写字体缩放（差值；写不进＝本窗内仍生效）。 */
export function writeFontZoom(z: number): void {
  try { localStorage.setItem(FONT_ZOOM_KEY, String(z)); } catch { /* 写不进＝内存里还留着 */ }
}

/** R666y（c22）：五颗态读数＝菜单 checked 勾态与 toggle 的**同一颗主人**（⛔ 两条判据线——
 *  toggle 算下一档吃的就是这颗现读；真源序＝活动格 resolved options → localStorage 档 → 缺省档）。
 *  缺省口径照 VS Code：minimap/缩进线/黏着滚动缺省开、空白字符缺省关（'selection'）、
 *  自动换行按编辑器（没有活动源码格＝false 如实——那颗 toggle 本来也拒）。 */
export function wordWrapState(): boolean {
  return currentFocusOptions()?.wordWrap === 'on';
}
export function minimapState(): boolean {
  return currentFocusOptions()?.minimap ?? readMinimapPref() ?? true;
}
export function indentGuidesState(): boolean {
  return currentFocusOptions()?.indentGuides ?? readIndentGuidesPref() ?? true;
}
export function stickyScrollState(): boolean {
  return currentFocusOptions()?.stickyScroll ?? readStickyScrollPref() ?? true;
}
export function renderWhitespaceState(): boolean {
  return currentFocusOptions()?.renderWhitespace ?? readRenderWhitespacePref() ?? false;
}
/** 88-1：列选择模式读数（同 R666y 五颗形——活动格 resolved options → 档 → false）。 */
export function columnSelectionState(): boolean {
  return currentFocusOptions()?.columnSelection ?? readColumnSelectionPref() ?? false;
}

/** 自动换行开关（Alt+Z——按编辑器；没有活动源码格＝诚实拒⛔ 静默失败）。 */
export function toggleWordWrap(): void {
  const cur = currentFocusOptions();
  if (!cur || !updateFocusOptions({ wordWrap: cur.wordWrap === 'on' ? 'off' : 'on' })) {
    showNotice(t('没有可切换的活动源码格。'), { severity: 'warn' });
  }
}

/** 缩略图开关（全局视觉档——所有注册格同改＋记档给未来格；当前值走 minimapState 单主人）。
 *  R666y（c22）：写档后 notifyFocus 广播——菜单 checked 勾态跟拍（B28 toggleBreadcrumbs 同形，
 *  无此拍＝壳 ctx 读旧档＝「点了不更新」二真源形）。 */
export function toggleMinimap(): void {
  const next = !minimapState();
  updateAllEditorOptions({ minimap: next });
  writeMinimapPref(next);
  notifyFocus();
}

/** B13：缩进参考线开关（全局视觉档——toggleMinimap 同形）。 */
export function toggleIndentGuides(): void {
  const next = !indentGuidesState();
  updateAllEditorOptions({ indentGuides: next });
  writeIndentGuidesPref(next);
  notifyFocus();
}

/** B13：黏着滚动开关（全局视觉档——toggleMinimap 同形）。 */
export function toggleStickyScroll(): void {
  const next = !stickyScrollState();
  updateAllEditorOptions({ stickyScroll: next });
  writeStickyScrollPref(next);
  notifyFocus();
}

/** B47：显示空白字符档读（缺档＝null——建格 fallback false〔'selection'＝VS Code/Monaco 缺省〕）。 */
export function readRenderWhitespacePref(): boolean | null {
  return readBoolPref(WHITESPACE_KEY);
}

/** B47：写显示空白字符档。 */
export function writeRenderWhitespacePref(on: boolean): void {
  writeBoolPref(WHITESPACE_KEY, on);
}

/** B47：显示空白字符开关（全局视觉档——toggleMinimap 同形；缺省 false＝'selection'）。 */
export function toggleRenderWhitespace(): void {
  const next = !renderWhitespaceState();
  updateAllEditorOptions({ renderWhitespace: next });
  writeRenderWhitespacePref(next);
  notifyFocus();   // R666y（c22）：同形补拍
}

/** B71：列选择模式档读（缺档＝null——建格 fallback false〔VS Code 缺省关〕）。 */
export function readColumnSelectionPref(): boolean | null {
  return readBoolPref(COLUMN_SELECTION_KEY);
}

/** B71：写列选择模式档。 */
export function writeColumnSelectionPref(on: boolean): void {
  writeBoolPref(COLUMN_SELECTION_KEY, on);
}

/** B71：列选择模式开关（全局视觉档——toggleMinimap 同形；缺省 false＝VS Code 同缺省）。
 *  88-1：读数与勾态同一颗主人＋写档后 notifyFocus（R666y 同族广播拍，⛔ 菜单停旧账）。 */
export function toggleColumnSelection(): void {
  const next = !columnSelectionState();
  updateAllEditorOptions({ columnSelection: next });
  writeColumnSelectionPref(next);
  notifyFocus();
}

/** B28：面包屑显隐开关（React 面视觉档——⛔ updateAllEditorOptions〔那不是 Monaco 选项〕；
 *  广播走 notifyFocus：订阅者（SourcePanel 的符号段 tick/状态栏）同拍重渲染读新档）。 */
export function toggleBreadcrumbs(): void {
  writeBreadcrumbsPref(!(readBreadcrumbsPref() ?? true));
  notifyFocus();
}

/** 字体缩放（delta＝±1——全局视觉档；0 颗在场也照记，新格建格铺这颗）。
 *  B77：差值落在**有效基准**上（zoomBaseFontSize——设置在场时 ⛔ 用 14 硬基＝缩放把设置打飞）。 */
export function fontZoom(delta: number): void {
  const next = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, readFontZoom() + delta));
  writeFontZoom(next);
  updateAllEditorOptions({ fontSize: zoomBaseFontSize() + next });
}
