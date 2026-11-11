/**
 * UI 拉齐批 B78 闸：命令面板增强——
 *  ① paletteMru 台账（读账/去重前移/帽裁尾/温和加分——⛔ 编历史）；
 *  ② 「>命令」手势解析（'>' 光杆全列/'>>' 乱写 null/首字符互斥）；
 *  ③ runCommand 记账钉（三路执行唯一收口——用过即记，未命中/未启用 ⛔ 记）＋toPaletteItems 烘权重；
 *  ④ 面板接线钉（'>' 手势在册＋默认三类混排〔文件→命令→当前文件符号组序〕＋占位符新手势语）＋en 键。
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { readCmdMru, bumpCmdMru, cmdMruWeight } from '../../src/app/paletteMru';
import { parseCommandQuery } from '../../src/app/quickOpen';
import {
  registerCommands, resetCommandsForTest, runCommand, getCommand,
} from '../../src/app/commands/registry';
import { toPaletteItems } from '../../src/app/commands';
import type { CommandContext } from '../../src/app/commands';

/** localStorage 桩（node 无真身——台账读写要真走一遍）。 */
const store = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => { store.set(k, v); },
  removeItem: (k: string) => { store.delete(k); },
  clear: () => store.clear(),
  key: () => null,
  get length() { return store.size; },
};

beforeEach(() => { store.clear(); resetCommandsForTest(); });

/** 最小 ctx（toPaletteItems/runCommand 的类型面——臂全空）。 */
const CTX = {} as CommandContext;

describe('B78 ①：paletteMru 台账', () => {
  it('空账＝[]；记账去重前移；帽 12 裁尾（最旧掉队）', () => {
    expect(readCmdMru()).toEqual([]);
    bumpCmdMru('a'); bumpCmdMru('b'); bumpCmdMru('a');
    expect(readCmdMru()).toEqual(['a', 'b']);
    for (let i = 0; i < 15; i++) bumpCmdMru(`c${i}`);
    const mru = readCmdMru();
    expect(mru.length).toBe(12);
    expect(mru[0]).toBe('c14');
    expect(mru).not.toContain('c0');
  });
  it('坏档＝空账照实（⛔ 编历史）', () => {
    store.set('vvh.palette.cmdMru', '{"not":"array"}');
    expect(readCmdMru()).toEqual([]);
    store.set('vvh.palette.cmdMru', '[[[');
    expect(readCmdMru()).toEqual([]);
  });
  it('温和加分：名次 0→+3 递减，3 外＝0（⛔ 让最近掀翻真匹配）', () => {
    const list = ['a', 'b', 'c', 'd'];
    expect(cmdMruWeight('a', list)).toBe(3);
    expect(cmdMruWeight('c', list)).toBe(1);
    expect(cmdMruWeight('d', list)).toBe(0);
    expect(cmdMruWeight('x', list)).toBe(0);
  });
});

describe('B78 ②：「>命令」手势解析', () => {
  it('">名" → 过滤串；">" 光杆＝全列；">>" 乱写＝null；非首字符＝null', () => {
    expect(parseCommandQuery('>保存')).toEqual({ kind: 'command', query: '保存' });
    expect(parseCommandQuery('>')).toEqual({ kind: 'command', query: '' });
    expect(parseCommandQuery('>>x')).toBeNull();
    expect(parseCommandQuery('x>y')).toBeNull();
    expect(parseCommandQuery('')).toBeNull();
    expect(parseCommandQuery('@sym')).toBeNull();
    expect(parseCommandQuery('#ws')).toBeNull();
  });
});

describe('B78 ③：runCommand 记账＋toPaletteItems 烘权重', () => {
  it('用过即记（未注册/未启用 ⛔ 记）；投影带 MRU 权重', () => {
    registerCommands([
      { id: 'a.one', title: () => '一', category: () => '测试', run: () => { /* no-op */ } },
      { id: 'a.two', title: () => '二', category: () => '测试', run: () => { /* no-op */ } },
      { id: 'a.three', title: () => '三', category: () => '测试', run: () => { /* no-op */ } },
    ]);
    expect(runCommand('a.two', CTX)).toBe(true);
    expect(runCommand('a.one', CTX)).toBe(true);
    expect(readCmdMru()).toEqual(['a.one', 'a.two']);
    expect(runCommand('a.gone', CTX), '未注册 ⛔ 记账').toBe(false);
    expect(readCmdMru()).toEqual(['a.one', 'a.two']);
    const items = toPaletteItems(CTX, 'win32');
    const w = Object.fromEntries(items.map((it) => [it.id, it.weight]));
    expect(w['a.one']).toBe(3);
    expect(w['a.two']).toBe(2);
    expect(w['a.three']).toBe(0);
    // 空查询＝MRU 序（rank 的空查询支吃 weight 降序——投影数据的真用途）
    expect(getCommand('a.one')).toBeTruthy();
  });
});

describe('B78 ④：面板接线钉', () => {
  it('「>」手势在册（files 模专属＋光杆全列）', () => {
    const pal = readFile('src/app/CommandPalette.tsx');
    expect(pal).toContain('parseCommandQuery(settled)');
    expect(pal).toContain('rankQuickOpenItemsDetailed(props.commands, cmdQuery.query, QUICKOPEN_RENDER_CAP)');
    expect(pal).toContain('cmdItems ?? unified');
  });
  it('默认三类混排（文件→命令→当前文件符号；工程符号走 # 不混）', () => {
    const pal = readFile('src/app/CommandPalette.tsx');
    const seg = pal.slice(pal.indexOf('const unified'), pal.indexOf('groupPaletteItems(wsItems'));
    expect(seg).toContain('rankQuickOpenItemsDetailed(props.files, settled, QUICKOPEN_RENDER_CAP)');
    expect(seg).toContain('rankQuickOpenItemsDetailed(props.commands, settled, QUICKOPEN_RENDER_CAP)');
    expect(seg).toContain('outlineRowsMemo(doc.path, doc.version, doc.text)');
    expect(seg).toContain("group: t('当前文件符号')");
    expect(seg.indexOf('props.files')).toBeLessThan(seg.indexOf('props.commands'));
    expect(seg.indexOf('props.commands')).toBeLessThan(seg.indexOf('outlineRowsMemo'));
    expect(pal).toContain("placeholder={props.mode === 'files' ? t('按名称转到文件…（> 命令 · @ 符号 · # 工程符号 · :行号）')");
  });
  it('「@」当前文件符号与「#」工程符号手势在册（父会话第四件——确认能用）', () => {
    const pal = readFile('src/app/CommandPalette.tsx');
    expect(pal).toContain('parseSymbolQuery(settled)');
    expect(pal).toContain('parseWorkspaceSymbolQuery(settled)');
    expect(pal).toContain("group: t('工程符号')");
  });
  it('i18n 键在册', () => {
    const en = readFile('src/i18n/en.ts');
    expect(en).toContain('按名称转到文件…（> 命令 · @ 符号 · # 工程符号 · :行号）');
  });
});

function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}
