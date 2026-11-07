/**
 * UI 拉齐批 B33：转到定义（F12／右键菜单／Ctrl+Click 族——Monaco 内建导航链）的**取词与查表**算子。
 *
 * 数据源＝B25 工程符号索引（projectSymbols 同一颗台账，⛔ 为定义链再扫一套盘）：
 * 光标词（Verilog 标识符域）→ 精确名查 → 命中全交（同名模块多份＝Monaco peek/导航自己摆，
 * ⛔ 前端替用户挑一份）。
 *
 * 边界自知（诚实）：索引只收**模块声明**（outlineVerilog 同族——端口/信号/wire 级定义没有解析
 * 链，查到⛔ 装能跳）；快照非活索引（fsChanged 失效链在 B25 台账主人手里）。
 */

/** Verilog 标识符字符（字母/数字/_/＄——模块名与实例名的合法域）。 */
const IDENT = /[A-Za-z0-9_$]/;

/** 光标列（1 基）处的标识符。Monaco 光标语义＝字符间缝：落在标识符右缘后一列时向左吃一格
 *  （F12 按在词尾是常态——⛔ 只认「脚下有字符」会把词尾光标判空）；左右延展吃全词。 */
export function wordAt(lineText: string, col1: number): { word: string; start: number; end: number } | null {
  const at = col1 - 1;
  if (at < 0 || at > lineText.length) return null;
  let lo = at;
  if (!IDENT.test(lineText[lo] ?? '')) {
    if (lo > 0 && IDENT.test(lineText[lo - 1])) lo -= 1;   // 右缘缝＝向左吃一格
    else return null;                                       // 空白/运算符上＝无词（诚实 null）
  }
  let start = lo;
  while (start > 0 && IDENT.test(lineText[start - 1])) start -= 1;
  let end = lo;
  while (end + 1 < lineText.length && IDENT.test(lineText[end + 1])) end += 1;
  return { word: lineText.slice(start, end + 1), start, end };
}

import type { ProjectSymbol } from './projectSymbols';
import { t } from '../i18n';   // editorActions/editorPrefs 同款：纯逻辑直用 t（⛔ 壳侧再拼文案）

/** 精确名查（⛔ 子串/前缀「聪明」匹配——把 uart_tx 查成 uart_tx2 是假跳）。 */
export function lookupDefinition(index: readonly ProjectSymbol[], word: string): ProjectSymbol[] {
  return index.filter((s) => s.name === word);
}

/** B34：悬停卡片的 markdown 体（hover provider 的内容算子——⛔ provider 里拼串）。
 *  口径：首颗声明给代码块脸（`module 名`＋文件:行——VS Code hover 的签名段同款），
 *  同名多份＝尾巴说破「另有 N 处」（⛔ 只摆第一份装唯一）；零命中＝null（⛔ 空卡片）。 */
export function hoverMarkdownFor(hits: readonly ProjectSymbol[]): string | null {
  if (hits.length === 0) return null;
  const h = hits[0];
  const more = hits.length > 1 ? `\n\n*${t('另有 {n} 处同名声明（F12 全列）。', { n: hits.length - 1 })}*` : '';
  // B48：族词面随行（module/function/task——Verilog 关键词原文两档通用，⛔ 翻译）。
  return `\`\`\`verilog\n${h.kind} ${h.name}\n\`\`\`\n\n${h.path}:${h.line}${more}`;
}

/** B35：模块名补全的清单算子（completion provider 的内容源——⛔ provider 里拼 detail）。
 *  口径：索引全量交（过滤/排序归 Monaco 客户端〔VS Code 扩展同款——⛔ 前端再排一份〕）；
 *  同名多份＝全列（detail 带出处自己分得清）；insertText＝裸名（替换区间 provider 算）。
 *  B48：族随行（sKind——Monaco CompletionItemKind 的映射料）。 */
export interface ModuleCompletion { label: string; detail: string; insertText: string; sKind: ProjectSymbol['kind'] }
export function completionItemsFor(index: readonly ProjectSymbol[]): ModuleCompletion[] {
  return index.map((s) => ({ label: s.name, detail: `${s.path}:${s.line}`, insertText: s.name, sKind: s.kind }));
}
