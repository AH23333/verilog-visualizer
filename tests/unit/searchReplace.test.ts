/**
 * UI 拉齐批 B69 闸：搜索/替换接上后端——
 *  ① buildJsRe（三开关真生效：regex 原样／非 regex 转义／wholeWord \b 包夹／大小写旗／非法 null）；
 *  ② replaceOne（锚定 ^$ 全段验〔⛔ 拿「含命中」当「这颗是」〕＋JS $ 展开＋漂移跳过）；
 *  ③ 撤销台账（一层快照——空批次⛔ 入账）；
 *  ④ 接线源码钉（替换区开合/预览/单换/全换/撤销/折叠/include-exclude＋桥签名＋会话形＋en 键）。
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  buildJsRe, replaceOne, pushReplaceUndo, hasReplaceUndo, peekReplaceUndo, setReplaceUndo,
  undoLastReplace, uncoveredReplaceCount, isBoundaryEngineMiss,
} from '../../src/app/searchReplace';

vi.mock('../../src/lib/host/desktop', () => ({ bridgeWriteTextFile: vi.fn(async () => ({})) }));
vi.mock('../../src/app/notice', () => ({ showNotice: vi.fn() }));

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

/* ── R497（wb37 §1.5）追记：撤销账覆盖面照实上屏 ──────────────────────────────────
 * 病：全换的撤销快照只建在 receipt.results（搜索展示列——帽折头）上；replaceInProject 回包的
 * 真实改动集合（files——FILES_LIST_CAP 200 折头）可能超出快照集合 ⇒ 大工程撤销后部分文件仍是
 * 替换后内容，通知却说「已撤销：N 个文件盖回」装全清。修：用回包真实 files 集合算差集
 * （uncoveredReplaceCount），进撤销账＋反馈/撤销通知照实分脸（完整修法＝宿主侧撤销，另案）。 */
describe('R497 wb37 §1：撤销账覆盖面（差集照实）', () => {
  it('uncoveredReplaceCount：差集颗数＋filesTruncated＝可能更多旗', () => {
    expect(uncoveredReplaceCount(['a.v', 'b.v'], ['a.v', 'b.v'], false)).toEqual({ uncovered: 0, possiblyMore: false });
    expect(uncoveredReplaceCount(['a.v', 'b.v', 'c.v'], ['a.v'], false)).toEqual({ uncovered: 2, possiblyMore: false });
    expect(uncoveredReplaceCount(['a.v'], ['a.v'], true)).toEqual({ uncovered: 0, possiblyMore: true });
  });
  it('undoLastReplace 对没进账的改动文件说破（⛔ 「已撤销」罩住它没罩住的范围）', async () => {
    setReplaceUndo(null);
    pushReplaceUndo({
      query: 'a', replacement: 'b', at: 1,
      entries: [{ path: 'x.v', before: 'old' }], uncovered: 3,
    });
    await undoLastReplace();
    const { showNotice } = await import('../../src/app/notice');
    const text = vi.mocked(showNotice).mock.calls.at(-1)![0] as string;
    expect(text, '盖回颗数照实').toContain('已撤销：1 个文件盖回');
    expect(text, '没进账的颗数说破').toContain('另有 3 个改动文件没进这批撤销账');
    setReplaceUndo(null);
  });
  it('SearchView 用回包真实 files 集合算差集进账＋反馈分脸（en 键在册）', () => {
    const sv = readFile('src/app/SearchView.tsx');
    expect(sv, '差集算子接线（回包真实改动集合 × 快照集合）').toContain('uncoveredReplaceCount(r.files.map((f) => f.file), entries.map((e) => e.path), r.filesTruncated)');
    expect(sv, '差集进撤销账').toContain('uncovered: miss.uncovered');
    const en = readFile('src/i18n/en.ts');
    for (const k of [
      '已在 {m} 个文件替换 {n} 处；撤销账只罩住已快照的文件，另有 {u} 个改动文件没进账（各文件的写前快照仍在，可逐档从「上一版」退回）。',
      '另有 {n} 个改动文件没进这批撤销账（快照到的都盖回了——没快照的请走各文件「上一版」留档退）。',
    ]) {
      expect(en.includes(`'${k}':`), `en.ts 键在册：${k}`).toBe(true);
    }
  });
});

/* ── R500（wb37 §2.1/§2.2）追记：词边界引擎差异上屏＋撤销重试收敛 ──────────────────
 * §2.1 病：wholeWord 下全换（Rust——\b Unicode 感知）能命中、单换验证（JS——\b 按 ASCII 词
 * 字符）拒 ⇒ UI 只有「内容对不上（扫描后动过）」一句＝拿错病因糊人。修：归因算子
 * isBoundaryEngineMiss 分脸——真对不上 vs 引擎差异（后者指路「全部替换」）。
 * §2.2 病：撤销盖回持续失败时每次重试都念同一句、无收敛。修：连续失败计数——第 2 次起
 * 换句（计数＋「上一版」逃生路）；新批入账重计。 */
describe('R500 wb37 §2.1：单换验证失败的归因分脸', () => {
  it('isBoundaryEngineMiss：CJK 检索词＋wholeWord——JS \\b 不认 CJK 词字符（探不过）、原样正则能过 ⇒ 引擎差异', () => {
    // Rust（全换宿主）\b Unicode 感知：「漢」两侧是词边界 ⇒ 宿主命中它；
    // JS \b 按 ASCII 词字符：「漢」非词字符 ⇒ \b(?:漢)\b 锚定整段探不过。
    expect(isBoundaryEngineMiss('a 漢。 b', 1, 3, 1, { ...T, wholeWord: true }, '漢')).toBe(true);
  });
  it('真对不上（原样也验不出）／正常 ASCII 命中（包装探得过）／wholeWord 关 ⇒ 都不是引擎差异', () => {
    expect(isBoundaryEngineMiss('a zzz b', 1, 3, 3, { ...T, wholeWord: true }, 'abc')).toBe(false);
    expect(isBoundaryEngineMiss('a abc b', 1, 3, 3, { ...T, wholeWord: true }, 'abc')).toBe(false);
    expect(isBoundaryEngineMiss('a abc b', 1, 3, 3, T, 'abc')).toBe(false);
  });
  it('SearchView 按归因分脸：引擎差异那颗指路「全部替换」（en 键在册）', () => {
    const sv = readFile('src/app/SearchView.tsx');
    expect(sv, '归因算子接线').toContain('isBoundaryEngineMiss(before, h.line, h.col, h.len, session.opts, session.query)');
    expect(sv, '引擎差异分支有自己的那句').toContain('那颗是词边界引擎差异（JS 与 Rust 对词边界的定义不同）——请用「全部替换」');
    const en = readFile('src/i18n/en.ts');
    expect(en.includes('那颗是词边界引擎差异（JS 与 Rust 对词边界的定义不同）——请用「全部替换」。'), 'en.ts 键在册').toBe(true);
  });
});

describe('R500 wb37 §2.2：撤销重试收敛（重复失败不再复读同一句）', () => {
  it('连续失败计次换句：第 1 次照旧（可重试）；第 2 次起带计数＋「上一版」逃生路；新批重计', async () => {
    const { bridgeWriteTextFile } = await import('../../src/lib/host/desktop');
    vi.mocked(bridgeWriteTextFile).mockRejectedValue(new Error('file locked') as never);
    const { showNotice } = await import('../../src/app/notice');
    setReplaceUndo(null);
    pushReplaceUndo({ query: 'a', replacement: 'b', at: 1, entries: [{ path: 'x.v', before: 'old' }] });
    await undoLastReplace();
    let text = vi.mocked(showNotice).mock.calls.at(-1)![0] as string;
    expect(text, '第 1 次失败＝旧句（重试指引）').toContain('留在撤销账里可重试');
    expect(text, '第 1 次 ⛔ 提前收敛').not.toContain('已连续失败');
    await undoLastReplace();
    text = vi.mocked(showNotice).mock.calls.at(-1)![0] as string;
    expect(text, '第 2 次失败＝计数句').toContain('已连续失败 2 次');
    expect(text, '逃生路在场').toContain('「上一版」');
    pushReplaceUndo({ query: 'a', replacement: 'b', at: 2, entries: [{ path: 'x.v', before: 'old' }] });   // 新批重计
    await undoLastReplace();
    text = vi.mocked(showNotice).mock.calls.at(-1)![0] as string;
    expect(text, '新批第 1 次＝旧句（计数已重置）').toContain('留在撤销账里可重试');
    setReplaceUndo(null);
    vi.mocked(bridgeWriteTextFile).mockReset().mockImplementation(async () => ({ path: 'x.v', bytes: 3, created: false, replacedBytes: 3, snapshot: null }));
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
