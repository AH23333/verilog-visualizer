/**
 * UI 拉齐批 B65：跨文件改名的**确认清单**（B61「只报不改」的下一步——父会话第一件：
 * 「报完就结束等于把活推给用户」）。
 *
 * 分工（照老规矩）：
 *   · 当前文件＝Monaco 原生 F2 面＋原生 undo（B61 旧章，本批⛔ 碰）；
 *   · 其他文件＝**这张清单**：全量命中列账（文件/行/前后文各一行），逐个勾/全选/取消，
 *     勾完一次性执行，执行完能撤销。
 *   · **精度优先于覆盖率**（父会话口径）：拿不准的默认**不勾**——判据照实三档：
 *       declaration＝`module 词` 声明行（定义位）→ 勾；
 *       instantiation＝行首例化形（`词 #(…) 实例 (`——词是工程符号索引里的在册模块）→ 勾；
 *       reference＝其余词界命中（表达式/端口连接里的同名——**同名不一定是同一颗**）→ 不勾。
 *     词不在模块索引（信号级改名）＝跨文件全部 reference（跨文件文本匹配本就认不出——诚实全交人）。
 *   · 执行＝逐文件**现读**→applySpots 逐点复核（位置原文≠旧词或词界漂了＝照实跳过，⛔ 错位硬替换）
 *     →bridgeWriteTextFile 盖写；全漂的文件⛔ 写（原样写回也是一次外部改动噪声）。
 *   · 撤销＝模块台账**一层**快照（每文件执行前现读的原文；只留最近一次——照实注）。
 *     写回同样走 bridgeWriteTextFile；编辑器里开着的文件的躁动由 R423 外部改动链接手（既有链不碰）。
 * 边界自知（诚实）：例化判据是**行内形**（跨行例化 `NAME\n #(...)\n inst (` 认不出＝落 reference
 *   默认不勾——宁可少勾）；注释/字符串里的命中在 B49 扫描时就已等长置换（⛔ 进清单）。
 * 本文件＝判据＋台账＋编排；脸住 RenameReview.tsx（⛔ 这里写 JSX）。
 * fs 读链走 src/lib/fileService 抽象层（#202 R365 四切首个消费方：壳不感知——resolve 每次
 * 现算；采集 walk＋逐颗读走它）；执行/撤销两腿照旧桥直用（bridgeWriteTextFile 的六道拒单＋
 * 写前快照网同一体），R365 只切读链＝行为零变化。
 */
import { t } from '../i18n';
import { resolve } from '../lib/fileService';
import { bridgeReadSource, bridgeWriteTextFile } from '../lib/host/desktop';
import { walkQuickOpenFiles } from './quickOpen';
import { isVerilogPath } from '../../shared/verilogDomain';
import { refsWithContext } from './gotoDefinition';
import { showNotice } from './notice';

/** 命中判据三档（清单上的「为什么默认勾/不勾」说人话按这颗翻译）。 */
export type HitWhy = 'declaration' | 'instantiation' | 'reference';

/** 一条命中（清单的一行）：文件＋1 基行列＋上下文三行＋默认勾选与判据。 */
export interface RenameHit {
  path: string;
  line: number;            // 1 基
  column: number;          // 1 基
  before: string;          // 上一行原文（无＝''）
  text: string;            // 命中行原文
  after: string;           // 下一行原文（无＝''）
  confident: boolean;      // 默认勾选位——拿不准的默认不勾（父会话口径）
  why: HitWhy;
}

/** Verilog 标识符字符域（gotoDefinition 的 IDENT 同尺——词界复核同一颗判据）。 */
const IDENT_CHAR = /[A-Za-z0-9_$]/;

const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 命中行判级：
 *   declaration＝`module|macromodule 词` 声明行（定义位——与 wordIsModule 无关，行自己就是证据）；
 *   instantiation＝词在模块索引且行首例化形（`词 (#(...))? 实例名 (`）且命中点正是行首那颗词；
 *   reference＝其余（拿不准）。 */
export function classifyHitLine(lineText: string, word: string, col1: number, wordIsModule: boolean): HitWhy {
  const decl = new RegExp(`^\\s*(?:module|macromodule)\\s+${escRe(word)}(?![A-Za-z0-9_$])`);
  if (decl.test(lineText)) return 'declaration';
  if (!wordIsModule) return 'reference';
  const lead = /^\s*/.exec(lineText)?.[0].length ?? 0;
  if (col1 !== lead + 1) return 'reference';   // 命中不在行首行首＝⛔ 行首例化（表达式里的同名）
  const inst = new RegExp(`^\\s*${escRe(word)}(?![A-Za-z0-9_$])\\s*(?:#\\s*\\([\\s\\S]*?\\)\\s*)?[A-Za-z_][A-Za-z0-9_$]*\\s*\\(`);
  return inst.test(lineText) ? 'instantiation' : 'reference';
}

/** 单文件正文 → 命中清单（上下文＝gotoDefinition 的 refsWithContext 同颗〔B66 起唯一行切分〕；
 *  注释/字符串在 B49 扫描时就已等长置换，⛔ 进账）。 */
export function collectHitsInText(path: string, text: string, word: string, wordIsModule: boolean): RenameHit[] {
  return refsWithContext(text, word).map((r) => {
    const why = classifyHitLine(r.text, word, r.column, wordIsModule);
    return { ...r, path, confident: why !== 'reference', why };
  });
}

/** 逐点复核替换（执行核——纯件）：
 *   位置原文≠旧词或词界漂了＝照实跳过（扫后文件动过——⛔ 错位硬替换）；
 *   **倒序应用**（同行多命中：前面的替换会推后面的列——从后往前改不动前面的坐标）。 */
export interface ApplyOutcome { text: string; applied: number; skipped: Array<{ line: number; column: number }> }
export function applySpots(
  text: string, word: string, newName: string,
  spots: ReadonlyArray<{ line: number; column: number }>,
): ApplyOutcome {
  const lines = text.split('\n');
  const skipped: Array<{ line: number; column: number }> = [];
  let applied = 0;
  const ordered = [...spots].sort((a, b) => (b.line - a.line) || (b.column - a.column));
  for (const s of ordered) {
    const line = lines[s.line - 1];
    if (line === undefined) { skipped.push({ line: s.line, column: s.column }); continue; }
    const at = s.column - 1;
    if (line.slice(at, at + word.length) !== word) { skipped.push({ line: s.line, column: s.column }); continue; }
    const left = at === 0 ? '' : line[at - 1];
    const right = line[at + word.length] ?? '';
    if (IDENT_CHAR.test(left) || IDENT_CHAR.test(right)) { skipped.push({ line: s.line, column: s.column }); continue; }
    lines[s.line - 1] = line.slice(0, at) + newName + line.slice(at + word.length);
    applied += 1;
  }
  return { text: lines.join('\n'), applied, skipped };
}

/* ── 撤销台账（模块级一层快照——只留最近一次，照实注；⛔ React state 第二颗真源）── */
export interface RenameUndoEntry { path: string; before: string; after?: string }
export interface RenameUndoBatch { word: string; newName: string; at: number; entries: RenameUndoEntry[] }
let lastUndo: RenameUndoBatch | null = null;
/** 有可撤销批次在场（命令 when/按钮显隐的判据）。 */
export function hasRenameUndo(): boolean { return lastUndo !== null && lastUndo.entries.length > 0; }
export function peekRenameUndo(): RenameUndoBatch | null { return lastUndo; }
/** 执行链登记（空批次⛔ 入账——「已执行 0 处」不值得一颗撤销钮）。 */
export function pushRenameUndo(batch: RenameUndoBatch): void {
  lastUndo = batch.entries.length > 0 ? batch : null;
}
/** 撤销链取账（消费语义——成功盖回的文件出账，失败的留账等重试）。 */
export function setRenameUndo(batch: RenameUndoBatch | null): void { lastUndo = batch; }

/* ── 确认清单会话台账（开/合/勾选/执行态——模块级单例＋订阅，quickInputService 同款形）── */
export type ReviewPhase = 'closed' | 'open' | 'executing' | 'done';
export interface ReviewSession {
  word: string;
  newName: string;
  /** 当前文件已被 Monaco 原生改名了几处（清单注脚那句的读数；清单本身不含当前文件）。 */
  currentApplied: number;
  hits: RenameHit[];
  /** 读不到而没进清单的文件数（诚实缺席——⛔ 静默收窄射程）。 */
  unreadable: number;
}
export interface ReviewState {
  phase: ReviewPhase;
  session: ReviewSession | null;
  checked: ReadonlySet<number>;   // hits 下标
  result: string | null;          // 执行完那句人话（applied/skipped/failed 读数）
}
let state: ReviewState = { phase: 'closed', session: null, checked: new Set(), result: null };
/** UI-PENDING-52-1：会话世代。开新清单/关闭都会推进；执行完只许把结果交回**同一世代**的
 *  executing 会话，迟到回包⛔ 覆盖新审阅、⛔ 把已关的旧清单重新弹出。 */
let sessionEpoch = 0;
const listeners = new Set<() => void>();
export function subscribeRenameReview(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
export function getRenameReview(): ReviewState { return state; }
function emit(): void { for (const fn of [...listeners]) fn(); }

/** 开清单：默认勾选＝confident（拿不准的默认不勾——父会话口径）。 */
export function openRenameReview(session: ReviewSession): void {
  sessionEpoch += 1;
  const checked = new Set<number>();
  session.hits.forEach((h, i) => { if (h.confident) checked.add(i); });
  state = { phase: 'open', session, checked, result: null };
  emit();
}
export function setHitChecked(index: number, on: boolean): void {
  if (state.phase !== 'open' && state.phase !== 'done') return;
  const checked = new Set(state.checked);
  if (on) checked.add(index); else checked.delete(index);
  state = { ...state, checked };
  emit();
}
export function setAllHitsChecked(on: boolean): void {
  if (!state.session) return;
  const checked = new Set<number>();
  if (on) state.session.hits.forEach((_, i) => checked.add(i));
  state = { ...state, checked };
  emit();
}
export function closeRenameReview(): void {
  // UI-PENDING-52-1：关闭也是世代切换——在途执行的迟到回包不得把清单重新弹回来。
  sessionEpoch += 1;
  state = { phase: 'closed', session: null, checked: new Set(), result: null };
  emit();
}

/* ── 编排（桥直用——读/写都现问宿主，⛔ 拿扫描期旧快照写盘）── */

/** 跨文件全量命中采集（B61 感知链同一条走法：walkQuickOpenFiles＋逐颗 readText〔fileService 抽象层，
 *  桥 readSource 同一体——R365 四切首刀〕；当前文件排除〔它的命中走 Monaco 原生〕；读不出＝诚实缺席计数）。 */
export async function collectCrossFileHits(
  word: string, currentPath: string | null, wordIsModule: boolean,
): Promise<{ hits: RenameHit[]; files: number; unreadable: number }> {
  // resolve 每次现算（⛔ 模块级冻结——探测必须每次现读，host.ts 形状 1 同款）；require ⛔ 收紧：
  // 扩展壳缺 childrenOf 桌面独有桥，走树拒单在 walk 内逐目录吞掉（quickOpen 同款），行为与直摸桥一致。
  const fileService = resolve();
  const scan = await walkQuickOpenFiles((p) => fileService.childrenOf(p), {});
  const hits: RenameHit[] = [];
  let files = 0;
  let unreadable = 0;
  for (const rel of scan.files.filter(isVerilogPath)) {
    if (rel === currentPath) continue;
    try {
      const hs = collectHitsInText(rel, (await fileService.readText(rel)).content, word, wordIsModule);
      if (hs.length > 0) { files += 1; hits.push(...hs); }
    } catch { unreadable += 1; }
  }
  return { hits, files, unreadable };
}

/** 执行勾选集：逐文件现读→applySpots 复核→盖写→快照入撤销账。结果人话进会话态（phase 'done'）。 */
export async function executeCheckedRename(): Promise<void> {
  const s = state;
  if (s.phase !== 'open' || s.session === null) return;
  const session = s.session;
  const epoch = sessionEpoch;   // UI-PENDING-52-1：这一跑只属于开跑时的会话世代
  const checked = s.checked;
  const picked = session.hits.filter((_, i) => checked.has(i));
  if (picked.length === 0) { closeRenameReview(); return; }   // 全不勾＝没活——直接收（⛔ 空写盘）
  state = { ...s, phase: 'executing' };
  emit();
  const byFile = new Map<string, RenameHit[]>();
  for (const h of picked) {
    const arr = byFile.get(h.path) ?? [];
    arr.push(h);
    byFile.set(h.path, arr);
  }
  const undoEntries: RenameUndoEntry[] = [];
  let applied = 0;
  let skippedN = 0;
  const failed: string[] = [];
  for (const [path, hs] of byFile) {
    try {
      const fresh = (await bridgeReadSource(path)).content;
      const out = applySpots(fresh, session.word, session.newName, hs);
      skippedN += out.skipped.length;
      if (out.applied === 0) continue;   // 全漂了＝⛔ 写盘（原样写回也是一次外部改动噪声）
      await bridgeWriteTextFile(path, out.text, true);
      undoEntries.push({ path, before: fresh, after: out.text });
      applied += out.applied;
    } catch { failed.push(path); }
  }
  const parts = [t('已执行：{f} 个文件 {n} 处', { f: undoEntries.length, n: applied })];
  if (skippedN > 0) parts.push(t('{n} 处因扫描后内容动过被跳过', { n: skippedN }));
  // G12（22 号档）：失败要点名——计数＋帽 3 个档名（多的用 …）；「用户逐颗开文件对照才知道
  // 哪两颗没改成」的反面（05-P2-10「跳过的档本身是用户必须知道的事实」同判；
  // externalDrop/ExplorerOps 的 slice(0,3)+… 同形）。
  if (failed.length > 0) parts.push(t('{f} 个文件写失败', { f: failed.length })
    + '：' + failed.slice(0, 3).join(t('、')) + (failed.length > 3 ? '…' : ''));
  // UI-PENDING-52-1：在途期间用户可能已开新审阅/关闭旧清单——旧结果只进通知，⛔ 改写当前
  // state（否则会把新会话的勾选/phase 顶成旧 done，甚至把已关的清单重新弹出来）。
  // 但盘已经真改了：撤销账必须先登记，再按世代决定是否通知/改脸——否则后台完成的那批
  // 既不在当前清单也不在撤销账上，用户失去唯一回退路径。
  pushRenameUndo({ word: session.word, newName: session.newName, at: Date.now(), entries: undoEntries });
  if (sessionEpoch !== epoch || state.phase !== 'executing' || state.session !== session) {
    showNotice(t('较早的跨文件改名已在后台完成：{msg}；当前审阅清单没有被它改写。', { msg: parts.join('；') }), { severity: 'warn' });
    return;
  }
  state = { phase: 'done', session, checked, result: parts.join('；') };
  emit();
}

/** 撤销最近一次跨文件改名：仅当盘上仍等于“改名后快照”时整文件盖回。
 *  UI-49：改名后又被编辑的文件绝不整文件回盖——拒绝并点名，避免吞掉后续编辑。 */
export async function undoLastCrossFileRename(): Promise<void> {
  const batch = lastUndo;
  if (batch === null || batch.entries.length === 0) {
    showNotice(t('没有可撤销的跨文件改名。'), { severity: 'info' });
    return;
  }
  const failed: RenameUndoEntry[] = [];
  const conflicts: string[] = [];
  let done = 0;
  for (const e of batch.entries) {
    try {
      const current = (await bridgeReadSource(e.path)).content;
      if (current === e.before) { done += 1; continue; }   // 已是改名前内容＝无需再写
      if (e.after === undefined || current !== e.after) {
        conflicts.push(e.path);   // 改名后又被编辑：不能拿旧快照整文件回盖
        failed.push(e);
        continue;
      }
      await bridgeWriteTextFile(e.path, e.before, true);
      done += 1;
    } catch { failed.push(e); }
  }
  lastUndo = failed.length > 0 ? { ...batch, entries: failed } : null;
  const parts = [t('已撤销：{f} 个文件盖回改名前的内容', { f: done })];
  if (conflicts.length > 0) {
    parts.push(t('{f} 个文件在改名后又被编辑，未盖回（留在撤销账里，请手动处理）：', { f: conflicts.length })
      + conflicts.slice(0, 3).join(t('、')) + (conflicts.length > 3 ? '…' : ''));
  }
  if (failed.length > conflicts.length) parts.push(t('{f} 个文件盖回失败（留在撤销账里可重试）', { f: failed.length - conflicts.length }));
  showNotice(parts.join('；'), { severity: failed.length > 0 ? 'warn' : 'info' });
}
