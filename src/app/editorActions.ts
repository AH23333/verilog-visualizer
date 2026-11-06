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
  currentFocusOptions, updateFocusOptions, updateAllEditorOptions,
} from './workbenchFocus';

/** 基准字号（SourcePanel 建格缺省——缩放的零点）。 */
export const BASE_FONT_SIZE = 14;
const ZOOM_MIN = -8;
const ZOOM_MAX = 12;
const MINIMAP_KEY = 'vvh.wb.minimap';
const FONT_ZOOM_KEY = 'vvh.wb.fontZoom';

/** 读全局缩略图档（'0'/'1'；缺档/坏档＝null——SourcePanel 建格 fallback true）。 */
export function readMinimapPref(): boolean | null {
  try {
    const v = localStorage.getItem(MINIMAP_KEY);
    if (v === '0') return false;
    if (v === '1') return true;
    return null;
  } catch { return null; }
}

/** 写全局缩略图档（写不进＝本窗内仍生效）。 */
export function writeMinimapPref(on: boolean): void {
  try { localStorage.setItem(MINIMAP_KEY, on ? '1' : '0'); } catch { /* 写不进＝内存里还留着 */ }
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

/** 自动换行开关（Alt+Z——按编辑器；没有活动源码格＝诚实拒⛔ 静默失败）。 */
export function toggleWordWrap(): void {
  const cur = currentFocusOptions();
  if (!cur || !updateFocusOptions({ wordWrap: cur.wordWrap === 'on' ? 'off' : 'on' })) {
    showNotice(t('没有可切换的活动源码格。'), { severity: 'warn' });
  }
}

/** 缩略图开关（全局视觉档——所有注册格同改＋记档给未来格；当前值现读活动格，缺席读档，再缺省 true）。 */
export function toggleMinimap(): void {
  const next = !(currentFocusOptions()?.minimap ?? readMinimapPref() ?? true);
  updateAllEditorOptions({ minimap: next });
  writeMinimapPref(next);
}

/** 字体缩放（delta＝±1——全局视觉档；0 颗在场也照记，新格建格铺这颗）。 */
export function fontZoom(delta: number): void {
  const next = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, readFontZoom() + delta));
  writeFontZoom(next);
  updateAllEditorOptions({ fontSize: BASE_FONT_SIZE + next });
}
