/**
 * UI 拉齐批 B20：窗口缩放（VS Code workbench.action.zoomIn/Out/Reset 的 webview 面）——纯逻辑层。
 *
 * 口径（照 VS Code window.zoomLevel，⛔ 自发明）：
 *   · 档位＝0.1 步进，夹紧 [0.6, 1.8]（VS Code 的 zoomLevel 步 0.2 无硬帽——桌面 webview 里
 *     失控的放大把窗口内容推没边＝用户找不回缩小键，硬帽是诚实护栏）；
 *   · 记档 localStorage（全局视觉档——与字体缩放/缩略图同族；⛔ 进设置持久层）；
 *   · 应用面＝`document.documentElement.style.zoom`（Chromium zoom——Tauri webview 真身；
 *     Monaco automaticLayout 与 dockview 布局全跟随，⛔ 改 fontSize/ rem 体系＝全站字距重调的新病）；
 *   · 与 B7b 编辑器字体缩放是**两层**：那颗只动编辑器字号，这颗动整窗——VS Code 同形两层。
 */

export const ZOOM_MIN = 0.6;
export const ZOOM_MAX = 1.8;
export const ZOOM_STEP = 0.1;
const WINDOW_ZOOM_KEY = 'vvh.wb.windowZoom';

/** 档位夹紧＋步进格对齐（浮点毛边收一位小数——0.30000000000000004 上屏/写档都脏）。 */
export function clampZoom(z: number): number {
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(z * 10) / 10));
}

/** 读档（脏值/越界/读不出＝1——「没缩放」是唯一诚实的缺席档）。
 *  ⚠ 缺档判 null/空串在 Number 之前：Number(null)＝0（⛔ 直接 Number——缺档被读成夹下限的 0.6
 *    而不是「没缩放」，windowZoom.test ② 抓的真 bug）。 */
export function readWindowZoom(): number {
  try {
    const raw = localStorage.getItem(WINDOW_ZOOM_KEY);
    if (raw === null || raw.trim() === '') return 1;
    const n = Number(raw);
    return Number.isFinite(n) ? clampZoom(n) : 1;
  } catch { return 1; }
}

/** 写档（写不进＝本窗内仍生效）。 */
export function writeWindowZoom(z: number): void {
  try { localStorage.setItem(WINDOW_ZOOM_KEY, String(clampZoom(z))); } catch { /* 写不进＝内存里还留着 */ }
}

/** 下一档（dir +1 放大 / -1 缩小——夹紧后回读）。 */
export function stepZoom(cur: number, dir: 1 | -1): number {
  return clampZoom(cur + dir * ZOOM_STEP);
}

/** 应用后端（缺省 null＝CSS zoom 兜底）。桌面壳在 IdeShell boot 注册**真 webview zoom**
 *  （desktopSetZoom——Tauri setZoom：视口 CSS 尺寸随缩放变＋devicePixelRatio 变＝p89 T5/T6 两病
 *  〔状态栏被推出视口／minimap 位图放大模糊〕的根治）；注册件回 true＝真 zoom 接管（CSS 层清干净
 *  〔⛔ 双缩放〕），回 false（权限缺/桥不在）＝照旧 CSS 兜底。 */
let zoomBackend: ((z: number) => Promise<boolean>) | null = null;
export function registerZoomBackend(fn: ((z: number) => Promise<boolean>) | null): void { zoomBackend = fn; }

/** 应用（渲染层缩放——真 webview zoom 优先、CSS zoom 属性兜底；⛔ fontSize 全局改＝主题 token 体系被掀）。 */
export function applyWindowZoom(z: number): void {
  if (zoomBackend) {
    void zoomBackend(z).then((ok) => {
      if (typeof document === 'undefined') return;
      // 真 zoom 接管＝CSS 层清干净；权限缺/桥不在（ok=false）＝CSS 兜底照旧
      document.documentElement.style.zoom = ok || z === 1 ? '' : String(z);
    });
    return;
  }
  if (typeof document === 'undefined') return;   // node 单测直跑（⛔ 炸环境）
  document.documentElement.style.zoom = z === 1 ? '' : String(z);
}
