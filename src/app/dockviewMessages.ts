/**
 * R583：dockview 内置文案的**唯一**覆盖口（`<DockviewReact messages={…}>`）。
 *
 * 为什么要这颗：真窗实测（`tests/p101-ai-closure-real-gate.cjs eval`）在中文壳里量到
 *   `.dv-default-tab-action` 的 `aria-label="Close 欢迎"` / `"Close AI 面板"`（全站 2 处，别处零命中），
 * 而上游 `DEFAULT_MESSAGES` 还带着一族 **aria-live 播报**——`panelOpened/panelClosed/groupMaximized/
 *  groupRestored/groupFloated/groupDocked/groupPoppedOut` 每次开档、关页、最大化都念给用户
 * （`bitmix.v opened` 这种）。i18n 完备性闸只看得到我们源码里的 `t(字面量)`，⛔ 看得见第三方默认串，
 *  所以这批洞从来不会自己红（W19 反向闸治的是「裸中文」，治不到「裸英文」）。
 *
 * 口径：
 *  - ⛔ 自造一套 tab 组件去改文案（`.dv-tab` 形状是 F6 落点与一堆钉的主人，#139 那份教训＝别造第二份真相）；
 *    官方扩展点就在这颗 prop 上（上游 `resolveMessages(overrides)`＝部分覆盖＋回落英文默认）。
 *  - 每个键都走 `t()`，中英同册；⛔ 硬编码中文（en 宿主直读中文＝W19 同款病，只是方向相反）。
 *  - `position` 是上游词表 `'left'|'right'|'top'|'bottom'|'center'`，⛔ 让裸英文词进句子。
 */
import { t } from '../i18n';

/** 上游落点词 → 人话方位（键在册，⛔ 默认交英文裸词）。 */
function whereText(position: string): string {
  switch (position) {
    case 'left': return t('左侧');
    case 'right': return t('右侧');
    case 'top': return t('上侧');
    case 'bottom': return t('下侧');
    default: return t('中央');
  }
}

/** 上游 `DEFAULT_MESSAGES` 的键面（15 颗，签名照上游）。dockview 升版若加键，测试族会红＝提醒补覆盖。 */
export interface VvDockviewMessages {
  panelOpened(title: string): string;
  panelClosed(title: string): string;
  groupMaximized(title: string): string;
  groupRestored(title: string): string;
  groupFloated(title: string): string;
  groupDocked(title: string): string;
  groupPoppedOut(title: string): string;
  closeTab(title: string): string;
  closeTabPlain(): string;
  movePickTarget(source: string, target: string, current: number, total: number): string;
  movePickEdge(position: string, target: string): string;
  moveCommitted(source: string, target: string, position: string): string;
  moveCancelled(): string;
  moveNotAllowed(): string;
  moveFloated(source: string): string;
}

/** 喂给 `<DockviewReact messages={…}>` 的一整张表（15 键全覆盖，⛔ 留半张）。 */
export function dockviewMessages(): VvDockviewMessages {
  return {
    panelOpened: (title: string) => t('{title} 已打开', { title }),
    panelClosed: (title: string) => t('{title} 已关闭', { title }),
    groupMaximized: (title: string) => t('{title} 已最大化', { title }),
    groupRestored: (title: string) => t('{title} 已还原', { title }),
    groupFloated: (title: string) => t('{title} 已浮动', { title }),
    groupDocked: (title: string) => t('{title} 已停靠', { title }),
    groupPoppedOut: (title: string) => t('{title} 已在新窗口打开', { title }),
    closeTab: (title: string) => t('关闭 {title}', { title }),
    closeTabPlain: () => t('关闭'),
    movePickTarget: (source: string, target: string, current: number, total: number) =>
      t('正在移动 {source}，目标 {target}，第 {current} 个、共 {total} 个。回车选位置，Esc 取消。', { source, target, current, total }),
    movePickEdge: (position: string, target: string) =>
      position === 'center'
        ? t('移入 {target}。方向键改位置，回车确认，Esc 返回。', { target })
        : t('向{position}分裂出 {target}。方向键改位置，回车确认，Esc 返回。', { position: whereText(position), target }),
    moveCommitted: (source: string, target: string, position: string) =>
      position === 'center'
        ? t('{source} 已移入 {target}。', { source, target })
        : t('{source} 已向{position}分裂出 {target}。', { source, position: whereText(position), target }),
    moveCancelled: () => t('已取消移动。'),
    moveNotAllowed: () => t('这一步不允许。'),
    moveFloated: (source: string) => t('{source} 已浮动。', { source }),
  };
}
