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
 */

export type NoticeSeverity = 'info' | 'warn' | 'error';

export interface NoticeOptions {
  /** 缺省 info；error/warn 由渲染层换边框警示色（走 --ide-* 令牌带回落）。 */
  severity?: NoticeSeverity;
  /** 自动退时长（ms），缺省 6000。 */
  timeoutMs?: number;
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
}

interface Entry extends NoticeSnapshot {
  timer: ReturnType<typeof setTimeout>;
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
  snapshot = entries.map((e) => ({ id: e.id, text: e.text, severity: e.severity }));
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

/** 撤掉一颗（已不在＝no-op）：出队 → 通知 → resolve closed（顺序照 quickInput.finishRequest）。 */
export function dismissNotice(id: number): void {
  const i = entries.findIndex((e) => e.id === id);
  if (i < 0) return;
  const [e] = entries.splice(i, 1);
  clearTimeout(e.timer);
  rebuild();
  notify();
  e.resolveClosed();
}

/**
 * 弹一句瞬时提示；返回句柄（可忽略——旧调用点 `showNotice(text)` 签名兼容）。
 * 同文案重入＝那颗重计时（不堆第二颗）；超帽挤最旧。
 */
export function showNotice(text: string, options: NoticeOptions = {}): NoticeHandle {
  const severity = options.severity ?? 'info';
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  const dup = entries.find((e) => e.text === text);
  if (dup) {
    clearTimeout(dup.timer);
    dup.severity = severity;
    dup.timer = setTimeout(() => dismissNotice(dup.id), timeoutMs);
    rebuild();
    notify();
    return { id: dup.id, dismiss: () => dismissNotice(dup.id), closed: dup.closed };
  }

  let resolveClosed!: () => void;
  const closed = new Promise<void>((res) => { resolveClosed = res; });
  const id = ++seq;
  const entry: Entry = {
    id, text, severity, closed,
    timer: setTimeout(() => dismissNotice(id), timeoutMs),
    resolveClosed,
  };
  entries.push(entry);
  while (entries.length > MAX_VISIBLE) dismissNotice(entries[0].id);
  rebuild();
  notify();
  return { id: entry.id, dismiss: () => dismissNotice(entry.id), closed: entry.closed };
}
