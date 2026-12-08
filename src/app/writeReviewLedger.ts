/**
 * R585（A 方案·用户拍板）：门面写（MCP 那三颗 fs.writeTextFile／fs.appendTextFile／
 * host.restoreSnapshot）的**逐块审阅面**认领账。
 *
 * 为什么要有这颗账（R581 量到的那颗 P1 的正身）：模型走门面写时，sidecar 把它翻成一颗
 * `shell` 事件（stdout＝回包那颗裸 result），于是 AIPanel 的 `hasDiff`（只认 `file_edit`
 * 的 old/content）永假 ⇒ 面板里只剩一张「已完成」，用户看不见被盖掉的是什么、也没有
 * 「丢弃这块」的手。旧面只有写前**审批卡**带 diff，而完全访问／自动放行那一路根本不弹卡
 * ⇒ 根本没算过 diff。修在主人那一侧：宿主落笔**之前**算一次（写后盘上已是新文，旧文就此消失），
 * 成功后经 `vvh-message` 的 `op:'writeReview'` 递一份给窗口（HITL 与自动放行两路共用同一份）。
 *
 * 为什么是「认领」而不是「另起一张卡」：`file_edit` 那条纪律已在册（AIPanel 的 file_edit 臂
 * 带 toolCallId 时**回填在途卡**——两张卡收一张）。门面写同理：审阅面长在**那张已存在的
 * 工具卡**的 `diffReview` 槽里（DiffReviewCard 一颗本体，⛔ 第二份呈现件）。
 *
 * 配对真源＝**宿主回包与推送事件同形的那两颗字符串**（`uri` 绝对正斜杠 ⇄ 卡面 stdout 里的
 * `uri`；`rel` 根相对 ⇄ restoreSnapshot 回包的 `path`）。⛔ 拿模型实参原形当键（那是第三份形），
 * 也⛔ 靠 `traceId` 独配——成功回包里今天没有那颗键，为它改回包形状＝给模型看的上下文里塞
 * 无关字符，且要动两壳契约。traceId 照送（与审计行同枪号，报错时可对账）。
 *
 * 认领口径＝**到档先后排队**（FIFO， oldest-first）＋幂等（同一颗 toolCallId 反复渲染只认领
 * 同一份，StrictMode 双渲染/重渲染都稳）。同一颗档连写两次＝两张卡按序各拿一份，⛔ 串台。
 * 漏网（外部 MCP 客户端写的、面板里根本没有卡的那些）＝账上滞留 ≤TTL；真串到别的卡，
 * DiffReviewCard 动手前还要拿盘上现文与基准对质（`assertLiveMatches`），对不上就整组停用并说清
 * ⇒ 最坏是「这张审阅面不动手」，⛔ 拿旧内容盖掉更新的改动。
 *
 * 诚实边界（⛔ 假装看得完）：只收「确实带旧文、且旧≠新」那一态——新建档（old 空）在面板里
 * 与 file_edit 同口径不出卡；超帽/非 UTF-8/路径解析失败三态宿主本就不交（见 write_review_event）。
 */
import { useSyncExternalStore } from 'react';
import { writeReviewOf, type WriteReview } from '../../shared/writeReview';

export { WRITE_REVIEW_SIZE_CAP, type WriteReview } from '../../shared/writeReview';

interface ReviewSlot {
  review: WriteReview;
  /** 入账时刻（Date.now()）——TTL 逐出用。 */
  at: number;
  /** 认领者＝那张工具卡的 toolCallId；空串＝还没卡认领。 */
  claimedBy: string;
}

/** 账帽：滞留太多＝内存与「串到旧卡」两面都涨（一轮写几十档已是极端，64 足够）。 */
export const WRITE_REVIEW_CAP = 64;
/** 认领时限（毫秒）：过点＝这份审阅面已经不属于"刚看见的那一枪"，逐出。 */
export const WRITE_REVIEW_TTL_MS = 5 * 60 * 1000;
let slots: ReviewSlot[] = [];
let version = 0;
const subs = new Set<() => void>();

function bump(): void {
  version += 1;
  for (const cb of subs) cb();
}

/** 订阅账的变化（推送入账那一刻要让已渲染的卡重问一次）。返回退订函数。 */
export function subscribeWriteReview(cb: () => void): () => void {
  subs.add(cb);
  return () => { subs.delete(cb); };
}

/** useSyncExternalStore 的快照（数字＝版本号，⛔ 每拍新数组＝浅比永远不等）。 */
export function writeReviewVersion(): number { return version; }

/** 推送事件的形状守卫（`diffOf` 同款纪律：认形状，认不出＝ null，⛔ 假预览）。 */
export function reviewOfEvent(raw: unknown): WriteReview | null {
  return writeReviewOf(raw);
}

/** 帽裁剪：**已认领槽优先保**——超帽时先逐最老的未认领槽，未认领全清完还超才挤最老的
 *  已认领槽（89-1：旧形 slice(-64) 按入账序无差别裁头，把先出卡的审阅面连手动腿一起丢掉）。
 *  保持原数组顺序（FIFO 认领语义不随裁剪重排）。 */
function trimSlots(): void {
  if (slots.length <= WRITE_REVIEW_CAP) return;
  let overflow = slots.length - WRITE_REVIEW_CAP;
  const drop = new Set<number>();
  for (let i = 0; i < slots.length && overflow > 0; i++) {
    if (!slots[i].claimedBy) { drop.add(i); overflow -= 1; }
  }
  for (let i = 0; i < slots.length && overflow > 0; i++) {
    if (!drop.has(i)) { drop.add(i); overflow -= 1; }
  }
  slots = slots.filter((_, i) => !drop.has(i));
}

/** 入账（幂等：同一 traceId 重投⛔ 叠两份——桥侧偶发重连/双窗都会重发同一颗事件）。 */
export function pushWriteReview(raw: unknown, now: number = Date.now()): boolean {
  const review = reviewOfEvent(raw);
  if (!review) return false;
  if (slots.some((s) => s.review.traceId === review.traceId)) return false;
  slots = slots.filter((s) => now - s.at <= WRITE_REVIEW_TTL_MS);
  slots.push({ review, at: now, claimedBy: '' });
  trimSlots();
  bump();
  return true;
}

/** 卡面 stdout（那颗裸 result 的 JSON 串）→ 候选配对键。认不出 JSON＝空数组（⛔ 猜一颗）。 */
export function reviewKeysOfStdout(stdout: unknown): string[] {
  if (typeof stdout !== 'string' || !stdout.trim()) return [];
  const text = stdout.trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    const a = text.indexOf('{');
    const b = text.lastIndexOf('}');
    if (a < 0 || b <= a) return [];
    try { parsed = JSON.parse(text.slice(a, b + 1)); } catch { return []; }
  }
  if (!parsed || typeof parsed !== 'object') return [];
  const o = parsed as Record<string, unknown>;
  return [o.uri, o.path, o.rel].filter((v): v is string => typeof v === 'string' && v !== '');
}

/** 匿名认领记名（R615／#28）：`claimId` 空串时账上以此名落记。⚠ 两臂必须**同名**——老形「已是我的」
 *  那臂写的是 `claimId && …`，空串被短路成「永不是我的」，而登记臂照旧写 `'anonymous'` ⇒ 同一张空
 *  claimId 的卡重渲染时先找回失败、再找 open 失败（槽已被自己认领）＝**第二次就领不到＝审阅面丢**。
 *  已知取舍：两张都空 claimId 且同档同键 ⇒ 同拿一份（账上无名分可分家＝⛔ 猜身份；桌面真形里
 *  toolCallId 常态在册，缺它的是异常侧，行键退化的正本形见 chatReviewFace 头注）。 */
const ANON_CLAIM = 'anonymous';

/**
 * 认领一份审阅面（幂等＋FIFO）。`keys`＝那张卡自己 stdout 里的落点串；`claimId`＝那颗卡的
 * toolCallId（同一张卡反复渲染＝同一份，⛔ 二次认领抢走别人那一份；空串＝匿名，同样幂等——R615）。
 */
export function claimWriteReview(keys: readonly string[], claimId: string, now: number = Date.now()): WriteReview | null {
  if (!keys.length) return null;
  const mine = slots.find((s) => s.claimedBy === (claimId || ANON_CLAIM) && hits(s, keys));
  if (mine) return mine.review;
  const open = slots.find((s) => !s.claimedBy && now - s.at <= WRITE_REVIEW_TTL_MS && hits(s, keys));
  if (!open) return null;
  open.claimedBy = claimId || ANON_CLAIM;
  return open.review;
}

function hits(slot: ReviewSlot, keys: readonly string[]): boolean {
  return keys.includes(slot.review.uri) || keys.includes(slot.review.rel);
}

/**
 * 工具卡侧的那一口：从 `AgentToolResult`（门面写＝`shell` 臂的 stdout）认领导审阅面。
 * 不匹配／没推送／超帽 ⇒ null（那张卡照旧只有回执，⛔ 造一份假 diff）。
 */
export function facadeReview(result: unknown, claimId: string): WriteReview | null {
  const stdout = (result as { stdout?: unknown } | null | undefined)?.stdout;
  return claimWriteReview(reviewKeysOfStdout(stdout), claimId);
}

/** 卡片渲染臂：账一变（推送晚于卡到位那一族）就让这张卡重问一次。 */
export function useFacadeReview(result: unknown, claimId: string): WriteReview | null {
  useSyncExternalStore(subscribeWriteReview, writeReviewVersion, writeReviewVersion);
  return facadeReview(result, claimId);
}

let installed = false;
let inbound: ((ev: MessageEvent) => void) | null = null;
/** 装载：收 `vvh-message` 垫片转来的 `op:'writeReview'` 推送（与审批收件箱同一条装载纪律）。 */
export function installWriteReviewLedger(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  inbound = (ev: MessageEvent): void => {
    const d = ev.data as { vvh?: string, op?: string, event?: unknown } | undefined;
    if (!d || d.vvh !== 'push' || d.op !== 'writeReview') return;
    pushWriteReview(d.event);
  };
  window.addEventListener('message', inbound);
}

/** 测试口（清账＋摘监听＋复位版本号；生产⛔ 调）。 */
export function resetWriteReviewLedger(): void {
  slots = [];
  if (inbound && typeof window !== 'undefined') window.removeEventListener('message', inbound);
  inbound = null;
  installed = false;
  bump();
}
