/**
 * UI 拉齐批 B69 闸：搜索/替换接上后端——
 *  ① buildJsRe（三开关真生效：regex 原样／非 regex 转义／wholeWord \b 包夹／大小写旗／非法 null）；
 *  ② replaceOne（锚定 ^$ 全段验〔⛔ 拿「含命中」当「这颗是」〕＋JS $ 展开＋漂移跳过）；
 *  ③ 撤销台账（一层快照——空批次⛔ 入账）；
 *  ④ 接线源码钉（替换区开合/预览/单换/全换/撤销/折叠/include-exclude＋桥签名＋会话形＋en 键）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  buildJsRe, replaceOne, pushReplaceUndo, hasReplaceUndo, peekReplaceUndo, setReplaceUndo,
} from '../../src/app/searchReplace';

const T = { caseSensitive: false, regex: false, wholeWord: false };

describe('B69 ①：buildJsRe（三开关真生效——⛔ 只变 UI 颜色）', () => {
  it('非 regex＝元字符全转义（点号按字面）；regex＝原样', () => {
    const a = buildJsRe('a.b', { ...T });
    expect(a).not.toBeNull();
    expect(a!.test('a.b')).toBe(true);
    expect(a!.test('axb')).toBe(false);
    const b = buildJsRe('a.b', { ...T, regex: true });
    expect(b!.test('axb')).toBe(true);
  });
  it('wholeWord＝\b 包夹；大小写＝i 旗随档', () => {
    // ⚠ 每条断言独立实例（'g' 旗的 test 有 lastIndex 账——连续 test 会把「真不命中」演成「接着上次找不命中」）
    expect(buildJsRe('foo', { ...T, wholeWord: true })!.test('foo bar')).toBe(true);
    expect(buildJsRe('foo', { ...T, wholeWord: true })!.test('xfoo')).toBe(false);
    expect(buildJsRe('foo', { ...T, wholeWord: true })!.test('foobar')).toBe(false);
    const ci = buildJsRe('Foo', { ...T, caseSensitive: true });
    expect(ci!.test('Foo')).toBe(true);
    expect(buildJsRe('Foo', { ...T, caseSensitive: true })!.test('foo')).toBe(false);
    expect(buildJsRe('Foo', { ...T })!.test('foo')).toBe(true);
  });
  it('非法 regex＝null（照实念——⛔ 静默落「按字面搜」）', () => {
    expect(buildJsRe('(bad', { ...T, regex: true })).toBeNull();
  });
});

describe('B69 ②：replaceOne（先验证再落笔——漂移照实跳过）', () => {
  it('锚定命中位整段换（同行的另一处⛔ 动）', () => {
    const re = buildJsRe('bar', T)!;
    expect(replaceOne('foo bar foo', 1, 5, 3, 'baz', re)).toBe('foo baz foo');
    expect(replaceOne('bar foo bar', 1, 9, 3, 'baz', re)).toBe('bar foo baz');
  });
  it('regex 捕获组的 $ 展开（$2$1——与宿主同词表）', () => {
    const re = buildJsRe('(f)(oo)', { ...T, regex: true })!;
    expect(replaceOne('foo x', 1, 1, 3, '$2$1', re)).toBe('oof x');
  });
  it('漂移照实跳过（内容对不上／行没了／越界——⛔ 错位硬替换）', () => {
    const re = buildJsRe('bar', T)!;
    expect(replaceOne('foo zap foo', 1, 5, 3, 'baz', re)).toBeNull();
    expect(replaceOne('foo bar', 9, 5, 3, 'baz', re)).toBeNull();
    expect(replaceOne('foo bar', 1, 6, 9, 'baz', re)).toBeNull();
  });
  it('大小写档随开关（cs 开＝不匹配大小写漂移位）', () => {
    expect(replaceOne('foo BAR', 1, 5, 3, 'x', buildJsRe('bar', T)!)).toBe('foo x');
    expect(replaceOne('foo BAR', 1, 5, 3, 'x', buildJsRe('bar', { ...T, caseSensitive: true })!)).toBeNull();
  });
});

describe('B69 ③：撤销台账（一层快照——空批次⛔ 入账）', () => {
  it('空 entries 不入账；有账可查；清账复位', () => {
    setReplaceUndo(null);
    pushReplaceUndo({ query: 'a', replacement: 'b', at: 0, entries: [] });
    expect(hasReplaceUndo()).toBe(false);
    pushReplaceUndo({ query: 'a', replacement: 'b', at: 1, entries: [{ path: 'x.v', before: 'old' }] });
    expect(hasReplaceUndo()).toBe(true);
    expect(peekReplaceUndo()?.entries).toHaveLength(1);
    setReplaceUndo(null);
    expect(hasReplaceUndo()).toBe(false);
  });
});

describe('B69 ④：接线源码钉', () => {
  it('替换区开合＋替换框＋全换钮（闸错位＝禁用）', () => {
    const sv = readFile('src/app/SearchView.tsx');
    expect(sv).toContain('data-workbench-search-replace-toggle');
    expect(sv).toContain('data-workbench-search-replace-input');
    expect(sv).toContain('data-workbench-replace-preview');
    expect(sv).toContain('disabled={!ready || session.replaceBusy || preview === null || preview.spots === 0}');
    expect(sv).toContain('data-workbench-replace-stale');
  });
  it('单换/全换/撤销走各自主人（⛔ 第二条写链）＋换完/撤销完重搜', () => {
    const sv = readFile('src/app/SearchView.tsx');
    expect(sv).toContain('const out = replaceOne(before, h.line, h.col, h.len, session.replaceText, re);');
    expect(sv).toContain('await bridgeWriteTextFile(file, out, true);');
    expect(sv).toContain('pushReplaceUndo({ query: session.query, replacement: session.replaceText, at: Date.now(), entries: [{ path: file, before }] });');
    expect(sv).toContain('await bridgeReplaceInProject(session.query, session.replaceText, {');
    expect(sv).toContain('await undoLastReplace();');
    // 三处替换流各带重搜（单换/全换/撤销——⛔ 本地改账装新鲜）
    expect(sv).toContain('run(session.query, session.opts);   // 换完重搜（结果照实刷新——剩几颗是几颗，⛔ 本地改账装新鲜）');
    expect(sv).toContain("      run(session.query, session.opts);\n    } catch (e) {");
    expect(sv).toContain('run(session.query, session.opts);   // 盖回后重搜（账照实回到替换前）');
  });
  it('文件组折叠＋include/exclude 输入（开枪递 globs）', () => {
    const sv = readFile('src/app/SearchView.tsx');
    expect(sv).toContain('data-workbench-search-fold');
    expect(sv).toContain('onClick={() => toggleFile(g.file)}');
    expect(sv).toContain('data-workbench-search-include');
    expect(sv).toContain('data-workbench-search-exclude');
    expect(sv).toContain('bridgeSearchInProject(query, { ...opts, include: parseGlobs(session.include), exclude: parseGlobs(session.exclude) })');
  });
  it('桥签名（可选键缺省不交⛔ 编形状）＋会话形＋en 键', () => {
    const dt = readFile('src/lib/host/desktop.ts');
    expect(dt).toContain('wholeWord: boolean; include?: string[]; exclude?: string[] }');
    expect(dt).toContain("...(opts.include !== undefined ? { include: opts.include } : {})");
    const sv = readFile('src/app/SearchView.tsx');
    for (const k of ['runStamp', 'replaceOpen', 'replaceText', 'collapsed', 'replaceBusy', 'replaceNote', 'include', 'exclude']) {
      expect(sv.includes(k), `会话形有 ${k}`).toBe(true);
    }
    const en = readFile('src/i18n/en.ts');
    for (const k of ['替换为', '全部替换', '将替换 {n} 处，涉及 {m} 个文件', '查询或开关已改——先重新搜索，再按它替换。', '撤销', '包含的文件（glob，逗号分隔）', '排除的文件（glob，逗号分隔）', '替换这一处', '已在 {m} 个文件替换 {n} 处（可撤销）。']) {
      expect(en.includes(`'${k}':`), `en.ts 键在册：${k}`).toBe(true);
    }
  });
});

function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}
