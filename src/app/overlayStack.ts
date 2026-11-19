/**
 * R497 P0-2/P1-4/P1-9（wb34/wb35）：浮层栈单账——z 层次表与 Esc 路由的唯一真源（注册制）。
 *
 * 为什么有这颗：全窗浮层各写 z-index（wb35 实况表：20-30 画布族／40-51 面板族／60 RenameReview／
 * 90-93 toast／300-1000 ide.css／2300 审批卡／3000 PartSearchDialog／4000 HomeLink／10000 dialogs），
 * 后来者只能加码——审批卡 2300+stack 被 3000/4000/10000 三层压住＝agent 请求在屏幕上被盖
 * （wb34 P0-2）。本颗先落基础设施：层次表＋唯一 Esc capture 路由器；审批卡第一个接入
 * （wb34 P1#2 键盘路径）；其余各 modal **注册制**接入（后续轮迁移——⛔ 本轮全量重排 z，wb35 §1 已裁）。
 *
 * Esc 语义（P1#9 的收口方向；F19〔15 号档甲·Esc 误路由〕修订）：capture 段拦截，焦点落在
 * **任一**在册浮层里才出手，出手即归**栈顶**那颗（最新一层）——⛔ 归焦点所在那颗：旧形
 * 「从顶往下找含焦点者」在「审批卡挂卡即 focus 主钮＋更上层对话框后开」时＝Esc 把卡 deny
 * 掉＋stopPropagation 拦死对话框自己的监听（「deny 被点＋对话框关不上」，回滚枪无声被拒）。
 * 焦点不在任何在册浮层（palette/quickInput/编辑器——未在册层）＝不抢（审批卡是非模态：
 * 人可以一边看卡一边干活，原语义保留）。stopPropagation＝底层未迁移的 Esc 监听不再跟着关
 * （一层 Esc 只关一层）。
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

/** F19（15 号档甲·Esc 误路由）：Esc 归谁——纯函数（node 环境行为级尺直跑）。
 * 焦点落在**任一**在册浮层里＝归**栈顶**那颗（最新一层）——⛔ 焦点所在那颗（旧形：
 * 审批卡挂卡即抢焦点，栈顶对话框的 Esc 被卡吃掉＝deny 被点＋对话框关不上）。
 * 焦点不在任何在册浮层（palette/quickInput/编辑器）＝null＝不抢（审批卡非模态——原语义保留）。 */
export function escRouteFor(entries: OverlayEntry[], target: Node | null): OverlayEntry | null {
  if (!target) return null;
  if (!entries.some((e) => e.element.contains(target))) return null;
  return entries[entries.length - 1] ?? null;
}

/** 唯一 Esc capture 路由器：焦点在册即归栈顶（F19——路由判据见 escRouteFor；capture＝先于各层自己的监听）。 */
function installEscRouter(): void {
  if (escRouterInstalled || typeof document === 'undefined') return;
  escRouterInstalled = true;
  document.addEventListener('keydown', (ev: KeyboardEvent) => {
    if (ev.key !== 'Escape') return;
    const hit = escRouteFor(entries, ev.target as Node | null);
    if (!hit) return;
    ev.preventDefault();
    ev.stopPropagation();
    hit.close();
  }, true);
}
