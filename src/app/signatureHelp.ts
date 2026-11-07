/**
 * UI 拉齐批 B42：签名帮助（端口提示——VS Code signature help 的 Verilog 最小面）的**纯逻辑层**。
 *
 * 两颗算子：
 *   ① portsOfModuleDecl——`module 名( …端口… )` 的端口名清单（声明全文＋模块名 → 名字符串数组）。
 *      自知边界（诚实，⛔ 假精确）：**非 ANSI 带裸名表**（`module foo(clk, data);` 方向在 body
 *      declare——头里裸标识符段）**照样认**（裸名非关键词即名——B57 实测定盘）；真无端口表
 *      （`module foo;` 头后无括号）＝null 不显示；
 *      `#(parameter …)` 参数块在找端口括号前整段跳过（参数不是端口——⛔ 把 W=8 当端口提）；
 *      段存在但认不出的（空段/无名段）＝null 整颗不显示（⛔ 半张端口表装全）。
 *   ② instContextBefore——光标前文本里是否正处某模块例化的实参表：
 *      最近的未配平 '(' 是上下文锚（嵌套 () 由栈深吃掉）；锚前可隔一段 `#(...)` 参数块；
 *      模块名＝锚前（跳过参数块后的）**倒数第二个**标识符（Verilog 例化必带例化名——
 *      单标识符 '(' ＝系统任务/函数调用域，⛔ 当例化误提）。activeIndex＝锚内顶层逗号数。
 */
import type { ProjectSymbol } from './projectSymbols';

/** 剥注释（等长置换——outline 同法；本颗不算行号但保住偏移，调试叙事一致）。 */
const stripComments = (text: string): string =>
  text.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, (c) => c.replace(/[^\n]/g, ' '));

/** 剥字符串字面量（等长——"a,(b" 里的括号逗号⛔ 参与配平/计数）。 */
const stripStrings = (text: string): string =>
  text.replace(/"[^"\n]*(?:\\.[^"\n]*)*"?/g, (c) => c.replace(/[^\n]/g, ' '));

/** 从 `(` 起的文本里取配平 `)` 前的内容段（嵌套 () 配平；配不平＝null）。 */
export function parenSectionOf(fromParen: string): string | null {
  if (!fromParen.startsWith('(')) return null;
  let depth = 0;
  for (let i = 0; i < fromParen.length; i += 1) {
    const c = fromParen[i];
    if (c === '(') depth += 1;
    else if (c === ')') {
      depth -= 1;
      if (depth === 0) return fromParen.slice(1, i);
      if (depth < 0) return null;
    }
  }
  return null;
}

/** 顶层逗号切段（() / [] 内的逗号不分——parameter 默认值/packed 维里的逗号不当段界）。 */
export function splitTopLevel(section: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of section) {
    if (ch === '(' || ch === '[') depth += 1;
    else if (ch === ')' || ch === ']') depth -= 1;
    if (ch === ',' && depth === 0) { out.push(cur); cur = ''; continue; }
    cur += ch;
  }
  out.push(cur);
  return out;
}

/** 方向/类型关键词（段的标识符**全在这表**＝段里没有端口名——'input,' 这种无名段认得出，⛔ 把关键词当端口名提）。 */
const HEADER_WORDS = new Set(['input', 'output', 'inout', 'wire', 'reg', 'logic', 'bit', 'tri', 'tri0', 'tri1', 'trireg', 'wand', 'wor', 'signed', 'unsigned', 'var', 'ref', 'int', 'integer', 'real', 'time', 'shortint', 'longint', 'byte', 'genvar', 'supply0', 'supply1']);

/** 单端口段 → 端口名（剥方向/类型/打包维后**最后一个非关键词**标识符；无名＝null）。
 *  'input wire [7:0] data'→data / 'output reg valid'→valid / 'clk'→clk / 'inout tri1 [3:0] bus'→bus /
 *  'input'（方向孤行）→null〔全是关键词＝无名段〕。 */
export function portNameOf(segment: string): string | null {
  const cleaned = segment.replace(/\[[^\]]*\]/g, ' ');
  const ids = cleaned.match(/[A-Za-z_][A-Za-z0-9_$]*/g) ?? [];
  const names = ids.filter((x) => !HEADER_WORDS.has(x));
  return names.length > 0 ? names[names.length - 1] : null;
}

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** ANSI 模块声明全文 → 端口名清单（`module foo()` 零端口＝[] 合法；非 ANSI/不配平/无名段＝null）。 */
export function portsOfModuleDecl(text: string, name: string): string[] | null {
  const stripped = stripComments(text);
  const m = new RegExp(`\\bmodule\\s+${escapeRe(name)}\\b`).exec(stripped);
  if (!m) return null;
  let i = m.index + m[0].length;
  const skipWs = (): void => { while (i < stripped.length && /\s/.test(stripped[i])) i += 1; };
  const skipParen = (): boolean => {
    if (stripped[i] !== '(') return false;
    let depth = 0;
    for (; i < stripped.length; i += 1) {
      if (stripped[i] === '(') depth += 1;
      else if (stripped[i] === ')') { depth -= 1; if (depth === 0) { i += 1; return true; } }
    }
    return false;
  };
  skipWs();
  // 参数块 `#(…)`：整段跳过（参数不是端口——⛔ 混进提示）。
  if (stripped[i] === '#') { i += 1; skipWs(); if (!skipParen()) return null; skipWs(); }
  if (stripped[i] !== '(') return null;                       // 非 ANSI＝诚实 null
  const section = parenSectionOf(stripped.slice(i));
  if (section === null) return null;
  if (section.trim() === '') return [];                       // module foo()＝零端口（合法空表）
  const segments = splitTopLevel(section);
  const names = segments.map(portNameOf);
  return names.every((n): n is string => n !== null) ? names : null;   // 有空洞名＝半张表⛔ 装全
}

/** 例化上下文（module＝倒数第二标识符、activeIndex＝实参表顶层逗号数）。 */
export interface InstContext { module: string; activeIndex: number }

/** 光标前文本 → 例化上下文（不在例化实参表里＝null）。 */
export function instContextBefore(before: string): InstContext | null {
  const text = stripStrings(stripComments(before));
  // 前向栈扫：每颗未配平 '(' 记位置与其后顶层逗号数；扫尾栈顶那颗＝当前最内实参表。
  const stack: Array<{ at: number; commas: number }> = [];
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (c === '(') stack.push({ at: i, commas: 0 });
    else if (c === ')') stack.pop();
    else if (c === ',' && stack.length > 0) stack[stack.length - 1].commas += 1;
  }
  const top = stack[stack.length - 1];
  if (!top) return null;
  // 锚前回读：例化名在参数块**之后**（`fifo #(...) u_dut(`——先读例化名，再回头吞 #(...) 判模块名）。
  let i = top.at - 1;
  const backWs = (): void => { while (i >= 0 && /\s/.test(text[i])) i -= 1; };
  const backIdent = (): string | null => {
    backWs();
    const end = i + 1;
    while (i >= 0 && /[A-Za-z0-9_$]/.test(text[i])) i -= 1;
    return i + 1 < end ? text.slice(i + 1, end) : null;
  };
  const instName = backIdent();
  if (instName === null) return null;
  backWs();
  if (text[i] === ')') {
    // 向后配平吞参数块（嵌套 () 由深度吃掉——'）'＝+1 往回找对应 '('）。
    let depth = 0;
    let closed = false;
    for (; i >= 0; i -= 1) {
      if (text[i] === ')') depth += 1;
      else if (text[i] === '(') { depth -= 1; if (depth === 0) { closed = true; break; } }
    }
    if (!closed) return null;
    i -= 1;
    backWs();
    if (text[i] !== '#') return null;   // 括号前不是 # 的参数块＝不是例化参数段（⛔ 猜）
    i -= 1;
  }
  const moduleName = backIdent();
  if (moduleName === null) return null;   // 单标识符 '('＝任务/函数调用域（⛔ 当例化误提）
  return { module: moduleName, activeIndex: top.commas };
}

/** 提示面组装（provider 的内容算子——⛔ provider 里拼 label）：命中模块 → 签名形；
 *  零端口（[]）＝null（⛔ 摆一颗空签名气泡装有用）；activeParameter 夹进界。 */
export interface SignatureShape { label: string; parameters: string[]; activeParameter: number }
export function signatureShapeFor(hit: ProjectSymbol, ports: readonly string[], activeIndex: number): SignatureShape | null {
  if (ports.length === 0) return null;
  return {
    label: `${hit.name}(${ports.join(', ')})`,
    parameters: [...ports],
    activeParameter: Math.min(activeIndex, ports.length - 1),
  };
}
