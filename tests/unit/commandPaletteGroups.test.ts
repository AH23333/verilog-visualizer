/**
 * R421 测试面补齐：命令面板的分组聚合（组序＝首现序、同名并一颗、组内保输入序）。
 * 过滤本身归 cmdk（⛔ 手搓键盘状态机——见文件头注），分组是这颗文件唯一的自有逻辑；
 * 此前只有 r91 活闸摸过屏、ideShell.test.ts R381 摸过源码文本——聚合语义从未被行为级钉过。
 * 产品侧改动＝把组件体里的聚合循环原样提成模块级 `groupPaletteItems`（逐字不变）；
 * cmdk mock 成哑组件——本文件⛔ 起 DOM，只测纯函数。
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('cmdk', () => ({
  Command: { Dialog: () => null, Input: () => null, List: () => null, Empty: () => null, Group: () => null, Item: () => null },
}));

import { groupPaletteItems, truncationNote, type PaletteItem } from '../../src/app/CommandPalette';

const item = (id: string, group: string): PaletteItem => ({ id, group, title: `T-${id}`, run: () => {} });

describe('groupPaletteItems：cmdk Group 的聚合前置（VS Code 分组观感的主人）', () => {
  it('①空清单＝空组（⛔ 抛・⛔ 造一颗空 Group）', () => {
    expect(groupPaletteItems([])).toEqual([]);
  });

  it('②单组全收：一颗 Group、组内保输入序', () => {
    const items = [item('a', '文件'), item('b', '文件'), item('c', '文件')];
    const groups = groupPaletteItems(items);
    expect(groups).toHaveLength(1);
    expect(groups[0]!.name).toBe('文件');
    expect(groups[0]!.items.map((i) => i.id)).toEqual(['a', 'b', 'c']);
  });

  it('③组序＝首现序（非字母序）：B 先出现 B 组就排前', () => {
    const groups = groupPaletteItems([item('x', 'B'), item('y', 'A'), item('z', 'B')]);
    expect(groups.map((g) => g.name)).toEqual(['B', 'A']);
  });

  it('④同名组并一颗：散在三处的同组项收进同一 Group、按输入序', () => {
    const groups = groupPaletteItems([
      item('1', '查看'), item('2', '文件'), item('3', '查看'), item('4', '文件'), item('5', '查看'),
    ]);
    expect(groups.map((g) => g.name)).toEqual(['查看', '文件']);
    expect(groups[0]!.items.map((i) => i.id)).toEqual(['1', '3', '5']);
    expect(groups[1]!.items.map((i) => i.id)).toEqual(['2', '4']);
  });

  it('⑤并组是引用收纳（⛔ 复制 item——run 闭包必须还是那颗 run）', () => {
    let hit = 0;
    const live: PaletteItem = { id: 'r', group: 'G', title: 'T', run: () => { hit++; } };
    const groups = groupPaletteItems([live, item('other', 'G')]);
    expect(groups[0]!.items[0]).toBe(live);
    groups[0]!.items[0]!.run();
    expect(hit).toBe(1);
  });

  it('⑥组名逐字用 item.group（⛔ 翻译/归一——heading 就是命令表里写的那串）', () => {
    const groups = groupPaletteItems([item('a', ' 空白组 '), item('b', 'x.y')]);
    expect(groups.map((g) => g.name)).toEqual([' 空白组 ', 'x.y']);
  });
});

describe('truncationNote（hunt-命令面板 C3：渲染帽截断的诚实注——⛔ 静默裁掉冒充没有更多）', () => {
  const sec = (label: string, shown: number, total: number) => ({ label, shown, total });

  it('⑦全段未截（total≤shown）＝null（没截⛔ 挂注吓人）', () => {
    expect(truncationNote([sec('文件', 12, 12), sec('命令', 80, 80)])).toBeNull();
    expect(truncationNote([])).toBeNull();
    expect(truncationNote([sec('文件', 3, 2)])).toBeNull();   // shown>total（理论不现）也不报
  });
  it('⑧单段截＝带 label 组句（shown 与 total 都上句）', () => {
    const note = truncationNote([sec('文件', 300, 1200)]);
    expect(note).toContain('文件');
    expect(note).toContain('300');
    expect(note).toContain('1200');
  });
  it('⑨单段空 label＝不带标签组句（commands 模那颗）', () => {
    const note = truncationNote([sec('', 300, 500)]);
    expect(note).toContain('300');
    expect(note).toContain('500');
    expect(note).not.toContain('undefined');
  });
  it('⑩多段截＝「各类前 cap＋明细拼接」一句（只报截了的段；未截段不进明细）', () => {
    const note = truncationNote([sec('文件', 300, 1200), sec('命令', 80, 80), sec('当前文件符号', 300, 400)]);
    expect(note).toContain('文件');
    expect(note).toContain('1200');
    expect(note).toContain('400');
    expect(note).not.toContain('80');   // 未截的命令段不进句
  });
});
