/**
 * UI 拉齐批 B3 闸：编辑器组分栏与组间移动——
 *  ① freshSourcePanelId 撞名顺延（⛔ panels.length 后缀再撞）；
 *  ② splitActiveEditor 返回码四态＋addPanel 真发（direction 映射 right→right/down→below）；
 *  ③ focusGroupByIndex 聚焦组活动面板（越界静默 false）；
 *  ④ moveActivePanel 相邻组在场进组／不在场 position 开新组（⛔ IDockviewGroupPanel 硬转）。
 * dockview API 用假件驱动（结构对齐 8.8.0 .d.ts——档头锚在 editorGroups.ts）。
 */
import { describe, it, expect } from 'vitest';
import type { DockviewApi } from 'dockview-react';
import {
  freshSourcePanelId, splitActiveEditor, focusGroupByIndex, moveActivePanel,
} from '../../src/app/editorGroups';

/** 假面板（结构只带本族用到的面：id/params/group/api.moveTo/focus）。 */
const mkPanel = (id: string, path?: string) => {
  const moves: unknown[] = [];
  const focused: string[] = [];
  const panel = {
    id,
    params: path ? { path } : undefined,
    group: null as null | { id: string },
    api: { moveTo: (o: unknown) => { moves.push(o); } },
    focus: () => { focused.push(id); },
  };
  return { panel, moves, focused };
};

/** 假 dock（panels/groups/activePanel/adjacentGroupInDirection/addPanel 五面）。 */
const mkDock = (over: {
  panels?: ReturnType<typeof mkPanel>['panel'][];
  groups?: { id: string; panels: ReturnType<typeof mkPanel>['panel'][]; activePanel?: ReturnType<typeof mkPanel>['panel'] }[];
  activePanel?: ReturnType<typeof mkPanel>['panel'] | null;
  adjacent?: Record<string, { id: string } | undefined>;
}) => {
  const added: Record<string, unknown>[] = [];
  const dock = {
    panels: over.panels ?? [],
    groups: over.groups ?? [],
    activePanel: over.activePanel ?? undefined,
    adjacentGroupInDirection: (_g: unknown, dir: string) => (over.adjacent ?? {})[dir],
    addPanel: (o: Record<string, unknown>) => { added.push(o); return o; },
  } as unknown as DockviewApi;
  return { dock, added };
};

describe('UI 拉齐批 B3：编辑器组分栏与组间移动', () => {
  // ── ① 格 id ──
  it('freshSourcePanelId：无撞＝基 id；连撞顺延 #2/#3', () => {
    expect(freshSourcePanelId('a.v', [])).toBe('src:a.v');
    expect(freshSourcePanelId('a.v', ['src:a.v'])).toBe('src:a.v#2');
    expect(freshSourcePanelId('a.v', ['src:a.v', 'src:a.v#2'])).toBe('src:a.v#3');
    expect(freshSourcePanelId('a.v', ['src:a.v#2'])).toBe('src:a.v');
  });

  // ── ② split ──
  it('split：无活动格＝no-editor；非源码格＝non-source', () => {
    expect(splitActiveEditor(mkDock({}).dock, 'right')).toBe('no-editor');
    const ai = mkPanel('ai');
    expect(splitActiveEditor(mkDock({ panels: [ai.panel], activePanel: ai.panel }).dock, 'right')).toBe('non-source');
    const canvas = mkPanel('canvas');
    expect(splitActiveEditor(mkDock({ panels: [canvas.panel], activePanel: canvas.panel }).dock, 'down')).toBe('non-source');
  });
  it('split：源码格→新组 addPanel 真发（direction/params/撞名顺延）', () => {
    const a = mkPanel('src:top.v', 'top.v');
    const { dock, added } = mkDock({ panels: [a.panel], activePanel: a.panel });
    expect(splitActiveEditor(dock, 'right')).toBe('ok');
    expect(added.length).toBe(1);
    expect(added[0]).toMatchObject({
      id: 'src:top.v#2', component: 'source', title: 'top.v', params: { path: 'top.v' },
      position: { referencePanel: 'src:top.v', direction: 'right' },
    });
    // down → below
    const b = mkPanel('src:lib.sv', 'lib.sv');
    const d2 = mkDock({ panels: [b.panel], activePanel: b.panel });
    expect(splitActiveEditor(d2.dock, 'down')).toBe('ok');
    expect((d2.added[0].position as { direction: string }).direction).toBe('below');
  });

  // ── ③ 组聚焦 ──
  it('focusGroupByIndex：聚焦第 N 组活动面板；越界静默 false', () => {
    const p1 = mkPanel('src:a.v', 'a.v');
    const p2 = mkPanel('src:b.v', 'b.v');
    const g1 = { id: 'g1', panels: [p1.panel], activePanel: p1.panel };
    const g2 = { id: 'g2', panels: [p2.panel], activePanel: p2.panel };
    const { dock } = mkDock({ groups: [g1, g2] as never });
    expect(focusGroupByIndex(dock, 2)).toBe(true);
    expect(p2.focused).toEqual(['src:b.v']);
    expect(p1.focused).toEqual([]);
    expect(focusGroupByIndex(dock, 3)).toBe(false);   // 越界＝静默（VS Code 同款）
    expect(focusGroupByIndex(dock, 0)).toBe(false);
  });

  // ── ④ 组间移动 ──
  it('moveActivePanel：相邻组在场＝moveTo({group})；不在场＝moveTo({position}) 开新组', () => {
    const p = mkPanel('src:a.v', 'a.v');
    const g1 = { id: 'g1', panels: [p.panel], activePanel: p.panel };
    const g2 = { id: 'g2', panels: [] as never[], activePanel: undefined };
    p.panel.group = g1;
    const { dock } = mkDock({
      panels: [p.panel], groups: [g1, g2] as never, activePanel: p.panel,
      adjacent: { right: g2 },
    });
    expect(moveActivePanel(dock, 'right')).toBe(true);
    expect(p.moves.length).toBe(1);
    expect((p.moves[0] as { group: { id: string } }).group.id, '进相邻组（按 id 回查真组——⛔ 接口形硬转）').toBe('g2');
    // 左边无组 → position:'left' 开新组
    const d2 = mkDock({
      panels: [p.panel], groups: [g1, g2] as never, activePanel: p.panel, adjacent: {},
    });
    expect(moveActivePanel(d2.dock, 'left')).toBe(true);
    expect(p.moves[1]).toEqual({ position: 'left' });
    // 上/下字面映射
    const d3 = mkDock({ panels: [p.panel], groups: [g1] as never, activePanel: p.panel, adjacent: {} });
    moveActivePanel(d3.dock, 'up');
    moveActivePanel(d3.dock, 'down');
    expect(p.moves[2]).toEqual({ position: 'top' });
    expect(p.moves[3]).toEqual({ position: 'bottom' });
  });
  it('moveActivePanel：无活动格＝false 静默', () => {
    expect(moveActivePanel(mkDock({}).dock, 'right')).toBe(false);
  });

  // ── ⑤ 壳接线源码钉 ──
  it('壳接线：ctx 三方法＋命令在册＋键位（Mod+\\／Mod+1..3／Ctrl+Alt+←→）', () => {
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell).toContain('const r = splitActiveEditor(api, dir);');
    expect(shell, '不可分栏照实拒（⛔ 静默失败）').toContain("showNotice(t('只有源码格支持分栏。'), { severity: 'warn' });");
    expect(shell).toContain('focusGroup: (n: number) => { if (api) focusGroupByIndex(api, n); },');
    expect(shell).toContain('moveActivePanel: (dir: MoveDirection) => { if (api) moveActivePanel(api, dir); },');
    const defs = readFile('src/app/commands/definitions.ts');
    for (const id of ['editor.splitRight', 'editor.splitDown', 'workbench.focusGroup1', 'workbench.focusGroup2', 'workbench.focusGroup3', 'editor.moveToNextGroup', 'editor.moveToPreviousGroup']) {
      expect(defs, `命令在册：${id}`).toContain(`id: '${id}'`);
    }
    expect(defs).toContain("keybinding: { base: 'Mod+\\\\' },");
    expect(defs).toContain("keybinding: { base: 'Ctrl+Alt+ArrowRight' },");
    expect(defs).toContain("keybinding: { base: 'Ctrl+Alt+ArrowLeft' },");
  });
});

import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}
