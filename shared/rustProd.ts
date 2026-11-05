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
  bang: 33, quote: 34, hash: 35, apostrophe: 39, slash: 47, star: 42,
  semicolon: 59, openBracket: 91, closeBracket: 93, openBrace: 123, closeBrace: 125,
  r: 114, u: 117, backslash: 92,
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

/** 跳过一颗 `"…"`（含转义），交回右引号之后的下标。找不到右引号＝那颗串没闭合（真·Rust 档不会这样，
 *  但尺⛔ 许被一副坏夹具瞎掉：交回 p+1＝只前进一格，后面的正文照读得到）。 */
function skipQuoted(src: string, p: number): number {
  for (let i = p + 1; i < src.length; i++) {
    const c = src.charCodeAt(i);
    if (c === CC.backslash) { i++; continue; }
    if (c === CC.quote) return i + 1;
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
