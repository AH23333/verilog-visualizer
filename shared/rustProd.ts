/**
 * R434／#206：Rust 源里「生产域」的一颗主人——把**每一颗** `#[cfg(test)]` 门控的条目就地抹成空行。
 *
 * 为什么现在要有这颗：旧形 `src.split('\n#[cfg(test)]')[0]` 只认**首颗**标记，而 `mcpserver.rs`
 * 首颗在 1083／7501 行（测试模块插在文件中间），于是那档后半的生产码整段读没——四发
 * `gates::effective(` 与分帧主人 `take_lines(…)` 都不在尺的"生产域"里，`apiOverlay` ⑧・`byteUnits` ③
 * 两格当场假红（真码在场而尺说没了）。同一颗切法在另一侧是**反着骗**：谁把测试模块写在文件开头，
 * 它后面那些"测试里的调用点"就照旧混进颗数＝假绿。R434 现读＝九颗尺档、十五处调用点吃这颗切法。
 *
 * 形状保证：交回**同样行数**的文本（抹掉的区间每行换成空串）。`writeSites` 那族按**行号＋源内序号**
 * 登记，靠的就是"抹测试区⛔ 顺移动行号"这一条；⛔ 把它改成"删掉那些行"。
 *
 * ⚠ `#[cfg(not(test))]` 门控的条目**照留**（那是生产码的另一种条件编译）——匹配只认 `cfg(test)` 那副字面。
 * ⚠ 注释与字符串里出现的 `#[cfg(test)]` 字面⛔ 当真条目（R272 那族"注释被数成代码"的反方向）。
 */

const CFG_TEST = /^\#\[\s*cfg\(\s*test\s*\)\s*\]/;

const CC = {
  tab: 9, lf: 10, vt: 11, ff: 12, cr: 13, space: 32,
  bang: 33, quote: 34, hash: 35, dollar: 36, amp: 38, apostrophe: 39,
  openParen: 40, plus: 43, comma: 44, minus: 45, slash: 47, star: 42,
  colon: 58, semicolon: 59, less: 60, equal: 61, greater: 62, question: 63,
  openBracket: 91, backslash: 92, closeBracket: 93, caret: 94,
  openBrace: 123, closeBrace: 125, tilde: 126, pipe: 124, backtick: 96,
  r: 114, u: 117,
};

const isWs = (c: number) => c === CC.space || (c >= CC.tab && c <= CC.cr);

/** 一颗 raw 字符串的起手（`r"` 或 `r#"…`）——`r` 落在普通标识符里不算 */
function isRawStart(src: string, i: number): boolean {
  if (src.charCodeAt(i) !== CC.r) return false;
  const nxt = src.charCodeAt(i + 1);
  if (nxt === CC.quote) return true;
  if (nxt !== CC.hash) return false;
  let k = i + 2;
  while (src.charCodeAt(k) === CC.hash) k++;
  return src.charCodeAt(k) === CC.quote;
}

/** 跳过一块 Rust 块注释（可嵌套），交回注释之后的下标。 */
function skipBlockComment(src: string, p: number): number {
  let depth = 0;
  for (let i = p; i < src.length; i++) {
    const c = src.charCodeAt(i);
    if (c === CC.slash && src.charCodeAt(i + 1) === CC.star) { depth++; i++; continue; }
    if (c === CC.star && src.charCodeAt(i + 1) === CC.slash) { depth--; i++; if (depth <= 0) return i + 1; continue; }
  }
  return src.length;
}

/** 跳过一颗引号串（含转义），交回右引号之后的下标。`q`＝闭口引号（Rust 双引号；TS 半单/双按起手传——
 *  R443：旧形只认 `"`，TS 的 `'use strict'` 被一路吞到下一颗 `"`＝整段误进串态）。
 *  找不到右引号＝那颗串没闭合（真档不会这样，但尺⛔ 许被一副坏夹具瞎掉：交回 p+1＝只前进一格）。 */
function skipQuoted(src: string, p: number, q: number = CC.quote): number {
  for (let i = p + 1; i < src.length; i++) {
    const c = src.charCodeAt(i);
    if (c === CC.backslash) { i++; continue; }
    if (c === q) return i + 1;
  }
  return p + 1;
}

/** 跳过 `r"…"`／`r#"…"#`，交回右端之后的下标（没闭合＝只前进一格，同上）。 */
function skipRawString(src: string, p: number): number {
  let q = p + 1;
  let hashes = 0;
  while (src.charCodeAt(q) === CC.hash) { hashes++; q++; }
  if (src.charCodeAt(q) !== CC.quote) return p + 1;
  const close = '"' + '#'.repeat(hashes);
  const idx = src.indexOf(close, q + 1);
  return idx < 0 ? p + 1 : idx + close.length;
}

/** 一颗 char 字面量（`'a'`・`'\n'`・`'\u{1F600}'`）；⛔ 把生命周期 `'b` 当字面量吃掉。 */
function skipCharLiteral(src: string, p: number): number {
  const at = (k: number) => src.charCodeAt(k);
  if (at(p + 1) === CC.backslash) {
    let k = p + 3;                                    // 跳过 `'\` 与转义首字符
    if (at(p + 2) === CC.u) while (k < src.length && at(k) !== 125) k++;   // `\u{…}`
    if (at(k) === CC.apostrophe) return k + 1;
    return p + 1;
  }
  if (at(p + 2) === CC.apostrophe) return p + 3;      // 'a'
  return p + 1;                                       // 生命周期等 ⇒ 只前进一格
}

/** 逐字符前进：注释／字符串／raw／char 整块跳过，交回下一颗值得看的下标。 */
function skipNoise(src: string, i: number): number {
  const c = src.charCodeAt(i);
  const nx = src.charCodeAt(i + 1);
  if (c === CC.slash && nx === CC.slash) { const e = src.indexOf('\n', i); return e < 0 ? src.length : e; }
  if (c === CC.slash && nx === CC.star) return skipBlockComment(src, i);
  if (c === CC.quote) return skipQuoted(src, i);
  if (isRawStart(src, i)) return skipRawString(src, i);
  if (c === CC.apostrophe) return skipCharLiteral(src, i);
  return i + 1;
}

/** 跳过一颗属性 `#[…]`（方括号可嵌套，内部字符串／注释照跳）。 */
function skipAttribute(src: string, p: number): number {
  if (src.charCodeAt(p) !== CC.hash || src.charCodeAt(p + 1) !== CC.openBracket) return p;
  let depth = 0;
  for (let i = p + 1; i < src.length;) {
    const c = src.charCodeAt(i);
    if (c === CC.slash || c === CC.quote || c === CC.apostrophe || (c === CC.r && isRawStart(src, i))) { i = skipNoise(src, i); continue; }
    if (c === CC.openBracket) depth++;
    else if (c === CC.closeBracket) { depth--; if (depth === 0) return i + 1; }
    i++;
  }
  return src.length;
}

/** 交回那颗 `#[cfg(test)]`（含它头上紧跟的属性／注释，与它门控的那一整个条目）结束后的下标。
 *  条目两种形状：`{ … }` -balanced（`mod tests {`・`fn f() {`・`impl X {`）・顶层 `;` 收尾（`use x;`・`mod x;`）。 */
function skipGatedItem(src: string, p: number): number {
  let i = p;
  for (;;) {
    while (i < src.length && isWs(src.charCodeAt(i))) i++;
    const c = src.charCodeAt(i);
    if (c === CC.hash && src.charCodeAt(i + 1) === CC.openBracket) { i = skipAttribute(src, i); continue; }
    if (c === CC.slash && src.charCodeAt(i + 1) === CC.slash) { const e = src.indexOf('\n', i); i = e < 0 ? src.length : e; continue; }
    if (c === CC.slash && src.charCodeAt(i + 1) === CC.star) { i = skipBlockComment(src, i); continue; }
    break;
  }
  let depth = 0;
  let sawBrace = false;
  for (; i < src.length;) {
    const c = src.charCodeAt(i);
    if (c === CC.slash || c === CC.quote || c === CC.apostrophe || (c === CC.r && isRawStart(src, i))) { i = skipNoise(src, i); continue; }
    if (c === CC.openBrace) { depth++; sawBrace = true; i++; continue; }
    if (c === CC.closeBrace) { depth--; i++; if (sawBrace && depth <= 0) return i; continue; }
    if (c === CC.semicolon && depth === 0 && !sawBrace) return i + 1;
    i++;
  }
  return src.length;
}

/** Rust 源 → 只留生产码的同样行数文本（每一颗 `#[cfg(test)]` 门控条目抹成空行）。 */
export function rustProdDomain(src: string): string {
  const lines = src.split('\n');
  const lineStarts: number[] = [0];
  for (let k = 0; k < src.length; k++) if (src.charCodeAt(k) === CC.lf) lineStarts.push(k + 1);
  const lineOf = (idx: number): number => {
    let lo = 0, hi = lineStarts.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (lineStarts[mid] <= idx) lo = mid; else hi = mid - 1; }
    return lo;
  };
  const dead = lines.map(() => false);

  let i = 0;
  while (i < src.length) {
    const c = src.charCodeAt(i);
    if (c === CC.slash || c === CC.quote || c === CC.apostrophe || (c === CC.r && isRawStart(src, i))) { i = skipNoise(src, i); continue; }
    if (c === CC.hash) {
      const fromLine = lineStarts[lineOf(i)];
      const at = src.slice(fromLine, i).trim();
      if (at === '' && CFG_TEST.test(src.slice(i))) {         // 行首（除缩进）就是那颗属性＝真条目起手
        const end = skipGatedItem(src, i);
        const endLine = lineOf(end - 1);
        for (let L = lineOf(i); L <= endLine; L++) dead[L] = true;
        i = end;
        continue;
      }
    }
    i++;
  }
  return lines.map((t, L) => (dead[L] ? '' : t)).join('\n');
}

// ── R443／#209：整档词法器——「抹注释」那颗谓词的主人（两侧共用一颗） ──
//
// 两种⛔ 认形状（R434 换正顺序后仍剩的，ticket #209）：
//  ① 字符串字面量里的 `//` 被当行注释抹掉⇒同一行后面的真码整段落进阴影（writeSites／byteUnits
//     普查**少看**一颗）；
//  ② 注释与代码同行混排：块注释里的 `//` 先把闭口 `*/` 吃掉⇒块注释整颗变成"没闭合"、
//     后面的写盘落进注释窗（**多看**阴影）。
// 手搓正则认不了这两种——本节＝逐字符的整档词法器：Rust 那一半复用上面 skipNoise 那族
// （raw 串・char 字面量・生命周期照认），TS 那一半认全四种引号串（"…"・'…'・`…`〔含 `${}` 嵌套〕）
// ＋正则字面量（起手由前一 token 定：`,`＝`(`… 之后是正则、标识符/`)`/闭引号之后是除法；
// `</`＝JSX 闭合⛔ 正则）。⚠ 行结构保真：行注释抹到行尾、块注释抹净但其中的换行照留——
// 诊断里的行号指向真档（旧正则把多行块注释塌成一颗空格＝行号集体前移）。

export type SrcLang = 'rust' | 'ts';

const TS_REGEX_KEYWORDS = new Set(['return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield', 'await']);
const isWordChar = (c: number) => (c >= 97 && c <= 122) || (c >= 65 && c <= 90) || (c >= 48 && c <= 57) || c === 95 || c === 36;

/** 正则字面量起手判：前一颗 token 说了算。`prevTok`：''＝语境起手・'kw'＝关键字之后・
 *  'w'＝标识符之后（除法）・其余单字符＝那颗标点。 */
function tsRegexAllowed(src: string, i: number, prevTok: string): boolean {
  if (i > 0 && src.charCodeAt(i - 1) === CC.less) return false;   // `</div>`＝JSX 闭合，⛔ 正则
  if (prevTok === '' || prevTok === 'kw') return true;
  if (prevTok.length !== 1) return false;                          // 标识符／闭引号之后＝除法
  const d = prevTok.charCodeAt(0);
  return d === CC.bang || d === CC.amp || d === CC.openParen || d === CC.star || d === CC.plus || d === CC.comma ||
    d === CC.minus || d === CC.colon || d === CC.semicolon || d === CC.less || d === CC.equal || d === CC.question ||
    d === CC.greater || d === CC.openBracket || d === CC.caret || d === CC.openBrace || d === CC.pipe ||
    d === CC.closeBrace || d === CC.tilde;
}

/** 跳过一颗正则字面量（转义与字符类认得；遇换行即止——正则字面量⛔ 跨行＝万一误判，损伤钉死在一行内）。 */
function skipRegexLiteral(src: string, p: number): number {
  let inClass = false;
  for (let i = p + 1; i < src.length; i++) {
    const c = src.charCodeAt(i);
    if (c === CC.backslash) { i++; continue; }
    if (c === CC.lf) return i;
    if (c === CC.openBracket) inClass = true;
    else if (c === CC.closeBracket) inClass = false;
    else if (c === CC.slash && !inClass) {
      let j = i + 1;
      while (j < src.length && src.charCodeAt(j) >= 97 && src.charCodeAt(j) <= 122) j++;   // flags
      return j;
    }
  }
  return src.length;
}

/** TS／JS 那一半：上下文栈走整档（code・模板串正文・模板串里的 `${}`），注释抹净、其余整颗照留。 */
function stripTsComments(src: string): string {
  const out: string[] = [];
  const TPL = 1, SUB = 2;                    // 栈底 0＝code・TPL＝模板串正文・SUB＝`${}` 里的码
  const stack: number[] = [0];
  const depth: number[] = [0];
  let prevTok = '';
  let i = 0;
  while (i < src.length) {
    const c = src.charCodeAt(i);
    const nx = src.charCodeAt(i + 1);
    const top = stack[stack.length - 1];
    if (top === TPL) {
      if (c === CC.backslash) { out.push(src.slice(i, i + 2)); i += 2; continue; }
      if (c === CC.backtick) { out.push('`'); i++; stack.pop(); prevTok = '`'; continue; }
      if (c === CC.dollar && nx === CC.openBrace) { out.push('${'); i += 2; stack.push(SUB); depth.push(1); prevTok = ''; continue; }
      out.push(src[i]); i++; continue;
    }
    if (c === CC.slash && nx === CC.slash) {                    // 行注释：抹到行尾（换行照留）
      const e = src.indexOf('\n', i);
      const end = e < 0 ? src.length : e;
      out.push(' '.repeat(end - i));
      i = end;
      continue;
    }
    if (c === CC.slash && nx === CC.star) {                     // 块注释：抹净但换行照留（行结构保真）
      const close = src.indexOf('*/', i + 2);                   // TS 块注释⛔ 嵌套＝认首颗闭口
      const end = close < 0 ? src.length : close + 2;
      for (let k = i; k < end; k++) out.push(src.charCodeAt(k) === CC.lf ? '\n' : ' ');
      i = end;
      continue;
    }
    if (c === CC.quote || c === CC.apostrophe) {                // "…"・'…'：整颗照留（闭口＝起手那颗引号）
      const j = skipQuoted(src, i, c);
      out.push(src.slice(i, j));
      i = j;
      prevTok = '"';
      continue;
    }
    if (c === CC.backtick) { out.push('`'); i++; stack.push(TPL); prevTok = ''; continue; }
    if (c === CC.slash && tsRegexAllowed(src, i, prevTok)) {    // 正则字面量：整颗照留
      const j = skipRegexLiteral(src, i);
      out.push(src.slice(i, j));
      i = j;
      prevTok = '/';
      continue;
    }
    if (c === CC.openBrace || c === CC.closeBrace) {
      if (top === SUB) {
        const d = depth[depth.length - 1] + (c === CC.openBrace ? 1 : -1);
        depth[depth.length - 1] = d;
        if (c === CC.closeBrace && d <= 0) { out.push('}'); i++; stack.pop(); depth.pop(); prevTok = '}'; continue; }
      }
      out.push(src[i]); i++; prevTok = src[i - 1]; continue;
    }
    if (isWordChar(c)) {
      let j = i;
      while (j < src.length && isWordChar(src.charCodeAt(j))) j++;
      const w = src.slice(i, j);
      out.push(w);
      prevTok = TS_REGEX_KEYWORDS.has(w) ? 'kw' : 'w';
      i = j;
      continue;
    }
    out.push(src[i]);
    if (!isWs(c)) prevTok = src[i];
    i++;
  }
  return out.join('');
}

/** Rust 那一半：复用上面 skipNoise 那族——注释抹净（换行照留），raw／char／字符串整颗照留。 */
function stripRustComments(src: string): string {
  const out: string[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src.charCodeAt(i);
    const nx = src.charCodeAt(i + 1);
    if (c === CC.slash && nx === CC.slash) {                    // 行注释：抹到行尾（换行照留）
      const e = src.indexOf('\n', i);
      const end = e < 0 ? src.length : e;
      out.push(' '.repeat(end - i));
      i = end;
      continue;
    }
    if (c === CC.slash && nx === CC.star) {                     // 块注释：抹净但换行照留（Rust 认嵌套）
      const end = skipBlockComment(src, i);
      for (let k = i; k < end; k++) out.push(src.charCodeAt(k) === CC.lf ? '\n' : ' ');
      i = end;
      continue;
    }
    if (c === CC.quote || c === CC.apostrophe || (c === CC.r && isRawStart(src, i))) {
      const j = skipNoise(src, i);                              // 串／char／raw：整颗照留
      out.push(src.slice(i, j));
      i = j;
      continue;
    }
    out.push(src[i]);
    i++;
  }
  return out.join('');
}

/** 整档词法器（R443／#209）：`writeSites`／`byteUnits` 两把普查尺共用的抹注释主人——
 *  字符串里的 `//` ⛔ 注释・注释与代码同行混排 ⛔ 互相吞・raw／模板／正则字面量整颗照留。 */
export function stripCommentsTrue(src: string, lang: SrcLang): string {
  return lang === 'rust' ? stripRustComments(src) : stripTsComments(src);
}
