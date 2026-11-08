/**
 * UI 拉齐批 B16 闸：关闭命令族（关闭其他／关闭右侧／全部关闭）——
 *  ① 组界定算子（其他＝组内除锚／右侧＝tab 序 slice／锚不在组＝空）；
 *  ② 全窗集（api.panels 快照——跨组含浮动组⛔ group.panels）；
 *  ③ 执行器（干净格直关＋按 id 重查〔dialog 等待期被关的格跳过〕＋快照⛔ 边关边变形）；
 *  ④ 接线源码钉（命令在册／ctx 三臂／TabMenu 同主人／i18n 键）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import type { DockviewApi, IDockviewPanel } from 'dockview-react';
import { othersOfGroup, rightOfGroup, allPanels, closePanelsWithGuard } from '../../src/app/closePanels';

/** 假 panel（鸭子型——干净 title 不带 ●，closeGuard 同步直放）。 */
interface FakePanel {
  id: string;
  title: string;
  group: { panels: FakePanel[] };
  api: { closed: number; close(): void };
}
const mkPanel = (id: string, group: { panels: FakePanel[] }): FakePanel => {
  const p: FakePanel = {
    id, title: id, group,
    api: { closed: 0, close() { p.api.closed += 1; } },
  };
  group.panels.push(p);
  return p;
};
const asPanel = (p: FakePanel): IDockviewPanel => p as unknown as IDockviewPanel;

describe('B16 ①：组界定算子', () => {
  it('其他＝组内除锚（快照新数组）；右侧＝tab 序 slice', () => {
    const g1 = { panels: [] as FakePanel[] };
    const a = mkPanel('a', g1); const b = mkPanel('b', g1); const c = mkPanel('c', g1);
    expect(othersOfGroup(asPanel(b)).map((p) => p.id)).toEqual(['a', 'c']);
    expect(rightOfGroup(asPanel(b)).map((p) => p.id)).toEqual(['c']);
    expect(rightOfGroup(asPanel(c))).toEqual([]);                    // 末位＝空（禁用态数据源）
    // 锚不在组里（脏引用）＝空（⛔ 炸）
    const stray = { ...mkPanel('x', { panels: [] }), group: { panels: [] as FakePanel[] } };
    expect(rightOfGroup(asPanel(stray))).toEqual([]);
    expect(a.api.closed + b.api.closed + c.api.closed).toBe(0);      // 算子⛔ 关格（纯）
  });
  it('hunt-标签页 T3：isPinned 死过滤已摘除——带 isPinned:true 的格照进目标集（本壳无固定功能）', () => {
    // isPinned 恒 false 的实锤：全仓零 setPinned（87ece88 死钮摘除批）——过滤恒真＝死逻辑，
    // 「VS Code 同款固定格让路」的注释承诺的是不存在的保护（死逻辑比没有更坏〔父会上轮裁决同尺〕）。
    // 摘除后的真语义：关闭族对全体格生效（本壳没有「钉住」这第二类格）；日后开固定功能要补回。
    const g1 = { panels: [] as FakePanel[] };
    const a = mkPanel('a', g1); const b = mkPanel('b', g1); const c = mkPanel('c', g1);
    const pinA = Object.assign(asPanel(a), { isPinned: true });
    const pinC = Object.assign(asPanel(c), { isPinned: true });
    expect(othersOfGroup(asPanel(b)).map((p) => p.id), 'others：isPinned 格照进（过滤已摘）').toEqual(['a', 'c']);
    expect(rightOfGroup(asPanel(b)).map((p) => p.id), 'right：isPinned 格照进').toEqual(['c']);
    const api = { panels: [pinA, asPanel(b), pinC] } as unknown as DockviewApi;
    expect(allPanels(api).map((p) => p.id), 'all：isPinned 格照进').toEqual(['a', 'b', 'c']);
    // 防回源码钉：过滤的死逻辑⛔ 卷回来（与其口头约定「别再加」，不如钉在这儿等着红）
    const src = readFile('src/app/closePanels.ts');
    expect(src, '死过滤 ⛔ 卷回来（日后开固定功能时**连同本钉一起**改——那才是真补回）').not.toContain('!p.isPinned');
    expect(src, '摘除注记在案').toContain('pinned 过滤已摘除');
  });
});

describe('B16 ②/③：全窗集与执行器', () => {
  it('allPanels＝api.panels 快照（与组数组解耦——后续变形不污染）', () => {
    const g = { panels: [] as FakePanel[] };
    mkPanel('a', g); mkPanel('b', g);
    const panels = [...g.panels.map(asPanel)];
    const api = { panels, getPanel: (id: string) => panels.find((p) => p.id === id) } as unknown as DockviewApi;
    const snap = allPanels(api);
    expect(snap.map((p) => p.id)).toEqual(['a', 'b']);
    expect(snap).not.toBe(api.panels);                               // 快照⛔ 活引用
  });
  it('执行器：干净格直关＋按 id 重查（等待期被关的跳过⛔ 关空气）', async () => {
    const g = { panels: [] as FakePanel[] };
    const a = mkPanel('a', g); const b = mkPanel('b', g);
    const live = new Map<string, IDockviewPanel>([[a.id, asPanel(a)], [b.id, asPanel(b)]]);
    const api = {
      panels: [...live.values()],
      getPanel: (id: string) => live.get(id),
    } as unknown as DockviewApi;
    // b 在「dialog 等待期」被别的链关掉——getPanel(b)＝undefined＝跳过（⛔ 按引用直关空气）。
    live.delete(b.id);
    closePanelsWithGuard(api, [asPanel(a), asPanel(b)]);
    await Promise.resolve();   // async 函数的同步段（干净格）已跑——保险一拍
    expect(a.api.closed).toBe(1);
    expect(b.api.closed).toBe(0);   // 按 id 重查查无＝跳过
  });
});

describe('B16 ④：接线源码钉', () => {
  it('命令在册＋ctx 三臂＋TabMenu 同主人', () => {
    const defs = readFile('src/app/commands/definitions.ts');
    expect(defs).toContain("id: 'workbench.closeOtherEditors'");
    expect(defs).toContain("id: 'workbench.closeEditorsToTheRight'");
    expect(defs).toContain("id: 'workbench.closeAllEditors'");
    const reg = readFile('src/app/commands/registry.ts');
    expect(reg).toContain('closeOtherEditors(): void;');
    expect(reg).toContain('closeEditorsToTheRight(): void;');
    expect(reg).toContain('closeAllEditors(): void;');
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell).toContain('closePanelsWithGuard(api, othersOfGroup(ap));');
    expect(shell).toContain('closePanelsWithGuard(api, rightOfGroup(ap));');
    expect(shell).toContain('closePanelsWithGuard(api, allPanels(api));');
    const tab = readFile('src/app/TabMenu.tsx');
    expect(tab, 'TabMenu 同主人（⛔ 第二份组界定）').toContain('closePanelsWithGuard(api, othersOfGroup(panel))');
    expect(tab).toContain('closePanelsWithGuard(api, right)');
    expect(tab).toContain('closePanelsWithGuard(api, allPanels(api))');
  });
  it('i18n 键在册', () => {
    const en = readFile('src/i18n/en.ts');
    for (const k of ['关闭其他编辑器', '关闭右侧编辑器', '关闭所有编辑器', '没有活动编辑器。']) {
      expect(en.includes(`'${k}':`), `en.ts 键在册：${k}`).toBe(true);
    }
  });
});

function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}
