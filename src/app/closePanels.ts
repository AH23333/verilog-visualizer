/**
 * UI 拉齐批 B16：关闭命令族（关闭其他／关闭右侧／全部关闭）的**共享主人**——
 * TabMenu 右键项与命令注册表（palette/键盘）两路消费同一颗（⛔ 两份实现：R422 前「展示与真绑
 * 两套真相」那族病的同形）。
 *
 * 语义（照 VS Code 与 dockview 8.8 内建 tab 项，⛔ 自发明——TabMenu 头注有 dist 实读链）：
 *   · 关闭其他/右侧＝以**锚格所在 group** 为界（group.panels 是 tab 顺序数组）——⛔ 全窗混杀；
 *   · 全部关闭＝全窗所有 panel（api.panels 跨 group 含浮动组——⛔ 误用 group.panels〔内建
 *     'closeAll' 只关本组 ≠ VS Code 语义〕）；
 *   · 快照纪律：filter/slice/展开**先快照再逐格关**（边遍历边关＝活 getter 数组变形）；
 *   · 脏格守卫：全过 closeGuard（脏格逐个弹问——一颗一 dialog，取消＝中止整批）；
 *   · 执行时**按 id 重查**（dialog 等待期间格可能已被别的链关掉——查无＝跳过，⛔ 关空气炸异常）。
 */
import type { DockviewApi, IDockviewPanel } from 'dockview-react';
import { closePanelsGuarded } from './closeGuard';

/** 组内「其他」集（锚格除外——返回新数组快照）。
 *  ⚠ pinned 过滤已摘除（hunt-标签页 T3）：本壳 pinnedTabs 配置与 setPinned 路径已全摘
 *  （87ece88 实证 community dockview 8.8 的 setPinned 走 module-gated 入口＝**no-op**＝死钮——
 *  死钮 ⛔ 上架〔父会话裁决〕；全仓 grep 零 setPinned 调用＝**isPinned 恒 false**），取反过滤
 *  是恒真的**死逻辑**＋「VS Code 同款固定格让路」的注释在承诺一个不存在的保护——死逻辑比没有
 *  更坏（上轮死钮同尺）。日后若真开固定功能，这三处（others/right/all）要补回 pinned 挡枪
 *  （测试档 closePanels.test.ts T3 钉是防回闸——补回时**连同那颗钉一起**改）。 */
export function othersOfGroup(active: IDockviewPanel): IDockviewPanel[] {
  return active.group.panels.filter((p) => p !== active);
}

/** 组内「右侧」集（tab 序 slice；锚不在组里＝空——防御脏引用）。pinned 死过滤同摘（见上）。 */
export function rightOfGroup(active: IDockviewPanel): IDockviewPanel[] {
  const idx = active.group.panels.indexOf(active);
  return idx < 0 ? [] : active.group.panels.slice(idx + 1);
}

/** 全窗集（api.panels 展开快照——跨 group 含浮动组）。pinned 死过滤同摘（见上）。 */
export function allPanels(api: DockviewApi): IDockviewPanel[] {
  return [...api.panels];
}

/** 统一执行器：closeGuard 链收口（脏格弹问）＋按 id 重查再关（⛔ 持引用直关——dialog 等待期变形）。 */
export function closePanelsWithGuard(api: DockviewApi, panels: readonly IDockviewPanel[]): void {
  void closePanelsGuarded([...panels], (p) => api.getPanel(p.id)?.api.close());
}
