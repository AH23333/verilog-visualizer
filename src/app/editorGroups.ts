/**
 * UI 拉齐批 B3：编辑器组分栏与组间移动——VS Code「Split Editor／Ctrl+1..3／Ctrl+Alt+←→」最小正形。
 *
 * dockview-core 8.8.0 API 锚（.d.ts 实读，⛔ 臆测）：
 *   · addPanel position {referencePanel, direction:'left'|'right'|'above'|'below'|'within'}
 *     （options.d.ts RelativePanel L733-740）
 *   · adjacentGroupInDirection(group, 'left'|'right'|'up'|'down')（component.api.d.ts:539——空间导航真件）
 *   · panel.api.moveTo({group} | {position:'top'|'bottom'|'left'|'right'|'center'})
 *     （dockviewPanelApi.d.ts:58——目标组在场进组、不在场 position 开新组）
 *   · groups[i].activePanel／panels（dockviewGroupPanel.d.ts:12）＋panel.focus()（dockviewPanel.d.ts:61）
 *
 * 分栏语义（诚实注）：split 只复制**源码格**——新格走既有 readDisk 链从盘上读，
 *   脏格的未存改动不带过去（两格收敛走既有外部改动对账链：A 存盘→B 干净自动重载）。
 *   canvas/doc 是单 current 架构、AI/欢迎格无副本语义——照实拒「只有源码格支持分栏」，
 *   ⛔ 静默失败、⛔ 假装开成（VS Code 能复制任何编辑器，这里是自知边界的诚实裁剪）。
 */
import type { DockviewApi } from 'dockview-react';

export type SplitDirection = 'right' | 'down';

/** B26：组内 tab 循环（VS Code nextEditor/previousEditor〔Ctrl+PageDown/PageUp〕）——
 *  tab 序环绕步进（pinned 在组首＝序内自然，⛔ 滤〔导航是位移不是关闭——closePanels 的滤 pinned
 *  是关闭族口径，与导航正交〕）；锚不在组/组内不足两颗＝null（壳侧静默——VS Code 同款）。 */
export function cycleInGroup<T>(panels: readonly T[], active: T, dir: 1 | -1): T | null {
  const idx = panels.indexOf(active);
  if (idx < 0 || panels.length < 2) return null;
  return panels[(idx + dir + panels.length) % panels.length];
}

/** split 复制的新格 id（src:path、src:path#2…——撞名顺延；⛔ 拿 panels.length 当后缀
 *  （openSource 的旧撞号法在这里会再撞：#length 可能已在场）。 */
export function freshSourcePanelId(path: string, taken: readonly string[]): string {
  const base = `src:${path}`;
  if (!taken.includes(base)) return base;
  for (let n = 2; ; n += 1) {
    const id = `${base}#${n}`;
    if (!taken.includes(id)) return id;
  }
}

export type SplitOutcome = 'ok' | 'no-editor' | 'non-source' | 'no-path';

/** 把活动源码格复制到右/下新组（返回码＝壳侧反馈的判据——⛔ 静默吞）。 */
export function splitActiveEditor(dock: DockviewApi, dir: SplitDirection): SplitOutcome {
  const active = dock.activePanel;
  if (!active) return 'no-editor';
  if (!active.id.startsWith('src:')) return 'non-source';
  const path = (active.params as { path?: string } | undefined)?.path;
  if (!path) return 'no-path';
  const id = freshSourcePanelId(path, dock.panels.map((p) => p.id));
  dock.addPanel({
    // B56：label＝基名（全路径住 tooltip——openSource 同颗口径；⛔ 分栏格比正开格多截一段）。
    id, component: 'source', title: path.split('/').pop() ?? path, params: { path },
    position: { referencePanel: active.id, direction: dir === 'right' ? 'right' : 'below' },
  });
  return 'ok';
}

/** Ctrl+1..3：聚焦第 N 组（1 基；组不在＝false 静默——VS Code 同款无反馈）。 */
export function focusGroupByIndex(dock: DockviewApi, index1: number): boolean {
  const g = dock.groups[index1 - 1];
  if (!g) return false;
  (g.activePanel ?? g.panels[0])?.focus();
  return true;
}

export type MoveDirection = 'left' | 'right' | 'up' | 'down';
/** moveTo position 映射（组不在场时的开新组方向——'up'→'top'、'down'→'bottom' 字面差在案）。 */
const POSITION_OF: Record<MoveDirection, 'left' | 'right' | 'top' | 'bottom'> = {
  left: 'left', right: 'right', up: 'top', down: 'bottom',
};

/** 把活动格移到相邻组；相邻不在＝position 开新组（VS Code「Move Editor into Next Group」同款）。
 *  adjacentGroupInDirection 回的是 IDockviewGroupPanel 接口形，moveTo 要 DockviewGroupPanel
 *  类实例——按 id 回查 groups（⛔ 硬转）。 */
export function moveActivePanel(dock: DockviewApi, dir: MoveDirection): boolean {
  const p = dock.activePanel;
  if (!p) return false;
  const adj = dock.adjacentGroupInDirection(p.group, dir);
  const target = adj ? dock.groups.find((g) => g.id === adj.id) : undefined;
  if (target) p.api.moveTo({ group: target });
  else p.api.moveTo({ position: POSITION_OF[dir] });
  return true;
}
