/**
 * UI 拉齐批 B82：工作台开合态记忆（侧栏开合／底面板开合／侧栏节开合——VS Code 的 workbench
 * 布局还原对照：用户收掉的，重开别又弹出来＝「每次重摆一遍」的最后一颗）。纯逻辑层
 * （档键/读写/整形——node 单测直跑；⛔ 壳里再写判据）。
 *
 * 形状：一颗档键三本小账（⛔ 三颗键——同拍写三次＝三趟同步 IPC，一本账一趟）；整形＝
 * 只认真布尔/真节键，坏档/缺键＝缺省（调用方 ?? 兜底）。⛔ per 工程根——布局是用户全局
 * 手感不是工程属性（VS Code 同：workbench 布局档全局）。
 */

/** 侧栏节开合账（u/src/doc/ol 四键——缺键＝调用方缺省真）。 */
export interface ChromeSecOpen { u?: boolean; src?: boolean; doc?: boolean; ol?: boolean }
/** 开合账一本（三族小账）。 */
export interface ChromeMemory { sideOpen?: boolean; panelOpen?: boolean; secOpen?: ChromeSecOpen }

export const CHROME_MEMORY_KEY = 'vvh.wb.chrome';

/** 读档（坏档/非对象＝空账——⛔ 拿异常炸 boot）。secOpen 只留真布尔键。 */
export function readChromeMemory(): ChromeMemory {
  try {
    const raw = localStorage.getItem(CHROME_MEMORY_KEY);
    if (!raw) return {};
    const v = JSON.parse(raw) as unknown;
    if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
    const o = v as Record<string, unknown>;
    const out: ChromeMemory = {};
    if (typeof o.sideOpen === 'boolean') out.sideOpen = o.sideOpen;
    if (typeof o.panelOpen === 'boolean') out.panelOpen = o.panelOpen;
    if (o.secOpen && typeof o.secOpen === 'object' && !Array.isArray(o.secOpen)) {
      const s = o.secOpen as Record<string, unknown>;
      const sec: ChromeSecOpen = {};
      for (const k of ['u', 'src', 'doc', 'ol'] as const) if (typeof s[k] === 'boolean') sec[k] = s[k] as boolean;
      out.secOpen = sec;
    }
    return out;
  } catch { return {}; }
}

/** 写档（整覆——一颗键一趟 IPC；写不进＝算了〔记忆档⛔ 报错脸〕）。 */
export function writeChromeMemory(m: ChromeMemory): void {
  try { localStorage.setItem(CHROME_MEMORY_KEY, JSON.stringify(m)); } catch { /* 算了 */ }
}
