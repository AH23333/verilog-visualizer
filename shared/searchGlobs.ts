/**
 * `res.searchProject` 的 include/exclude glob 判据（R456 补齐两壳同形）。
 * 语义正本＝桌面 `src-tauri/src/search.rs::glob_to_regex`：`**` 跨目录、`*` 不跨 `/`、
 * `?` 单字符（不跨 `/`），其余字符字面量。路径一律**根相对、斜杠分隔**。
 * 纯算子＝可单测、⛔ 碰盘；两壳各自实现但吃同一批夹具（见 tests/unit/searchGlobs.test.ts）。
 */
export function globToRegExp(pattern: string): RegExp {
  let out = '^';
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === '*') {
      if (pattern[i + 1] === '*') {
        i++;
        // `**/` 也能匹配零层目录（"src/**/*.v" 要认 "src/a.v"）
        if (pattern[i + 1] === '/') { i++; out += '(?:.*/)?'; }
        else out += '.*';
      } else {
        out += '[^/]*';
      }
    } else if (c === '?') {
      out += '[^/]';
    } else {
      out += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    }
  }
  return new RegExp(out + '$');
}

/** 与桌面 `search.rs::glob_hit` 同形：模式含 `/` ⇒ 全路径比；不含 ⇒ 逐段比（`*.v` 认任意层的文件名）。 */
export function globHit(pattern: string, rel: string): boolean {
  const re = globToRegExp(pattern);
  return pattern.includes('/') ? re.test(rel) : rel.split('/').some((seg) => re.test(seg));
}

/** include 非空＝白名单（命中任一才扫）；exclude＝黑名单（命中任一即跳，恒赢）。 */
export function globAllows(rel: string, include: string[], exclude: string[]): boolean {
  if (include.length && !include.some((p) => globHit(p, rel))) return false;
  return !exclude.some((p) => globHit(p, rel));
}
