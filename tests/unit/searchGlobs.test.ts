import { describe, it, expect } from 'vitest';
import { globToRegExp, globHit, globAllows } from '../../shared/searchGlobs';

/**
 * R456：`res.searchProject` 的 include/exclude 判据两壳同形。
 * 夹具形状对齐桌面 `src-tauri/src/search.rs::glob_to_regex/glob_hit/apply_globs`：
 * `**` 跨目录、`*` 不跨 `/`、`?` 单字符；模式含 `/` 走全路径支，不含走逐段支。
 */
describe('searchGlobs（res.searchProject 的 include/exclude）', () => {
  it('基础三形：* 不跨目录、** 跨目录、? 单字符', () => {
    expect(globToRegExp('*.v').test('top.v')).toBe(true);
    expect(globToRegExp('*.v').test('src/top.v')).toBe(false);
    expect(globToRegExp('src/**/*.v').test('src/a/b/top.v')).toBe(true);
    expect(globToRegExp('src/**/*.v').test('src/top.v')).toBe(true);   // **/ 吃零层
    expect(globToRegExp('a?.v').test('ab.v')).toBe(true);
    expect(globToRegExp('a?.v').test('abb.v')).toBe(false);
  });

  it('正则元字符按字面量：点开头档名不会被 . 通配吃掉', () => {
    expect(globToRegExp('.env').test('.env')).toBe(true);
    expect(globToRegExp('.env').test('Xenv')).toBe(false);
    expect(globToRegExp('a+b.v').test('a+b.v')).toBe(true);
    expect(globToRegExp('a+b.v').test('aaab.v')).toBe(false);
  });

  it('逐段支：不含 / 的模式对任意层的文件名生效（桌面 glob_hit 同形）', () => {
    expect(globHit('*.v', 'rtl/sub/top.v')).toBe(true);
    expect(globHit('*.v', 'rtl/sub/top.djs')).toBe(false);
    // 含 / 则只比全路径
    expect(globHit('rtl/*.v', 'rtl/sub/top.v')).toBe(false);
    expect(globHit('rtl/*.v', 'rtl/top.v')).toBe(true);
  });

  it('apply_globs 两向：include 白名单、exclude 恒赢、空集全收', () => {
    const rels = ['rtl/top.v', 'rtl/sub/alu.v', 'doc/readme.md', 'test/tb.v'];
    const pick = (inc: string[], exc: string[]) => rels.filter((r) => globAllows(r, inc, exc));
    expect(pick([], [])).toEqual(rels);
    expect(pick(['*.v'], [])).toEqual(['rtl/top.v', 'rtl/sub/alu.v', 'test/tb.v']);
    expect(pick([], ['test/**'])).toEqual(['rtl/top.v', 'rtl/sub/alu.v', 'doc/readme.md']);
    // exclude 恒赢：同一颗档既在 include 又在 exclude ⇒ 不进射程
    expect(pick(['**/*.v'], ['test/**'])).toEqual(['rtl/top.v', 'rtl/sub/alu.v']);
  });
});
