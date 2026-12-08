/**
 * UI 拉齐批 B69：搜索面板替换侧的**纯逻辑＋撤销台账**（⛔ React/DOM——node 单测直跑）。
 *
 * 两路替换的语义边界（照实，⛔ 糊成一路）：
 *   · **全部替换**＝宿主 replaceInProject 一枪（Rust 引擎——$ 展开「JS String.replace 同词表」
 *     〔desktop.ts 桥注原话〕）；
 *   · **单个替换**＝前端按**同一套开关**在那一行那一处现算（JS RegExp——Rust regex 与 JS 有
 *     已知差异族〔\d/\w 的 Unicode 面、Rust 不认 lookbehind〕；对齐口径＝**先验证再落笔**：
 *     位置文本必须整段是该开关下的一颗命中才换，对不上就照实跳过〔⛔ 错位硬替换〕）；
 *   · **撤销**＝一层台账（local＝写前现读的原文；host＝宿主撤销批的引用——只留最近一批，
 *     B65 同款诚实注）。
 */
import { t } from '../i18n';
import { bridgeReadAnyText, bridgeWriteTextFile, bridgeUndoReplaceBatch } from '../lib/host/desktop';
import { showNotice } from './notice';

/** 替换开关三颗（与 desktop.ts SearchOptions 同形——⛔ import desktop〔模块级副作用〕）。 */
export interface ReplaceToggles { caseSensitive: boolean; regex: boolean; wholeWord: boolean }

/** JS 侧正则（单个替换的验证/展开用）：regex＝原样／非 regex＝转义；wholeWord＝\b 包夹；
 *  flags＝g＋大小写档。非法正则＝null（UI 照实念——⛔ 静默落「按字面搜」）。 */
export function buildJsRe(query: string, opts: ReplaceToggles): RegExp | null {
  const src = opts.regex ? query : query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const wrapped = opts.wholeWord ? `\\b(?:${src})\\b` : src;
  try { return new RegExp(wrapped, opts.caseSensitive ? 'g' : 'gi'); }
  catch { return null; }
}

/** 单个替换算子：在 (line,col) 处验出 len 长命中（开关语义同一颗 re）→ JS 展开 replacement
 *  （$1/$& 词表照 JS String.replace——与宿主同词表〔桥注原话〕）。
 *  验不出＝null（照实跳过——⛔ 错位硬替换；锚定 ^$ 全段比〔⛔ 拿「含命中」当「这颗是」〕）。 */
export function replaceOne(text: string, line: number, col: number, len: number, replacement: string, re: RegExp): string | null {
  const lines = text.split('\n');
  const lineText = lines[line - 1];
  if (lineText === undefined) return null;
  const at = col - 1;
  if (at < 0 || at + len > lineText.length) return null;
  const span = lineText.slice(at, at + len);
  const probe = new RegExp(`^(?:${re.source})$`, re.flags.replace('g', ''));
  if (!probe.test(span)) return null;
  const sub = span.replace(probe, replacement);
  lines[line - 1] = lineText.slice(0, at) + sub + lineText.slice(at + len);
  return lines.join('\n');
}

/* ── 撤销台账（一层——只留最近一批，照实注；⛔ React state 第二颗真源）── */
/** `before`＝替换前全文；`after`＝替换后预期全文（84-1：撤销前现读盘文对账——用户
 *  替换后又改过，就⛔ 再拿 before 盖回去把新改动吞掉）。 */
export interface ReplaceUndoEntry { path: string; before: string; after: string }
/** R501（wb37 §1 修法 2）：批次分两形——
 *  · `local`＝单个替换：那一档写前正文前端现读现记（一档精读——无展示列帽问题）；
 *  · `host`＝全部替换：宿主撤销包的批次引用（batchId——写前字节逐档在 .vv/undo-batch/&lt;id&gt;，
 *    原子落盘、⛔ 受快照 KEEP 剪枝；前端 ⛔ 再逐档预读建快照——那只罩得住搜索展示列
 *    〔200 帽折头〕，且 O(N) 预读是大工程的空转）。 */
export type ReplaceUndoBatch =
  | { kind: 'local'; query: string; replacement: string; at: number; entries: ReplaceUndoEntry[] }
  | { kind: 'host'; query: string; replacement: string; at: number; batchId: number };
let lastUndo: ReplaceUndoBatch | null = null;
let undoRetries = 0;   // R500（wb37§2.2）：同一批撤销账的连续失败次——重复通知收敛（新批重计）
/** 有可撤销批次在场（按钮显隐的判据）。 */
export function hasReplaceUndo(): boolean {
  if (lastUndo === null) return false;
  return lastUndo.kind === 'host' ? true : lastUndo.entries.length > 0;
}
export function peekReplaceUndo(): ReplaceUndoBatch | null { return lastUndo; }
/** 执行链登记（local 空批次／host 零改动批 ⛔ 入账——「替了 0 处」不值得一颗撤销钮）。 */
export function pushReplaceUndo(batch: ReplaceUndoBatch): void {
  const empty = batch.kind === 'local' ? batch.entries.length === 0 : batch.batchId <= 0;
  lastUndo = empty ? null : batch;
  undoRetries = 0;
}
/** 测试面：复位（⛔ 生产路径调用）。 */
export function setReplaceUndo(batch: ReplaceUndoBatch | null): void { lastUndo = batch; undoRetries = 0; }

/** R500（wb37§2.1）：单换验证失败的归因算子——wholeWord 开着且「去 \b 包夹的原样正则能整段
 *  命中、带 \b 包夹的不能」⇒ 词边界两引擎差异（全换〔Rust 宿主〕\b Unicode 感知能命中；单换
 *  〔前端验证〕JS \b 按 ASCII 词字符拒——头注差异族的可归因子集）。真对不上（原样也验不出＝
 *  扫描后动过）或 wholeWord 关＝false。UI 据此把「内容对不上」换说成「请用全部替换」。 */
export function isBoundaryEngineMiss(text: string, line: number, col: number, len: number, opts: ReplaceToggles, query: string): boolean {
  if (!opts.wholeWord) return false;
  const wrapped = buildJsRe(query, opts);
  const plain = buildJsRe(query, { ...opts, wholeWord: false });
  if (wrapped === null || plain === null) return false;
  const lineText = text.split('\n')[line - 1];
  if (lineText === undefined) return false;
  const at = col - 1;
  if (at < 0 || at + len > lineText.length) return false;
  const span = lineText.slice(at, at + len);
  const anchored = (re: RegExp): boolean => {
    try { return new RegExp(`^(?:${re.source})$`, re.flags.replace('g', '')).test(span); }
    catch { return false; }
  };
  return !anchored(wrapped) && anchored(plain);
}

/** 撤销最近一批替换。成功出账、失败留账等重试（照实念——B65 同款形）。
 *  R501（wb37 §1 修法 2）：host 批打宿主 undoReplaceBatch——写前字节从宿主撤销包逐档盖回
 *  （盖回这枪自己也走快照网＝「撤销错了」还能再退）；宿主说「那批不在了」（NOT_FOUND——
 *  新批顶掉／重启清空）⇒ 批次引用随之出账、写前内容指路「上一版」逐档退。 */
export async function undoLastReplace(): Promise<void> {
  const batch = lastUndo;
  if (batch === null || (batch.kind === 'local' && batch.entries.length === 0)) {
    showNotice(t('没有可撤销的替换。'), { severity: 'info' });
    return;
  }
  if (batch.kind === 'host') {
    try {
      const r = await bridgeUndoReplaceBatch(batch.batchId);
      const stale = r.stale ?? [];
      if (r.failed.length === 0) {
        lastUndo = null;
        undoRetries = 0;
        const parts = [t('已撤销：{f} 个文件盖回替换前的内容', { f: r.restored })];
        if (stale.length > 0) {
          parts.push(t('{f} 个文件在替换后又有新改动，未盖回（可从「上一版」找回）。', { f: stale.length }));
        }
        showNotice(parts.join('；'), { severity: stale.length > 0 ? 'warn' : 'info' });
      } else {
        undoRetries += 1;
        const parts = [t('已撤销：{f} 个文件盖回替换前的内容', { f: r.restored })];
        if (stale.length > 0) {
          parts.push(t('{f} 个文件在替换后又有新改动，未盖回（可从「上一版」找回）。', { f: stale.length }));
        }
        parts.push(undoRetries >= 2
          ? t('{f} 个文件盖回仍失败（已连续失败 {n} 次）——可再试，或走各文件「上一版」逐档退。', { f: r.failed.length, n: undoRetries })
          : t('{f} 个文件盖回失败（留在撤销账里可重试）', { f: r.failed.length }));
        showNotice(parts.join('；'), { severity: 'warn' });
      }
    } catch {
      // 批次不在了（宿主 NOT_FOUND 照实抛）：引用出账——留着也只会反复撞同一堵墙。
      lastUndo = null;
      undoRetries = 0;
      showNotice(t('那批替换的撤销台账不在了（只留最近一批）——各文件被换前的内容仍在快照网里，可逐档从「上一版」退。'), { severity: 'warn' });
    }
    return;
  }
  const failed: ReplaceUndoEntry[] = [];
  const stale: ReplaceUndoEntry[] = [];
  let done = 0;
  for (const e of batch.entries) {
    let cur: string;
    try {
      // 84-1：先对账再盖回——替换后用户又改过（当前盘文≠after）＝拒绝覆盖，
      //  那一档不进 failed（重试也不会变），只提示走「上一版」找回被换掉的新改动。
      cur = (await bridgeReadAnyText(e.path)).content;
    } catch {
      // 读不到当前内容（删除/改名/占权）同样不算「可安全盖回」——归 stale，⛔ 复活已删档。
      stale.push(e);
      continue;
    }
    if (cur !== e.after) { stale.push(e); continue; }
    try {
      await bridgeWriteTextFile(e.path, e.before, true);
      done += 1;
    } catch {
      failed.push(e);
    }
  }
  lastUndo = failed.length > 0 ? { ...batch, entries: failed } : null;
  const parts = [t('已撤销：{f} 个文件盖回替换前的内容', { f: done })];
  if (stale.length > 0) {
    parts.push(t('{f} 个文件在替换后又有新改动，未盖回（可从「上一版」找回）。', { f: stale.length }));
  }
  if (failed.length > 0) {
    // R500（wb37§2.2）：持续失败的重试收敛——第 2 次起带计数＋「上一版」逃生路（⛔ 每次复读同一句）。
    undoRetries += 1;
    parts.push(undoRetries >= 2
      ? t('{f} 个文件盖回仍失败（已连续失败 {n} 次）——可再试，或走各文件「上一版」逐档退。', { f: failed.length, n: undoRetries })
      : t('{f} 个文件盖回失败（留在撤销账里可重试）', { f: failed.length }));
  } else { undoRetries = 0; }
  showNotice(parts.join('；'), { severity: stale.length > 0 || failed.length > 0 ? 'warn' : 'info' });
}
