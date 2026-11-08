/**
 * B22→87ece88 定案闸：固定 tab（pin）——**community dockview 8.8 无 PinnedTabs module＝本体死**
 * （panel.api.setPinned 走 module-gated 入口＝no-op；pinnedTabs.enabled 开着＝console 报错＋
 *  tab 渲染病〔r163c [6][9]／r164 [2a][7b] 实证〕）。定案：旗摘（87ece88）＋TabMenu 死钮摘（本钉）。
 *  ① 关闭族算子滤 pinned 的**语义层照旧**（VS Code Close Others/Right/All 同款——community 上
 *    isPinned 恒 false＝pass-through，行为不变量钉死〔将来 enterprise 回归免改〕）；
 *  ② 摘除负钉：TabMenu ⛔ tab-pin 死钮回潮、DockviewReact ⛔ pinnedTabs.enabled 死旗回潮、
 *    i18n ⛔ 死键回潮；
 *  ③ closePanels 的 isPinned 过滤照旧在引（①的语义层——⛔ 顺手摘）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import type { DockviewApi, IDockviewPanel } from 'dockview-react';
import { othersOfGroup, rightOfGroup, allPanels } from '../../src/app/closePanels';

interface FakePanel { id: string; isPinned: boolean; group: { panels: FakePanel[] } }
const mkPanel = (id: string, group: { panels: FakePanel[] }, pinned = false): FakePanel => {
  const p: FakePanel = { id, isPinned: pinned, group };
  group.panels.push(p);
  return p;
};
const asPanel = (p: FakePanel): IDockviewPanel => p as unknown as IDockviewPanel;

describe('① 关闭族算子滤 pinned（语义层照旧——community pass-through）', () => {
  it('others：pinned 全留（锚格自身 pinned 不挡）', () => {
    const g = { panels: [] as FakePanel[] };
    const a = mkPanel('a', g); const b = mkPanel('b', g, true); mkPanel('c', g);
    expect(othersOfGroup(asPanel(b)).map((p) => p.id)).toEqual(['a', 'c']);
    expect(othersOfGroup(asPanel(a)).map((p) => p.id)).toEqual(['c']);
  });
  it('right：右侧 pinned 滤掉（全 pinned＝空＝TabMenu 禁用态数据源）', () => {
    const g = { panels: [] as FakePanel[] };
    const a = mkPanel('a', g); mkPanel('b', g, true); mkPanel('c', g);
    expect(rightOfGroup(asPanel(a)).map((p) => p.id)).toEqual(['c']);
    const g2 = { panels: [] as FakePanel[] };
    const x = mkPanel('x', g2); mkPanel('y', g2, true);
    expect(rightOfGroup(asPanel(x))).toEqual([]);
  });
  it('all：全窗 pinned 滤掉（VS Code Close All 跳过固定格）', () => {
    const panels = [asPanel(mkPanel('a', { panels: [] })), asPanel(mkPanel('b', { panels: [] }, true))];
    const api = { panels } as unknown as DockviewApi;
    expect(allPanels(api).map((p) => p.id)).toEqual(['a']);
  });
});

describe('② 摘除负钉（⛔ 死钮/死旗/死键回潮）', () => {
  it('TabMenu ⛔ tab-pin（community 上 setPinned＝module-gated no-op＝死钮不上架）', () => {
    const tab = readFile('src/app/TabMenu.tsx');
    expect(tab, 'tab-pin 死钮不回潮').not.toContain("id: 'tab-pin'");
    expect(tab, 'setPinned 调用不回潮（pin 本体 community 死）').not.toMatch(/\.setPinned\(/);
  });
  it('DockviewReact ⛔ pinnedTabs.enabled（开着＝console 报错＋tab 渲染病〔87ece88 实证〕）', () => {
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell, 'pinnedTabs 死旗不回潮').not.toContain('pinnedTabs=');
  });
  it('i18n ⛔ 死键回潮（钮摘了键同摘——⛔ 词典留尸）', () => {
    const en = readFile('src/i18n/en.ts');
    expect(en).not.toContain("'固定':");
    expect(en).not.toContain("'取消固定':");
  });
});

describe('③ 语义层在引（①的过滤照旧——⛔ 顺手摘光）', () => {
  it('closePanels 三族过滤在引（VS Code 语义层——community pass-through，enterprise 回归免改）', () => {
    const cp = readFile('src/app/closePanels.ts');
    expect(cp, '关闭其他过滤在引').toContain('active.group.panels.filter((p) => p !== active && !p.isPinned)');
    expect(cp, '全部关闭过滤在引').toContain('[...api.panels].filter((p) => !p.isPinned)');
    expect(cp, '关闭右侧过滤在引').toContain('active.group.panels.slice(idx + 1).filter((p) => !p.isPinned)');
  });
});

function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}
