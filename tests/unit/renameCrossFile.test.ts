/**
 * UI 拉齐批 B65 闸：跨文件改名确认清单——
 *  ① 命中判级（declaration＝定义位／instantiation＝行首例化形〔词在模块册〕／reference＝拿不准默认不勾）；
 *  ② 采集（B49 同颗扫＋上下文三行＋confident 旗——注释/字符串里的同名⛔ 进账）；
 *  ③ 执行核（applySpots 逐点复核＋倒序应用——扫后漂移照实跳过，⛔ 错位硬替换）；
 *  ④ 会话台账（默认勾 confident／逐勾/全选/关窗复位——⛔ React state 第二颗真源）；
 *  ⑤ 撤销台账（一层快照——空批次⛔ 入账）；
 *  ⑥ 接线源码钉（壳三处＋命令注册两处＋en 键增减）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  classifyHitLine, collectHitsInText, applySpots,
  openRenameReview, getRenameReview, subscribeRenameReview,
  setHitChecked, setAllHitsChecked, closeRenameReview,
  pushRenameUndo, hasRenameUndo, setRenameUndo,
} from '../../src/app/renameCrossFile';

describe('B65 ①：命中判级（精度优先——拿不准落 reference）', () => {
  it('声明行＝declaration（与模块册无关——行自己就是证据）', () => {
    expect(classifyHitLine('module uart_tx (', 'uart_tx', 8, true)).toBe('declaration');
    expect(classifyHitLine('  macromodule uart_tx (', 'uart_tx', 15, false)).toBe('declaration');
  });
  it('行首例化形＝instantiation（词在册・命中点正是行首词・可带 #(...)）', () => {
    expect(classifyHitLine('uart_tx u_tx0 (', 'uart_tx', 1, true)).toBe('instantiation');
    expect(classifyHitLine('  uart_tx #(.WIDTH(8)) u_tx0 (', 'uart_tx', 3, true)).toBe('instantiation');
  });
  it('拿不准全落 reference：非行首命中／词不在册／光秃词行', () => {
    expect(classifyHitLine('assign y = uart_tx;', 'uart_tx', 12, true)).toBe('reference');
    expect(classifyHitLine('uart_tx u0 (', 'uart_tx', 1, false)).toBe('reference');   // 信号级改名＝跨文件全拿不准
    expect(classifyHitLine('.uart_tx (uart_tx)', 'uart_tx', 2, true)).toBe('reference');
  });
});

describe('B65 ②：采集（上下文三行＋confident 旗）', () => {
  const text = [
    'module uart_tx (',     // L1
    '  input clk',          // L2
    ');',                   // L3
    'endmodule',            // L4
    '',                     // L5
    'uart_tx u0 (',         // L6
    '  .clk(clk)',          // L7
    ');',                   // L8
    '// uart_tx 注释里的不算', // L9
    'assign s = "uart_tx";', // L10
    'wire uart_tx2;',       // L11
    'assign t = uart_tx;',  // L12
  ].join('\n');
  const hits = collectHitsInText('rtl/top.v', text, 'uart_tx', true);
  it('三处命中（注释/字符串/uart_tx2 词界外全军覆没）＋判级照实', () => {
    expect(hits).toHaveLength(3);
    expect(hits.map((h) => [h.line, h.column, h.why, h.confident])).toEqual([
      [1, 8, 'declaration', true],
      [6, 1, 'instantiation', true],
      [12, 12, 'reference', false],
    ]);
  });
  it('上下文三行照实（首行无 before＝空串）', () => {
    expect(hits[0].before).toBe('');
    expect(hits[0].text).toBe('module uart_tx (');
    expect(hits[0].after).toBe('  input clk');
    expect(hits[2].before).toBe('wire uart_tx2;');
    expect(hits.every((h) => h.path === 'rtl/top.v')).toBe(true);
  });
});

describe('B65 ③：执行核（逐点复核＋倒序应用）', () => {
  it('同列多点倒序应用不漂（前面的替换推不动后面的坐标）', () => {
    const out = applySpots('foo + foo\nbar foo\nfoo_bar foo', 'foo', 'baz', [
      { line: 1, column: 1 }, { line: 1, column: 7 },
      { line: 2, column: 5 },
      { line: 3, column: 9 },
    ]);
    expect(out.text).toBe('baz + baz\nbar baz\nfoo_bar baz');
    expect(out.applied).toBe(4);
    expect(out.skipped).toEqual([]);
  });
  it('扫后漂移照实跳过（原文不符／词界漂了／行没了——⛔ 错位硬替换）', () => {
    const out = applySpots('zap + foo\nfoobar', 'foo', 'baz', [
      { line: 1, column: 1 },   // 原文 zap ≠ foo → 跳
      { line: 1, column: 7 },   // 原样 → 换
      { line: 2, column: 1 },   // 右界 b＝标识符字符 → 跳
      { line: 9, column: 1 },   // 行没了 → 跳
    ]);
    expect(out.text).toBe('zap + baz\nfoobar');
    expect(out.applied).toBe(1);
    expect(out.skipped).toEqual([
      { line: 9, column: 1 }, { line: 2, column: 1 }, { line: 1, column: 1 },   // 倒序巡查的出账序（行号降序）
    ]);
  });
});

describe('B65 ④：会话台账（默认勾 confident／逐勾/全选/关窗复位）', () => {
  const twoHits = [
    { path: 'a.v', line: 1, column: 8, before: '', text: 'module foo (', after: '', confident: true, why: 'declaration' as const },
    { path: 'b.v', line: 3, column: 10, before: '', text: 'assign x = foo;', after: '', confident: false, why: 'reference' as const },
  ];
  it('开窗＝默认只勾 confident（拿不准的默认不勾）＋订阅放枪', () => {
    let ticks = 0;
    const off = subscribeRenameReview(() => { ticks += 1; });
    openRenameReview({ word: 'foo', newName: 'bar', currentApplied: 2, hits: twoHits, unreadable: 0 });
    const s = getRenameReview();
    expect(s.phase).toBe('open');
    expect([...s.checked]).toEqual([0]);
    expect(ticks).toBeGreaterThan(0);
    off();
  });
  it('逐勾／全选／全不选；关窗复位（重开不带上批勾选）', () => {
    openRenameReview({ word: 'foo', newName: 'bar', currentApplied: 2, hits: twoHits, unreadable: 0 });
    setHitChecked(1, true);
    expect(getRenameReview().checked.size).toBe(2);
    setAllHitsChecked(false);
    expect(getRenameReview().checked.size).toBe(0);
    setAllHitsChecked(true);
    expect(getRenameReview().checked.size).toBe(2);
    closeRenameReview();
    expect(getRenameReview().phase).toBe('closed');
    expect(getRenameReview().session).toBeNull();
    openRenameReview({ word: 'foo', newName: 'bar', currentApplied: 2, hits: twoHits, unreadable: 0 });
    expect([...getRenameReview().checked]).toEqual([0]);   // 复位回默认勾
    closeRenameReview();
  });
});

describe('B65 ⑤：撤销台账（一层快照——空批次⛔ 入账）', () => {
  it('空 entries 不入账；有账可查；清账复位', () => {
    setRenameUndo(null);
    pushRenameUndo({ word: 'a', newName: 'b', at: 0, entries: [] });
    expect(hasRenameUndo()).toBe(false);
    pushRenameUndo({ word: 'a', newName: 'b', at: 0, entries: [{ path: 'x.v', before: 'module a (' }] });
    expect(hasRenameUndo()).toBe(true);
    setRenameUndo(null);
    expect(hasRenameUndo()).toBe(false);
  });
});

describe('B65 ⑥：接线源码钉', () => {
  it('壳三处：采集开窗＋浮层挂载＋ctx 撤销臂', () => {
    const sh = readFile('src/app/IdeShell.tsx');
    expect(sh).toContain('collectCrossFileHits(w.word, cur, wordIsModule)');
    expect(sh).toContain('openRenameReview({ word: w.word, newName');
    expect(sh).toContain('<RenameReview />');
    expect(sh).toContain('undoCrossFileRename: () => { void undoLastCrossFileRename(); }');
    // B61 notice 链随批退役（⛔ 报完就结束＝把活推给用户）
    expect(sh.includes('另有 {f} 个文件 {m} 处同名出现')).toBe(false);
  });
  it('命令注册两处（名册＋ctx 接口）＋浮层真订阅模块台账', () => {
    const defs = readFile('src/app/commands/definitions.ts');
    expect(defs).toContain("id: 'workbench.undoCrossFileRename'");
    expect(defs).toContain('ctx.undoCrossFileRename()');
    const reg = readFile('src/app/commands/registry.ts');
    expect(reg).toContain('undoCrossFileRename(): void;');
    const rv = readFile('src/app/RenameReview.tsx');
    expect(rv).toContain('useSyncExternalStore(subscribeRenameReview, getRenameReview)');
    expect(rv).toContain('data-workbench-rename-execute');
    expect(rv).toContain('data-workbench-rename-undo');
  });
  it('en 键在册（新增族）；B61 notice 键随批退役', () => {
    const en = readFile('src/i18n/en.ts');
    for (const k of [
      '跨文件改名：{word} → {name}', '{h} 处命中 · {f} 个文件（拿不准的默认没勾）',
      '拿不准', '模块声明', '例化', '同名出现', '全不选', '执行（{n}）',
      '撤销上次跨文件改名', '没有可撤销的跨文件改名。',
      '已执行：{f} 个文件 {n} 处', '{n} 处因扫描后内容动过被跳过', '{f} 个文件写失败',
      '已撤销：{f} 个文件盖回改名前的内容', '{f} 个文件盖回失败（留在撤销账里可重试）',
    ]) {
      expect(en.includes(`'${k}':`), `en.ts 键在册：${k}`).toBe(true);
    }
    expect(en.includes('另有 {f} 个文件 {m} 处同名出现')).toBe(false);
  });
});

function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}
