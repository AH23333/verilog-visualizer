/**
 * B22→87ece88 定案闸：固定 tab（pin）——**community dockview 8.8 无 PinnedTabs module＝本体死**
 * （panel.api.setPinned 走 module-gated 入口＝no-op；pinnedTabs.enabled 开着＝console 报错＋
 *  tab 渲染病〔r163c [6][9]／r164 [2a][7b] 实证〕）。定案：旗摘（87ece88）＋TabMenu 死钮摘（本钉）。
 *  ① 关闭族算子的 pinned 死过滤**已摘除**（hunt-标签页 T3・closePanels.ts 头注为正本）：
 *    isPinned 恒 false ⇒ 取反过滤是恒真死逻辑，且「VS Code 同款固定格让路」的注释在承诺一个
 *    不存在的保护。本档钉**摘除后的真语义**＝带 isPinned:true 的格照进目标集（防回闸正本住
 *    tests/unit/closePanels.test.ts T3——日后真开固定功能要连同那颗钉一起补回）；
 *  ② 摘除负钉：TabMenu ⛔ tab-pin 死钮回潮、DockviewReact ⛔ pinnedTabs.enabled 死旗回潮、
 *    i18n ⛔ 死键回潮；
 *  ③ closePanels ⛔ isPinned 死过滤卷回来（①的静态另一面）。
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

describe('① 关闭族算子：pinned 死过滤已摘（isPinned 格照进目标集——本壳无固定功能）', () => {
  it('others：锚格除外，isPinned 格照进（⛔ 恒真死过滤卷回来）', () => {
    const g = { panels: [] as FakePanel[] };
    const a = mkPanel('a', g); const b = mkPanel('b', g, true); mkPanel('c', g);
    expect(othersOfGroup(asPanel(b)).map((p) => p.id)).toEqual(['a', 'c']);
    expect(othersOfGroup(asPanel(a)).map((p) => p.id), 'pinned 的 b 照进＝过滤真摘了').toEqual(['b', 'c']);
  });
  it('right：tab 序切片，右侧 isPinned 格照进（锚不在组里＝空＝防御脏引用）', () => {
    const g = { panels: [] as FakePanel[] };
    const a = mkPanel('a', g); mkPanel('b', g, true); mkPanel('c', g);
    expect(rightOfGroup(asPanel(a)).map((p) => p.id)).toEqual(['b', 'c']);
    const g2 = { panels: [] as FakePanel[] };
    const x = mkPanel('x', g2); mkPanel('y', g2, true);
    expect(rightOfGroup(asPanel(x)).map((p) => p.id), '全 pinned 也照进（⛔ 再当 TabMenu 禁用态数据源）').toEqual(['y']);
  });
  it('all：全窗快照照收 isPinned 格（api.panels 跨 group 含浮动组）', () => {
    const panels = [asPanel(mkPanel('a', { panels: [] })), asPanel(mkPanel('b', { panels: [] }, true))];
    const api = { panels } as unknown as DockviewApi;
    expect(allPanels(api).map((p) => p.id)).toEqual(['a', 'b']);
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

describe('③ 死过滤 ⛔ 卷回来（①的静态另一面——防回闸正本住 closePanels.test.ts T3）', () => {
  it('closePanels 三族只按 group/tab 序界定，⛔ isPinned 恒真过滤', () => {
    const cp = readFile('src/app/closePanels.ts');
    expect(cp, '关闭其他＝group 维度（锚格除外）').toContain('active.group.panels.filter((p) => p !== active)');
    expect(cp, '全部关闭＝api.panels 展开快照').toContain('return [...api.panels];');
    expect(cp, '关闭右侧＝tab 序切片').toContain('active.group.panels.slice(idx + 1)');
    expect(cp, 'isPinned 死过滤 ⛔ 回潮（日后真开固定功能＝连同 closePanels.test.ts T3 一起改）').not.toContain('!p.isPinned');
  });
});

function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}
