/**
 * UI 拉齐批 B58 闸：同名 tab 目录消歧（VS Code「基名 — 目录」）——
 *  ① computeTabBases 算子（唯一＝裸基名／撞名两目录＝最短后缀／深层二段／同文件分栏格落裸名
 *    〔⛔ 编段〕／三根混一名＝有段的才挂后缀）；
 *  ② 台账（setTabBases 同值早退⛔ 空转通知／tabBaseFor 回落／订阅退订）；
 *  ③ 接线钉（IdeShell 布局拍＋改名补枪／SourcePanel 订阅现读〔标题主人单颗⛔ 第二写手〕／
 *    canvas 改名链基名补漏）。
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  computeTabBases, setTabBases, tabBaseFor, subscribeTabBases, resetTabBasesForTest,
} from '../../src/app/tabLabels';

const REPO = join(__dirname, '..', '..');
const readFile = (rel: string) => readFileSync(join(REPO, rel), 'utf8');

beforeEach(() => resetTabBasesForTest());

describe('B58 ①：computeTabBases 算子', () => {
  it('无撞名＝全裸基名', () => {
    expect(computeTabBases([
      { id: 'src:a.v', path: 'a.v' }, { id: 'src:b.v', path: 'rtl/b.v' },
    ])).toEqual({ 'src:a.v': 'a.v', 'src:b.v': 'b.v' });
  });
  it('撞名＝最短可区分父目录后缀（rtl/legacy 一段即分）', () => {
    expect(computeTabBases([
      { id: 'src:rtl/uart_tx.v', path: 'rtl/uart_tx.v' },
      { id: 'src:legacy/uart_tx.v', path: 'legacy/uart_tx.v' },
    ])).toEqual({
      'src:rtl/uart_tx.v': 'uart_tx.v — rtl',
      'src:legacy/uart_tx.v': 'uart_tx.v — legacy',
    });
  });
  it('一段分不清＝加深到可分（a/rtl 对 b/rtl）＋同一文件分栏格落裸名（⛔ 编段）', () => {
    const out = computeTabBases([
      { id: 'src:a/rtl/u.v', path: 'a/rtl/u.v' },
      { id: 'src:b/rtl/u.v', path: 'b/rtl/u.v' },
      { id: 'src:top.v', path: 'top.v' },
      { id: 'src:top.v#2', path: 'top.v' },   // 同一文件的分栏格
    ]);
    expect(out['src:a/rtl/u.v']).toBe('u.v — a/rtl');
    expect(out['src:b/rtl/u.v']).toBe('u.v — b/rtl');
    expect(out['src:top.v']).toBe('top.v');        // 全链一样＝裸名
    expect(out['src:top.v#2']).toBe('top.v');
  });
  it('根下文件无父段＝裸名（同组它有段的照挂）', () => {
    expect(computeTabBases([
      { id: 'src:u.v', path: 'u.v' }, { id: 'src:rtl/u.v', path: 'rtl/u.v' },
    ])).toEqual({ 'src:u.v': 'u.v', 'src:rtl/u.v': 'u.v — rtl' });
  });
});

describe('B58 ②：台账', () => {
  it('同值早退（⛔ 空转通知）＋tabBaseFor 无账回落＋退订止听', () => {
    let ticks = 0;
    const off = subscribeTabBases(() => { ticks += 1; });
    setTabBases({ 'src:a': 'a.v' });
    expect(ticks).toBe(1);
    setTabBases({ 'src:a': 'a.v' });   // 同值＝不吵
    expect(ticks).toBe(1);
    setTabBases({ 'src:a': 'a.v — rtl' });
    expect(ticks).toBe(2);
    expect(tabBaseFor('src:a', 'a.v')).toBe('a.v — rtl');
    expect(tabBaseFor('src:ghost', 'g.v')).toBe('g.v');
    setTabBases({});
    expect(ticks).toBe(3);   // 清账是变＝通知
    off();
    setTabBases({ 'src:x': 'x.v' });
    expect(ticks).toBe(3);   // 退订后⛔ 再吵
  });
});

describe('B58 ③：接线钉', () => {
  const shell = readFile('src/app/IdeShell.tsx');
  it('IdeShell：布局拍＋改名补枪双驱动（updateParameters ⛔ 布局事件——消歧账不等人）', () => {
    expect(shell).toContain('setTabBases(computeTabBases(entries));');
    expect(shell).toContain("p.id.startsWith('src:') && typeof params?.path === 'string'");
    expect(shell).toContain("p.id === 'doc' && typeof params?.path === 'string'");
    expect(shell).toContain("p.id === 'canvas' && typeof params?.src === 'string' && params.src");
    expect(shell).toContain('api.onDidLayoutChange(() => syncTabBases())');
    expect(shell).toContain('syncTabBases();   // B58：改名拍补枪');
  });
  it('SourcePanel：订阅现读（标题主人单颗⛔ 第二写手）＋retarget 同口径', () => {
    expect(shell).toContain('useEffect(() => subscribeTabBases(() => {');
    expect(shell).toContain('baseTitleRef.current = tabBaseFor(props.api.id, baseOf(pathRef.current));');
    expect(shell).toContain('baseTitleRef.current = tabBaseFor(props.api.id, baseOf(path));');
    expect(shell, 'canvas 改名链基名补漏（B56 留的全路径尾巴）').toContain('panel.api.setTitle(baseOf(next));');
  });
});
