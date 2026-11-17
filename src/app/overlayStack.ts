/**
 * R497 P0-2/P1-4/P1-9（wb34/wb35）：浮层栈单账——z 层次表与 Esc 路由的唯一真源（注册制）。
 *
 * 为什么有这颗：全窗浮层各写 z-index（wb35 实况表：20-30 画布族／40-51 面板族／60 RenameReview／
 * 90-93 toast／300-1000 ide.css／2300 审批卡／3000 PartSearchDialog／4000 HomeLink／10000 dialogs），
 * 后来者只能加码——审批卡 2300+stack 被 3000/4000/10000 三层压住＝agent 请求在屏幕上被盖
 * （wb34 P0-2）。本颗先落基础设施：层次表＋唯一 Esc capture 路由器；审批卡第一个接入
 * （wb34 P1#2 键盘路径）；其余各 modal **注册制**接入（后续轮迁移——⛔ 本轮全量重排 z，wb35 §1 已裁）。
 *
 * Esc 语义（P1#9 的收口方向）：capture 段拦截，且只归**含焦点**的在册浮层——审批卡是非模态
 * （人可以一边看卡一边干活），⛔ 在册即抢全局 Esc：焦点在 quickInput/palette 时 Esc 还是归它们。
 * stopPropagation＝底层未迁移的 Esc 监听不再跟着关（一层 Esc 只关一层）。
 */

/** 层次表：z 的名册（消费方按层取名——⛔ 手写数字加码）。已迁移的在册浮层从这取 z。 */
export const OVERLAY_LAYERS = {
  /** 既有最高档：dialogs 10000（wb35 实况表——未迁移，只列账占位）。 */
  dialog: 10000,
  /** 审批卡：必须压过全部既有档（wb34 P0-2：人必须看得见 agent 的请求）。 */
  approval: 11000,
} as const;

/** 一颗在册浮层：element＝键盘路径锚（Esc 归含焦点者）；close＝路由到它那拍要干的事。 */
export interface OverlayEntry {
  id: string;
  element: HTMLElement;
  close: () => void;
}

const entries: OverlayEntry[] = [];
let escRouterInstalled = false;

/** 栈顶（最后入栈者）。空栈＝null。 */
export function topOverlay(): OverlayEntry | null {
  return entries[entries.length - 1] ?? null;
}

/** 入栈（按 id 幂等——重复入栈＝no-op）；首次入栈即装 Esc 路由器（幂等）。 */
export function pushOverlay(entry: OverlayEntry): void {
  if (entries.some((x) => x.id === entry.id)) return;
  entries.push(entry);
  installEscRouter();
}

/** 出栈（按 id；不在册＝no-op）。 */
export function popOverlay(id: string): void {
  const i = entries.findIndex((x) => x.id === id);
  if (i >= 0) entries.splice(i, 1);
}

/** 唯一 Esc capture 路由器：从顶往下找第一颗**含焦点**的在册浮层（capture＝先于各层自己的监听）。 */
function installEscRouter(): void {
  if (escRouterInstalled || typeof document === 'undefined') return;
  escRouterInstalled = true;
  document.addEventListener('keydown', (ev: KeyboardEvent) => {
    if (ev.key !== 'Escape') return;
    for (let i = entries.length - 1; i >= 0; i--) {
      const e = entries[i];
      if (e.element.contains(ev.target as Node)) {
        ev.preventDefault();
        ev.stopPropagation();
        e.close();
        return;
      }
    }
  }, true);
}
