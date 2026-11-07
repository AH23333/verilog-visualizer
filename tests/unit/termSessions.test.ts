/**
 * UI 拉齐批 B70 闸：终端多会话台账（⛔ React/DOM——纯判据 node 直跑）——
 *  ① dedupTitle（⛔「终端 1/2」假名——占了就 #2/#3）；
 *  ② reconcileTabs（新id 追加＋旧题沿用＋exited 照标＋退场摘除〔⛔ 这里造墓碑〕）；
 *  ③ persistOf/restoreTabs（持久档形状＋窗口重载照贴标题＋app 重启全墓碑〔⛔ 自动复活〕）；
 *  ④ activeAfterClose（关活动＝贴第一颗活的；全灭＝null）＋confirmCloseText。
 */
import { describe, it, expect } from 'vitest';
import {
  dedupTitle, reconcileTabs, persistOf, restoreTabs, activeAfterClose, confirmCloseText,
  type TermTabMeta, type TermPersistShape,
} from '../../src/app/termSessions';

const tab = (over: Partial<TermTabMeta> = {}): TermTabMeta => ({ id: 1, title: 'proj', exited: false, ghost: false, ...over });

describe('B70 ①：dedupTitle', () => {
  it('空位＝原名；占链＝#2/#3 递进（⛔ 一排同名假区分）', () => {
    expect(dedupTitle('proj', new Set())).toBe('proj');
    expect(dedupTitle('proj', new Set(['proj']))).toBe('proj #2');
    expect(dedupTitle('proj', new Set(['proj', 'proj #2']))).toBe('proj #3');
  });
});

describe('B70 ②：reconcileTabs', () => {
  it('旧题沿用（OSC 改过的题不被兜底盖掉）＋新 id 追加 dedup 兜底', () => {
    const prev = [tab({ id: 1, title: 'Windows PowerShell' })];
    const out = reconcileTabs(prev, [{ id: 1, exited: false }, { id: 2, exited: false }], 'proj');
    expect(out).toEqual([
      { id: 1, title: 'Windows PowerShell', exited: false, ghost: false },
      { id: 2, title: 'proj', exited: false, ghost: false },
    ]);
  });
  it('同名新 id＝#2 兜底；exited 照标；退场的摘除（⛔ 留尸）', () => {
    const prev = [tab({ id: 1, title: 'proj' }), tab({ id: 3, title: 'x', exited: true })];
    const out = reconcileTabs(prev, [{ id: 1, exited: true }, { id: 2, exited: false }], 'proj');
    expect(out).toEqual([
      { id: 1, title: 'proj', exited: true, ghost: false },
      { id: 2, title: 'proj #2', exited: false, ghost: false },
    ]);
    expect(out.some((m) => m.id === 3)).toBe(false);
  });
});

describe('B70 ③：persistOf／restoreTabs', () => {
  it('持久档形状：order/titles 全量；活动位⛔ 存 exited 的 id；ghosts＝活的标题', () => {
    const tabs = [tab({ id: 1, title: 'a' }), tab({ id: 2, title: 'b', exited: true }), tab({ id: 3, title: 'c' })];
    expect(persistOf(tabs, 2)).toEqual({
      order: [1, 2, 3],
      titles: { '1': 'a', '2': 'b', '3': 'c' },
      active: 1,   // 2 已退出——退回第一颗活的（重开回来贴死 tab＝假脸）
      ghosts: ['a', 'c'],
    });
  });
  it('窗口重载＝名册在：持久标题照贴回来（⛔ 兜底名盖掉 OSC 题；tab 序随名册）', () => {
    const saved: TermPersistShape = { order: [1, 2], titles: { '1': 'PowerShell', '2': 'build' }, active: 2, ghosts: [] };
    const out = restoreTabs(saved, [{ id: 2, exited: false }, { id: 1, exited: true }], 'proj');
    expect(out).toEqual([
      { id: 2, title: 'build', exited: false, ghost: false },
      { id: 1, title: 'PowerShell', exited: true, ghost: false },
    ]);
  });
  it('app 重启＝名册空：ghosts 全墓碑（点击才重开——⛔ 自动复活）；没墓碑＝null（⛔ 空 tab 条）', () => {
    const saved: TermPersistShape = { order: [1], titles: { '1': 'build' }, active: 1, ghosts: ['build', 'build'] };
    const out = restoreTabs(saved, [], 'proj');
    expect(out).toEqual([
      { id: -1, title: 'build', exited: true, ghost: true },
      { id: -2, title: 'build #2', exited: true, ghost: true },
    ]);
    expect(restoreTabs({ order: [], titles: {}, active: null, ghosts: [] }, [], 'proj')).toBeNull();
  });
});

describe('B70 ④：activeAfterClose＋confirmCloseText', () => {
  it('关活动＝贴第一颗活的；全灭＝null；墓碑不算数', () => {
    const tabs = [tab({ id: 1, exited: true }), tab({ id: 2 }), tab({ id: 3, ghost: true, exited: true })];
    expect(activeAfterClose(tabs, 1)).toBe(2);
    expect(activeAfterClose([tab({ id: 1, exited: true })], 1)).toBeNull();
    // 剩下的只有墓碑＝null（⛔ 拿墓碑当活动位——点开是一颗死壳的假脸）
    expect(activeAfterClose([tab({ id: 1 }), tab({ id: 2, ghost: true, exited: true })], 1)).toBeNull();
  });
  it('确认句带标题（⛔ 无名氏弹窗）', () => {
    const s = confirmCloseText('build');
    expect(s).toContain('build');
    expect(s).toContain('杀掉');
  });
});
