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

/* ── B49：查找所有引用（Shift+F12——Monaco 内建 referenceSearch 链）──
 *  引用 ≠ 声明：B25 索引帮不上，要的是**正文全词扫**（声明行自己也算一颗——
 *  VS Code Find All References 同款，声明也是引用位）。
 *  手法：注释/字符串先**等长置换**（非 \n 字符换空格——outline/signatureHelp 同族，坐标不漂）
 *  → 词界全词扫。边界用 lookbehind/lookahead 自定义（\b 认不了 $ 首的词〔IDENT 域含 $〕）。
 *  边界自知（诚实）：文本级匹配——宏展开/条件编译后的引用面不在射程（⛔ 装编译器级精度）。 */
const REF_STRIP = /\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:\\.|[^"\\\n])*"/g;

/** 一颗引用位（行/列全 1 基——直接够铸 Monaco Range）。 */
export interface RefSpot { line: number; column: number }

/** 单文件正文的全词引用扫描（word 空串＝空——⛔ 扫出全文）。 */
export function findReferencesInText(text: string, word: string): RefSpot[] {
  if (word === '') return [];
  const esc = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?<![A-Za-z0-9_$])${esc}(?![A-Za-z0-9_$])`, 'g');
  const stripped = text.replace(REF_STRIP, (c) => c.replace(/[^\n]/g, ' '));
  const out: RefSpot[] = [];
  let m: RegExpExecArray | null;
  let lineStart = 0;
  let line = 1;
  while ((m = re.exec(stripped)) !== null) {
    for (;;) {   // 行账懒推进（⛔ 每命中全串 slice 数 \n——长文件二次方）
      const nl = stripped.indexOf('\n', lineStart);
      if (nl === -1 || nl >= m.index) break;
      lineStart = nl + 1;
      line += 1;
    }
    out.push({ line, column: m.index - lineStart + 1 });
  }
  return out;
}

/* ── B66：spot 的上下文三行面（peek 浮层与 B65 改名确认清单共用——⛔ 两处各切 lines）── */

/** 一颗带上下文的命中：行列（1 基）＋前后行原文（越界＝''）。 */
export interface RefHitLine { line: number; column: number; before: string; text: string; after: string }

/** findReferencesInText 的命中逐个配上前后文（行切分只此一份）。 */
export function refsWithContext(text: string, word: string): RefHitLine[] {
  const spots = findReferencesInText(text, word);
  if (spots.length === 0) return [];
  const lines = text.split('\n');
  return spots.map((s) => ({
    line: s.line, column: s.column,
    before: s.line > 1 ? lines[s.line - 2] ?? '' : '',
    text: lines[s.line - 1] ?? '',
    after: s.line < lines.length ? lines[s.line] ?? '' : '',
  }));
}

/** 单行内首个词界命中的列（1 基；无＝null——peek 定义位的名字列定位用，⛔ 前端再写词界正则）。 */
export function firstRefColumnInLine(lineText: string, word: string): number | null {
  return findReferencesInText(lineText, word)[0]?.column ?? null;
}

/* ── B61：重命名（F2）的前置判据 ── */

/** Verilog 标识符形（重命名新名的合法域——⛔ 数字头/空格/操作符混进替换串）。 */
const IDENT_NAME_RE = /^[A-Za-z_][A-Za-z0-9_$]*$/;

/** 新名合法性（⛔ provider 里再写正则）。 */
export function isValidIdentifier(name: string): boolean {
  return IDENT_NAME_RE.test(name);
}
