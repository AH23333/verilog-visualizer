/**
 * R424／批次①：壳级瞬时提示（toast）服务层——VS Code `notificationService` 的本地化最小面。
 *
 * 为什么有这颗文件：R422 的 notice.ts 是**单槽**（新提示顶掉旧提示）——watch 连拍、批量操作
 * 逐颗失败这类"多句都要说"的下落里，后一句会把前一句吞掉＝丢声。这里把状态机从渲染里拆出来
 * （与 quickInputService 同调用范式：模块级单例 + subscribe + Promise 化 + 可撤销），
 * 渲染面归 notice.ts（纯 DOM 订阅快照，⛔ React state 往返）。
 *
 * 语义（对照真 VS Code，⛔ 自发明）：
 *   · 队列堆叠：不同文案互不吞（各带各的自动退计时）。
 *   · 同文案重入＝重计时（watch 抖动／连发的去重纪律——⛔ 同一句话堆三颗刷屏）。
 *   · 帽 MAX_VISIBLE＝5：超了挤最旧（VS Code 通知堆同样有界——⛔ 无界堆叠）。
 *   · 自动退缺省 6000ms（R422 行为原样）；点击关＝dismiss；句柄 closed 在退场时 resolve。
 * 纯逻辑无 DOM（node 里可跑真单测）；颜色语义归渲染层（severity 只是数据）。
 *
 * 批次⑤（用户裁决：收编——一致性 > API 最小）：加 action（按钮文案+回调）与 sticky（不自退）
 *   两颗可选项，SandboxCanvas 的第二套浮动提示（data-sandbox-toast）迁入本服务。
 *   向后兼容＝现有调用点零改动照常工作（新字段全可选、缺省行为逐字不变）；
 *   ⛔ 悬挂回调：快照里的 run 带守卫——提示被挤掉/关闭/自退后调 run＝no-op，
 *   dismiss 时同时摘掉 Entry 上的回调引用（捕获的上下文早释放）。
 */

import { userErrorInline } from './userError';

export type NoticeSeverity = 'info' | 'warn' | 'error';

/** 提示上的一颗按钮（R213 沙盒 toast 同款形）：渲染层点击＝run 后 dismiss。 */
export interface NoticeAction { label: string; run: () => void }

export interface NoticeOptions {
  /** 缺省 info；error/warn 由渲染层换边框警示色（走 --ide-* 令牌带回落）。 */
  severity?: NoticeSeverity;
  /** 自动退时长（ms），缺省 6000；sticky＝true 时不生效（⛔ 计时）。 */
  timeoutMs?: number;
  /** 批次⑤：带一颗动作钮（只有导出成功这类「来得及点」的场合用）。 */
  action?: NoticeAction;
  /** 批次⑤：不自退——挂在栈上直到用户点击关/句柄 dismiss/被帽挤。 */
  sticky?: boolean;
}

/** showNotice 的句柄：dismiss 即撤（closed 随之 resolve）；重复 dismiss＝no-op。 */
export interface NoticeHandle {
  id: number;
  dismiss(): void;
  closed: Promise<void>;
}

/** 渲染层读的快照（不可变数据，⛔ 把内部 Entry 计时器漏出去）。 */
export interface NoticeSnapshot {
  id: number;
  text: string;
  severity: NoticeSeverity;
  /** 批次⑤：动作钮（label + 守卫过的 run——Entry 已不在队＝no-op，⛔ 退场后回调还能响）。 */
  action?: { label: string; run: () => void };
}

interface Entry {
  id: number;
  text: string;
  severity: NoticeSeverity;
  /** 原始回调（快照里的 run 是带守卫的包装；dismiss 时摘掉＝不留悬挂捕获）。 */
  action?: NoticeAction;
  /** sticky＝null 计时器（⛔ 挂一个永不响的空 setTimeout 装样子）。 */
  timeoutMs: number | null;
  /** 本轮剩余时长（hold 时结算；release 从这颗续跑）。 */
  remainingMs: number;
  /** 定时到期时刻（hold 时用来扣掉已流逝的那段）。 */
  dueAt: number;
  timer: ReturnType<typeof setTimeout> | null;
  resolveClosed: () => void;
  closed: Promise<void>;
}

const DEFAULT_TIMEOUT_MS = 6000;
const MAX_VISIBLE = 5;

const entries: Entry[] = [];
let snapshot: readonly NoticeSnapshot[] = [];
const listeners = new Set<() => void>();
let seq = 0;

function rebuild(): void {
  snapshot = entries.map((e) => ({
    id: e.id, text: e.text, severity: e.severity,
    ...(e.action
      ? { action: { label: e.action.label, run: () => { if (entries.some((x) => x.id === e.id)) e.action?.run(); } } }
      : {}),
  }));
}

function notify(): void {
  for (const l of listeners) l();
}

/** 订阅（useSyncExternalStore 的出向那半）；交回退订闭包。 */
export function subscribeNotices(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** 当前活跃提示快照（稳定引用——未变时多次读回同一数组）。 */
export function getActiveNotices(): readonly NoticeSnapshot[] {
  return snapshot;
}

// ── B7a：通知中心（历史面＝状态栏铃铛面板的真源） ──────────────────────────
/** 历史行（visible 队列自退/被挤/被关都不影响它——「我刚才错过什么了」的查账处）。 */
export interface NoticeHistoryEntry { id: number; text: string; severity: NoticeSeverity; at: number }
const HISTORY_CAP = 50;
const history: NoticeHistoryEntry[] = [];
let historySnapshot: readonly NoticeHistoryEntry[] = [];
const historyListeners = new Set<() => void>();
/** 已读水位（未读＝seq−seenSeq；开盖＝markNoticesSeen——VS Code 铃铛徽章同款）。 */
let seenSeq = 0;

function rebuildHistory(): void {
  historySnapshot = history.slice().reverse();   // 面板自上而下＝新→旧
}
function notifyHistory(): void {
  for (const l of historyListeners) l();
}
/** 只在**新颗**入账（同文案重入＝同一颗重计时，历史不堆第二行——N2 去重同族口径）。
 *  id 缺省＝自增序号（公开臂 recordNoticeHistory 的独立入账＝徽章 +1）；showNotice 传自己的
 *  队列 id＝历史行与队列入账同步（seq 只涨一次——⛔ 徽章数翻倍）。 */
function recordHistory(text: string, severity: NoticeSeverity, id?: number): void {
  // R1040：历史面也是用户可见出口——就地错误族（ExplorerOps/UnifiedTree flash）原样递带码串，
  // 统一在入账口翻成人话；普通提示原样。
  const shown = userErrorInline(text, 'notice');
  history.push({ id: id ?? ++seq, text: shown, severity, at: Date.now() });
  if (history.length > HISTORY_CAP) history.splice(0, history.length - HISTORY_CAP);
  rebuildHistory();
  notifyHistory();
}
/** B83：历史面的**公开记账臂**（就地错误族——ExplorerOps 的 flash／UnifiedTree 的 flash——
 *  同步入账）：⛔ 弹 toast（就地行已呈＝双呈吵），但徽章照常亮、历史可查——
 *  「错过 6s 就地行＝那句失败永远查不到」的漏看缺口在这收口（VS Code 文件操作失败
 *  ＝error notification＋徽章同款）。同一颗函数（⛔ 第二份实现）。 */
export { recordHistory as recordNoticeHistory };
/** 订阅历史面（铃铛徽章与面板的刷新拍）；交回退订闭包。 */
export function subscribeNoticeHistory(l: () => void): () => void {
  historyListeners.add(l);
  return () => { historyListeners.delete(l); };
}
/** 历史快照（新→旧，稳定引用）。 */
export function getNoticeHistory(): readonly NoticeHistoryEntry[] {
  return historySnapshot;
}
/** 未读颗数（徽章读数）。 */
export function unseenNoticeCount(): number {
  return Math.max(0, seq - seenSeq);
}
/** 开盖＝全部已读（徽章清零）。 */
export function markNoticesSeen(): void {
  seenSeq = seq;
  notifyHistory();
}
/** 全部清除＝可见队列全撤＋历史清空＋已读水位拉满（VS Code「Clear All Notifications」同款——
 *  ⛔ 清历史留着可见 toast 装没发生）。 */
export function clearAllNotices(): void {
  for (const e of [...entries]) dismissNotice(e.id);
  history.length = 0;
  rebuildHistory();
  seenSeq = seq;
  notifyHistory();
}

/** 撤掉一颗（已不在＝no-op）：出队 → 通知 → resolve closed（顺序照 quickInput.finishRequest）。 */
export function dismissNotice(id: number): void {
  const i = entries.findIndex((e) => e.id === id);
  if (i < 0) return;
  const [e] = entries.splice(i, 1);
  if (e.timer) clearTimeout(e.timer);
  e.action = undefined;   // 批次⑤：摘回调（守卫已让悬挂调用 no-op，这里连捕获链也早断）
  rebuild();
  notify();
  e.resolveClosed();
}

/** 把一颗定时提示的计时停住（悬停/焦点进入）：已流逝的那段从剩余里扣掉。 */
function armTimer(e: Entry): void {
  if (e.timeoutMs === null) return;
  e.dueAt = Date.now() + e.remainingMs;
  e.timer = setTimeout(() => dismissNotice(e.id), e.remainingMs);
}

/**
 * R667tk：暂停自动退（键盘 Tab 进提示、鼠标悬停读长句时，句子不能在眼皮底下消失）。
 * 只对定时提示生效；sticky 本就没有计时，调用＝no-op。
 */
export function holdNotice(id: number): void {
  const e = entries.find((x) => x.id === id);
  if (!e || !e.timer) return;
  clearTimeout(e.timer);
  e.timer = null;
  e.remainingMs = Math.max(0, e.dueAt - Date.now());
}

/** 恢复自动退（焦点离开/鼠标移出）：从 hold 时的剩余续跑，⛔ 重新给满一轮。 */
export function releaseNotice(id: number): void {
  const e = entries.find((x) => x.id === id);
  if (!e || e.timeoutMs === null || e.timer) return;
  if (e.remainingMs <= 0) { dismissNotice(e.id); return; }
  armTimer(e);
}

/**
 * 弹一句瞬时提示；返回句柄（可忽略——旧调用点 `showNotice(text)` 签名兼容）。
 * 同文案重入＝那颗重计时（不堆第二颗）；超帽挤最旧。
 */
export function showNotice(text: string, options: NoticeOptions = {}): NoticeHandle {
  const severity = options.severity ?? 'info';
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const sticky = options.sticky ?? false;
  // R1040：toast 也是用户可见出口——带 `[CODE]` 的开发串先翻人话；普通提示原样。
  const shownText = userErrorInline(text, 'notice');

  // 审查 N2：去重键＝text+severity（⛔ 只按 text——error 会被一句同文案的 info 重入降级）。
  const dup = entries.find((e) => e.text === shownText && e.severity === severity);
  if (dup) {
    if (dup.timer) clearTimeout(dup.timer);
    // 审查 N2：action/sticky **只在显式提供时覆盖**——旧码 `dup.action = options.action` 会让
    // 没带 action 的同文案重入把原按钮抹成 undefined；`sticky ?? false` 重计时会把 sticky 常驻
    // 变成 6 秒自退。三条承诺（钮在、驻留在、级别在）⛔ 被一句路过重入推翻。
    if (options.action !== undefined) dup.action = options.action;
    if (options.sticky !== undefined) dup.timeoutMs = options.sticky ? null : timeoutMs;
    dup.timer = null;
    dup.remainingMs = dup.timeoutMs ?? 0;
    if (dup.timeoutMs !== null) armTimer(dup);
    rebuild();
    notify();
    return { id: dup.id, dismiss: () => dismissNotice(dup.id), closed: dup.closed };
  }

  let resolveClosed!: () => void;
  const closed = new Promise<void>((res) => { resolveClosed = res; });
  const id = ++seq;
  const entry: Entry = {
    id, text: shownText, severity, action: options.action, closed,
    timeoutMs: sticky ? null : timeoutMs,
    remainingMs: timeoutMs,
    dueAt: 0,
    timer: null,
    resolveClosed,
  };
  entries.push(entry);
  if (entry.timeoutMs !== null) armTimer(entry);
  recordHistory(shownText, severity, id);   // B7a：新颗入账（历史面——visible 队列之外的那本账；同步队列 id——seq 只涨一次）
  // 审查 P3：挤帽⛔ 不分 sticky——批次⑩接的「失败→重试」action 臂全靠 sticky 保住按钮，
  // 瞬时连发 5+ 条普通 toast 就把重试入口无声挤走。优先挤最旧的非 sticky（timer!==null）；
  // 全队都是 sticky 才挤最旧那颗（那是真没处放了——sticky 本就要求用户亲手关）。
  while (entries.length > MAX_VISIBLE) {
    const victim = entries.find((e) => e.timer !== null) ?? entries[0];
    dismissNotice(victim.id);
  }
  rebuild();
  notify();
  return { id: entry.id, dismiss: () => dismissNotice(entry.id), closed: entry.closed };
}
