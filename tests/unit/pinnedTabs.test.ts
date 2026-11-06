/**
 * UI 拉齐批 B22 闸：固定 tab（pin）——
 *  ① 关闭族算子滤 pinned（others/right/all 三族全让路；锚格自身 pinned 不挡右侧计算）；
 *  ② TabMenu 固定项钉（toggle 走 panel.api.setPinned〔module-gated〕⛔ 低层）；
 *  ③ DockviewReact 激活钉（pinnedTabs.enabled——PinnedTabs module 的视觉/排序靠它点名）。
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

describe('B22 ①：关闭族算子滤 pinned', () => {
  it('others：pinned 全留（锚格自身 pinned 不挡）', () => {
    const g = { panels: [] as FakePanel[] };
    const a = mkPanel('a', g); const b = mkPanel('b', g, true); mkPanel('c', g);
    expect(othersOfGroup(asPanel(b)).map((p) => p.id)).toEqual(['a', 'c']);   // 锚格 pinned——其他照算
    expect(othersOfGroup(asPanel(a)).map((p) => p.id)).toEqual(['c']);        // pinned 的 b 被滤
  });
  it('right：右侧 pinned 滤掉（全 pinned＝空＝TabMenu 禁用态数据源）', () => {
    const g = { panels: [] as FakePanel[] };
    const a = mkPanel('a', g); mkPanel('b', g, true); mkPanel('c', g);
    expect(rightOfGroup(asPanel(a)).map((p) => p.id)).toEqual(['c']);
    const g2 = { panels: [] as FakePanel[] };
    const x = mkPanel('x', g2); mkPanel('y', g2, true);
    expect(rightOfGroup(asPanel(x))).toEqual([]);                             // 右侧全 pinned＝空
  });
  it('all：全窗 pinned 滤掉（VS Code Close All 跳过固定格）', () => {
    const panels = [asPanel(mkPanel('a', { panels: [] })), asPanel(mkPanel('b', { panels: [] }, true))];
    const api = { panels } as unknown as DockviewApi;
    expect(allPanels(api).map((p) => p.id)).toEqual(['a']);
  });
});

describe('B22 ②/③：接线钉', () => {
  it('TabMenu 固定项（toggle 走 panel.api.setPinned——⛔ 低层 panel.setPinned〔不 gate〕）', () => {
    const tab = readFile('src/app/TabMenu.tsx');
    expect(tab).toContain("id: 'tab-pin'");
    expect(tab).toContain('panel.api.setPinned(!panel.isPinned)');
    expect(tab).toContain("panel.isPinned ? t('取消固定') : t('固定')");
    // ⛔ 低层入口（dockviewPanel.setPinned 不 gate——API 层才走 module-gated 链）
    expect(tab).not.toContain('.setPinned(!panel.isPinned),'.replace('panel.api', 'panel') && 'panel.setPinned(');
    expect(tab).not.toMatch(/[^.]panel\.setPinned\(/);
  });
  it('DockviewReact 激活（enabled＝module 点名开关）', () => {
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell).toContain('pinnedTabs={{ enabled: true }}');
  });
  it('i18n 键在册', () => {
    const en = readFile('src/i18n/en.ts');
    expect(en).toContain("'固定':");
    expect(en).toContain("'取消固定':");
  });
});

function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}
