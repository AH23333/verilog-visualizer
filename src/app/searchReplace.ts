/**
 * UI 拉齐批 B69：搜索面板替换侧的**纯逻辑＋撤销台账**（⛔ React/DOM——node 单测直跑）。
 *
 * 两路替换的语义边界（照实，⛔ 糊成一路）：
 *   · **全部替换**＝宿主 replaceInProject 一枪（Rust 引擎——$ 展开「JS String.replace 同词表」
 *     〔desktop.ts 桥注原话〕）；
 *   · **单个替换**＝前端按**同一套开关**在那一行那一处现算（JS RegExp——Rust regex 与 JS 有
 *     已知差异族〔\d/\w 的 Unicode 面、Rust 不认 lookbehind〕；对齐口径＝**先验证再落笔**：
 *     位置文本必须整段是该开关下的一颗命中才换，对不上就照实跳过〔⛔ 错位硬替换〕）；
 *   · **撤销**＝模块台账**一层**快照（写前现读的原文；只留最近一批——B65 同款诚实注）。
 */
import { t } from '../i18n';
import { bridgeWriteTextFile } from '../lib/host/desktop';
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

/* ── 撤销台账（一层快照——只留最近一批，照实注；⛔ React state 第二颗真源）── */
export interface ReplaceUndoEntry { path: string; before: string }
export interface ReplaceUndoBatch { query: string; replacement: string; at: number; entries: ReplaceUndoEntry[] }
let lastUndo: ReplaceUndoBatch | null = null;
/** 有可撤销批次在场（按钮显隐的判据）。 */
export function hasReplaceUndo(): boolean { return lastUndo !== null && lastUndo.entries.length > 0; }
export function peekReplaceUndo(): ReplaceUndoBatch | null { return lastUndo; }
/** 执行链登记（空批次⛔ 入账——「替了 0 处」不值得一颗撤销钮）。 */
export function pushReplaceUndo(batch: ReplaceUndoBatch): void { lastUndo = batch.entries.length > 0 ? batch : null; }
/** 测试面：复位（⛔ 生产路径调用）。 */
export function setReplaceUndo(batch: ReplaceUndoBatch | null): void { lastUndo = batch; }

/** 撤销最近一批替换：台账原文逐文件盖回。成功出账、失败留账等重试（照实念——B65 同款形）。 */
export async function undoLastReplace(): Promise<void> {
  const batch = lastUndo;
  if (batch === null || batch.entries.length === 0) {
    showNotice(t('没有可撤销的替换。'), { severity: 'info' });
    return;
  }
  const failed: ReplaceUndoEntry[] = [];
  let done = 0;
  for (const e of batch.entries) {
    try { await bridgeWriteTextFile(e.path, e.before, true); done += 1; }
    catch { failed.push(e); }
  }
  lastUndo = failed.length > 0 ? { ...batch, entries: failed } : null;
  const parts = [t('已撤销：{f} 个文件盖回替换前的内容', { f: done })];
  if (failed.length > 0) parts.push(t('{f} 个文件盖回失败（留在撤销账里可重试）', { f: failed.length }));
  showNotice(parts.join('；'), { severity: failed.length > 0 ? 'warn' : 'info' });
}
