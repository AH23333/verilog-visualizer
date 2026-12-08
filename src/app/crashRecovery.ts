/**
 * UI 拉齐批 B76：崩溃恢复——异常退出（杀进程/断电/崩渲染）后找回未保存的编辑。
 *
 * 两本账（localStorage——⛔ 盘文件：写盘要桥、崩溃瞬间桥跟着没；localStorage 与 webview 档案同命，
 * 杀进程它不死）：
 *  ① **alive 窗口集** `vvh.crash.alive`＝{ [winId]: at }——窗口 boot 自挂、每 5s 心跳、
 *    pagehide/beforeunload 自摘；boot 时**陈旧**（>15s 没心跳）的 id＝上次暴毙的窗。
 *    多窗并发：新窗 boot 看到**鲜活** id＝别窗还活着＝⛔ 当崩溃（multi-window 不互相误报）。
 *  ② **脏缓冲日记** `vvh.crash.journal.<root>`＝{ [path]: { content, at } }——源码格脏→防抖写；
 *    存盘成功/格关掉＝摘。正常关闭＝closeGuard 已把脏格问完（存/弃）⇒ 日记自然空＝**不留残留**。
 *    （⛔ 同一 rel 双窗双写：后写赢——日记只是保命底，⛔ 当多窗同步层，照实注。）
 * 恢复＝「发现 N 个未保存的文件」确认 → 逐颗开格：磁盘版打底（外部对账链照走）、日记版盖面＝标脏
 *  （savedVersion 不落基线——「恢复后进的是未保存版本而不是磁盘版本」的正主）。
 *
 * 容量诚实：单条 >512KB 或整本 >2MB 的脏格**不记**（localStorage 不是备份盘——console.warn 说破，
 * ⛔ 静默丢用户工作还装兜着）。takeRestore 取走即摘（恢复是消费不是引用）。
 */

import { dirtySourceSnapshots } from './workbenchFocus';

/** alive 集键与心跳参数。 */
export const ALIVE_KEY = 'vvh.crash.alive';
export const HEARTBEAT_MS = 5000;
export const STALE_MS = 15000;
/** 日记容量帽（字节——UTF-16 code unit 粗算 ×2）。 */
export const ENTRY_CAP = 512 * 1024;
export const TOTAL_CAP = 2 * 1024 * 1024;

export interface JournalEntry { content: string; at: number }
export type Journal = Record<string, JournalEntry>;

/** 本窗 id（模块级一颗——⛔ 进 localStorage〔那是别窗的名单〕）。 */
const winId = (() => {
  try { return crypto.randomUUID(); } catch { return `w${Date.now()}-${Math.random().toString(36).slice(2, 10)}`; }
})();
export function currentWinId(): string { return winId; }

/* ── alive 集 ─────────────────────────────────────────────────────────────── */

function readAliveSet(): Record<string, number> {
  try {
    const j = JSON.parse(localStorage.getItem(ALIVE_KEY) ?? '{}') as unknown;
    if (!j || typeof j !== 'object' || Array.isArray(j)) return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(j as Record<string, unknown>)) if (typeof v === 'number') out[k] = v;
    return out;
  } catch { return {}; }
}
function writeAliveSet(s: Record<string, number>): void {
  try {
    if (Object.keys(s).length === 0) localStorage.removeItem(ALIVE_KEY);
    else localStorage.setItem(ALIVE_KEY, JSON.stringify(s));
  } catch { /* 写不进＝崩溃检测降级（宁可多报⛔ 少报） */ }
}

/** boot 时点名：陈旧 id（at 距 now 超 STALE_MS——心跳停了的窗）＝暴毙名单（⛔ 鲜活 id＝别窗活着）。
 *  ⚠ 这颗只喂 markAlive 的扫地（超龄账收走）；boot 检测⛔ 用它——刚被杀 2s 的窗 at 还新鲜，
 *    靠 STALE_MS 要等 15s 才报（太慢）；boot 检测走 nonSelfAliveSnapshot/unchangedSince 那套
 *    「给一拍心跳窗自证」的快检（见下）。 */
export function staleAliveLeftovers(now: number): Record<string, number> {
  const s = readAliveSet();
  const out: Record<string, number> = {};
  for (const [k, at] of Object.entries(s)) if (now - at > STALE_MS) out[k] = at;
  return out;
}

/** boot 检测①：非本窗的 alive 账快照（空＝上次没别窗挂着——快检直接收工）。 */
export function nonSelfAliveSnapshot(): Record<string, number> {
  const s = readAliveSet();
  delete s[winId];
  return s;
}

/** boot 检测②：一拍心跳窗后复点——快照里 **at 未变** 的＝心跳停（暴毙/杀进程）；
 *  at 涨过＝别窗活着（多窗并发⛔ 误报）；id 没了＝正常关（摘账走了，⛔ 当暴毙）。 */
export function unchangedSince(snapshot: Record<string, number>): Record<string, number> {
  const cur = readAliveSet();
  const out: Record<string, number> = {};
  for (const [k, at] of Object.entries(snapshot)) if (cur[k] === at) out[k] = at;
  return out;
}

/** 本窗进集＋顺手收走陈旧 id（我们是活的——暴毙名单由调用方点名后这里收账）。 */
export function markAlive(now: number): void {
  const s = readAliveSet();
  for (const k of Object.keys(s)) if (now - s[k] > STALE_MS) delete s[k];
  s[winId] = now;
  writeAliveSet(s);
}

/** 心跳（只更本窗那颗——⛔ 整集重写抹掉别窗新进的 id）。 */
export function heartbeat(now: number): void {
  const s = readAliveSet();
  s[winId] = now;
  writeAliveSet(s);
}

/** 本窗出集（正常关闭的摘账——残留 id＝下次 boot 被当暴毙）。 */
export function clearAlive(): void {
  const s = readAliveSet();
  delete s[winId];
  writeAliveSet(s);
}

/* ── 日记 ─────────────────────────────────────────────────────────────────── */

export function journalKey(root: string): string { return `vvh.crash.journal.${root}`; }

export function readJournal(root: string): Journal {
  try {
    const j = JSON.parse(localStorage.getItem(journalKey(root)) ?? '{}') as unknown;
    if (!j || typeof j !== 'object' || Array.isArray(j)) return {};
    const out: Journal = {};
    for (const [k, v] of Object.entries(j as Record<string, unknown>)) {
      if (v && typeof v === 'object' && typeof (v as JournalEntry).content === 'string' && typeof (v as JournalEntry).at === 'number') {
        out[k] = v as JournalEntry;
      }
    }
    return out;
  } catch { return {}; }
}

function reportStorageFailure(key: string, message: string): void {
  try {
    window.dispatchEvent(new CustomEvent('vv-storage-error', { detail: { key, message } }));
  } catch { /* 无 window（node 单测）/派发失败＝只剩 console 旁证 */ }
}

function writeJournal(root: string, j: Journal): boolean {
  try {
    if (Object.keys(j).length === 0) localStorage.removeItem(journalKey(root));
    else localStorage.setItem(journalKey(root), JSON.stringify(j));
    return true;
  } catch (e) {
    // UI-40：恢复兜底失效必须让用户看见，不能只写控制台。
    reportStorageFailure(journalKey(root), String((e as { name?: string })?.name || e));
    return false;
  }
}

/** 写一条（脏格防抖写）。超帽＝false 并 console.warn 说破（⛔ 静默不记还装兜着）。 */
export function writeJournalEntry(root: string, path: string, content: string, at: number): boolean {
  if (content.length * 2 > ENTRY_CAP) {
    console.warn(`[crashRecovery] ${path} 超单条帽（${ENTRY_CAP}B）——崩溃恢复对这颗降级`);
    reportStorageFailure(path, `文件超过单条恢复上限 ${ENTRY_CAP}B，未写入崩溃恢复日记`);
    return false;
  }
  const j = readJournal(root);
  j[path] = { content, at };
  let total = 0;
  for (const e of Object.values(j)) total += e.content.length * 2;
  if (total > TOTAL_CAP) {
    console.warn(`[crashRecovery] 日记整本超帽（${TOTAL_CAP}B）——${path} 这条没记上`);
    reportStorageFailure(path, `崩溃恢复日记整本超过 ${TOTAL_CAP}B，本条未写入`);
    return false;
  }
  return writeJournal(root, j);
}

/** 摘一条（存盘成功/格关掉/恢复消费）。 */
export function clearJournalEntry(root: string, path: string): void {
  const j = readJournal(root);
  if (!(path in j)) return;
  delete j[path];
  writeJournal(root, j);
}

/** 整本清（「不恢复」的选择＝照实清——留着＝下次还提）。 */
export function clearJournal(root: string): void {
  try { localStorage.removeItem(journalKey(root)); } catch { /* 清不掉＝下次再提一次〔宁可多提〕 */ }
}

/* ── UI-38：错误边界整树卸载前的紧急保命 ───────────────────────────────────── */

let preserveOnUnmount = false;

/* ── UI-PENDING-64-1：本窗错误边界冲账后的强制恢复标记 ─────────────────────── */

/** sessionStorage 是同标签页生命周期：错误边界 reload 后仍在，别的窗口看不见——只让
 *  「刚冲账的这颗窗」绕过“其他窗口仍存活”的恢复门槛，不污染多窗判定。 */
const FORCE_RECOVERY_PREFIX = 'vvh.crashRecovery.force@';
const forceKey = (root: string): string => `${FORCE_RECOVERY_PREFIX}${root}`;

export function markForcedRecovery(root: string): void {
  try { sessionStorage.setItem(forceKey(root), String(Date.now())); } catch { /* 隐私模式＝退回普通门槛 */ }
}
export function peekForcedRecovery(root: string): boolean {
  try { return sessionStorage.getItem(forceKey(root)) !== null; } catch { return false; }
}
export function clearForcedRecovery(root: string): void {
  try { sessionStorage.removeItem(forceKey(root)); } catch { /* 清不掉＝最多多提一次 */ }
}

/** 错误边界捕获渲染异常时调用：把当前所有脏缓冲同步写进日记，并让随后的格 cleanup
 *  **不要**把刚写的日记摘掉（整树卸载不是用户主动关格）。 */
export function preserveDirtyBuffersForCrash(): number {
  const root = journalRootOf();
  if (!root) return 0;
  let saved = 0;
  for (const snap of dirtySourceSnapshots()) {
    if (writeJournalEntry(root, snap.path, snap.content, Date.now())) saved += 1;
  }
  // 只有真写进日记才拦 cleanup；根未就绪/没有脏缓冲时留旗＝之后用户正常关格也清不掉日记。
  if (saved > 0) {
    preserveOnUnmount = true;
    markForcedRecovery(root);
  }
  return saved;
}

/** SourcePanel 卸载时问：本次卸载是否属于错误边界保命（是＝保留日记）。 */
export function keepJournalOnUnmount(): boolean { return preserveOnUnmount; }

/** 进程重新正常启动后清旗（boot 首次消费日记后由 IdeShell 调；保留到页面卸载也无害）。 */
export function resetJournalPreserve(): void { preserveOnUnmount = false; }

/** 恢复清单（按 at 升序——早编辑的先恢复）。 */
export function planRestore(j: Journal): Array<{ path: string; content: string; at: number }> {
  return Object.entries(j)
    .map(([path, e]) => ({ path, content: e.content, at: e.at }))
    .sort((a, b) => a.at - b.at);
}

/* ── 日记根与恢复暂存（运行态——⛔ 进 localStorage） ─────────────────────────── */

/** 当前日记根（IdeShell 拿到 status.projectRoot 即挂；空＝没根不记账〔没归属〕）。 */
let journalRoot = '';
export function setJournalRoot(root: string): void { journalRoot = root; }
export function journalRootOf(): string { return journalRoot; }

/** boot 确认后摆上、SourcePanel 装载即取走即摘（恢复是**消费**不是引用——取完这颗不再二次恢复）。 */
const pendingRestore = new Map<string, string>();
export function stageRestore(entries: Array<{ path: string; content: string }>): void {
  pendingRestore.clear();
  for (const e of entries) pendingRestore.set(e.path, e.content);
}
/** 取走即摘（⛔ 留着＝改名 retarget/重开格把旧内容再灌一遍）。 */
export function takeRestore(path: string): string | null {
  const v = pendingRestore.get(path);
  if (v === undefined) return null;
  pendingRestore.delete(path);
  return v;
}
/** 读数面（闸/调试——⛔ 产品链消费）。 */
export function pendingRestoreCount(): number { return pendingRestore.size; }

/** UI-128：布局已回放同路径源码格时，恢复确认只会 openSource 到旧格（不重建、不再初读）。
 *  发一拍「把暂存恢复内容灌进已存在编辑器」；收端只在 model 已就绪时 takeRestore，
 *  未就绪则让初次读盘照常消费（两条路互斥，不会双灌）。 */
export const RESTORE_INTO_OPEN_EVENT = 'vvh-restore-into-open';
export function requestRestoreIntoOpen(path: string): void {
  window.dispatchEvent(new CustomEvent<string>(RESTORE_INTO_OPEN_EVENT, { detail: path }));
}
export function onRestoreIntoOpen(handler: (path: string) => void): () => void {
  const h = (e: Event): void => handler((e as CustomEvent<string>).detail);
  window.addEventListener(RESTORE_INTO_OPEN_EVENT, h);
  return () => window.removeEventListener(RESTORE_INTO_OPEN_EVENT, h);
}
