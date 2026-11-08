/**
 * R385／#202：编辑器 tab 两件招牌交互——中键关闭＋tab 右键菜单（关闭/关闭其他/关闭右侧/全部关闭，
 * VS Code 顺序与语义）。菜单组装/委托/关格收口都住这颗（IdeShell 只递 api＋容器 ref，保持瘦——
 * ExplorerOps 同款分工：主人持触发，组装器管发枪）。
 *
 * dockview 8.8.0 dist 实读（⛔ 猜 API——本刀开工时逐条实读 dockview-core 8.8.0 bundle 与 .d.ts）：
 *  - 内建 tab 右键菜单**基建在场**（options.getTabContextMenuItems＋ContextMenuModule 自动注册），
 *    但 ①缺省未配＝ContextMenuController.show() 拿到空 items 早退——既不画菜单也⛔ preventDefault；
 *    ②内建项 label 硬编码英文（"Close"/"Close Others"/"Close All"/"Close to the Right"）无 i18n 口；
 *    ③内建 'closeAll' 只关本 group（[...group.panels]）≠「全部关闭＝全窗所有 panel」的 VS Code 语义；
 *    ④菜单皮是 dockview 自己的 .dv-context-menu，⛔ 换成 ContextMenu.tsx。四条凑不齐任务语义
 *    （i18n 四项＋全窗关闭＋ContextMenu 三用），故**不走内建**，自建委托＋ContextMenu 复用。
 *  - 中键关闭**内建没有**：全 bundle `button === 1` 零命中——事件委托自建（任务书预埋的两条路里
 *    「内建支持就直接开」不成立，走「容器事件委托」）。
 *  - `onDidMouseEvent` 在 dockview-core 8.8.0 **不存在**（bundle 0 命中）——任务书举例的那颗 API
 *    实读否定，委托走原生 mousedown/contextmenu。
 *  - tab DOM：.dv-tab 元素带 `dataset.tabPanelId = panel.id`（tab.ts 构造体实读）——委托从
 *    closest('.dv-tab') 取 panel id 的正路。⚠ tab 元素自身的 id 是自增 `dv-tab-N`，⛔ 当 panel id 用。
 *  - group 界定：`IDockviewPanel.group: DockviewGroupPanel`、`group.panels: IDockviewPanel[]`
 *    （tab 顺序数组）。关闭其他/关闭右侧以**该 tab 所在 group**为界（与内建 closeOthers/closeRight
 *    同型——dist buildBuiltInTabItem 实读），⛔ 全窗面板混杀；全部关闭才走 api.panels（全窗）。
 *  - 布局持久化联动（R383 既有链，无需新代码）：panel.api.close() → dockview onDidRemovePanel →
 *    structure layout change（bundle 实读：onDidAddPanel/onDidRemovePanel → _bufferOnDidLayoutChange
 *    fire "structure"）→ IdeShell 的 onDidLayoutChange 300ms 防抖 toJSON 落盘——中键与四项菜单全
 *    收口在 panel.api.close()，自动被既有链接住，⛔ 第二套写盘。
 *
 * 挂点：IdeShell 把 .ide-editor-main 容器 ref 递进来，本件在其上原生 addEventListener 委托——
 * dockview 的 DOM 在 React 树外的容器里，事件照样冒到容器（ExplorerOps 侧栏委托同思路）；挂
 * .ide-editor-main（⛔ .ide-editor-host）＝底面板（问题/输出）的自绘 tab 不吃这套，它不是编辑器 tab。
 * 卸载摘监听（⛔ 泄漏监听）。
 */
import { useEffect, useState, type RefObject } from 'react';
import type { DockviewApi } from 'dockview-react';
import ContextMenu, { type ContextMenuItem } from '../components/ContextMenu';
import { t } from '../i18n';
import { closePanelsGuarded } from './closeGuard';
// B16：关闭族共享主人（命令注册表同调——⛔ 这里再养一份组界定/快照实现）。
import { othersOfGroup, rightOfGroup, allPanels, closePanelsWithGuard } from './closePanels';
// B32：预览 tab——双击 tab＝保持打开（VS Code 同款）；「保持打开」菜单项的转正也走这颗。
import { isPreview, pinPreview } from './previewTabs';
// B5a：复制路径/复制相对路径——写板与绝对拼接都复用 ExplorerOps 同一颗（⛔ 第二份写法）。
import { absPath, copyText } from './ExplorerOps';
import { showNotice } from './notice';

/** 宿主那句带 `[API_*]` 的失败串原样上屏（ExplorerOps why 同款主人——裁 160）。 */
const why = (e: unknown) => String((e as Error)?.message || e).slice(0, 160);

/** 右键菜单触发态：viewport 坐标（ContextMenu 是 fixed 定位）＋被点的 panel id。
 *  ⛔ 把 panel 对象存进 state：run 时按 id 现查（面板可能在菜单开着时被关掉——id 查不到＝菜单自散）。 */
interface TabMenuState { x: number; y: number; panelId: string; }

/** 从事件 target 认 tab→panel id（.dv-tab[data-tab-panel-id]——dockview 8.8.0 tab.ts 实读）。 */
const panelIdOf = (target: EventTarget | null): string | null => {
  const tab = target instanceof Element ? target.closest('.dv-tab') : null;
  if (!(tab instanceof HTMLElement)) return null;
  return tab.dataset.tabPanelId ?? null;
};

/** B5a：tab 格 → 根相对路径（src:/doc 的 params.path、canvas 的 params.src；
 *  welcome/ai/空 src＝null——两颗复制项随之**禁用不隐藏**（VS Code 同款——菜单形状稳定，
 *  灰着＝看得见够不着，隐藏＝每次右键菜单项跳位炸肌肉记忆）。 */
export const panelRelPath = (panel: { id: string; params?: unknown }): string | null => {
  const params = panel.params as { path?: string; src?: string | null } | undefined;
  if (panel.id.startsWith('src:') || panel.id === 'doc') {
    return typeof params?.path === 'string' && params.path ? params.path : null;
  }
  if (panel.id === 'canvas') {
    return typeof params?.src === 'string' && params.src ? params.src : null;
  }
  return null;
};

export default function TabMenu({ api, containerRef, projectRoot }: {
  api: DockviewApi | null;
  containerRef: RefObject<HTMLDivElement | null>;
  /** B5a：复制路径拼绝对路径用（status 桥读数——缺席＝点击时照实说，⛔ 编）。 */
  projectRoot: string | null;
}) {
  const [menu, setMenu] = useState<TabMenuState | null>(null);

  // 事件委托（中键＋右键）：effect [api]——api 是 onReady 异步来的，未挂时委托也无格可关；
  // 容器 ref 恒在（.ide-editor-main 非条件渲染），api 变化时重挂监听。
  useEffect(() => {
    const host = containerRef.current;
    if (!host || !api) return;
    // 中键关闭（VS Code 招牌）：button===1 → 该 panel.api.close()。preventDefault 吃浏览器默认
    // （Windows/Linux 中键自动滚动——不拦＝点一下 tab 进滚动模式）。dockview 8.8.0 没有内建
    // 中键关闭（bundle `button === 1` 零命中——见头注），tab 的 pointerdown 处理只认 button 0，
    // 中键事件原样冒上来，这里接枪。
    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 1) return;
      const id = panelIdOf(e.target);
      if (!id) return;
      e.preventDefault();
      // 只有可关闭的才关：本壳四格（源码/画布/文档/欢迎）都可关——欢迎格关了 R383 布局照样
      // 恢复/缺省新建（onReady 缺省 welcome 先例在档）；dockview pinnedTabs 未启用（无钉住态、
      // 无「不可关」的第二类格），故 id 查得到就关。日后若开 pinnedTabs，这里要补 isPinned 挡枪。
      // R422：收口仍是 dockview api.close()，但脏格（标题 ●）先过 closeGuard 弹问（保存并关闭/
      // 不保存关闭/取消），⛔ 中键一按直接丢数据。执行器里按 id 重查（dialog 等待期间格可能已变）。
      const p = api.getPanel(id);
      if (p) void closePanelsGuarded([p], () => { api.getPanel(id)?.api.close(); });
    };
    // 右键菜单：dockview 内建菜单缺省未配（show() 早退，⛔ preventDefault 也⛔ stopPropagation——
    // dist 实读），事件原样冒上来；这里 preventDefault 吃掉浏览器原生菜单，两条链不打架。
    const onContextMenu = (e: MouseEvent) => {
      const id = panelIdOf(e.target);
      if (!id) return;
      e.preventDefault();
      setMenu({ x: e.clientX, y: e.clientY, panelId: id });
    };
    // B32：双击 tab＝保持打开（VS Code 同款——预览格斜体转正；非预览格 pinPreview no-op）。
    const onDblClick = (e: MouseEvent) => {
      const id = panelIdOf(e.target);
      if (!id) return;
      pinPreview(id);
    };
    host.addEventListener('mousedown', onMouseDown);
    host.addEventListener('contextmenu', onContextMenu);
    host.addEventListener('dblclick', onDblClick);
    return () => {
      host.removeEventListener('mousedown', onMouseDown);
      host.removeEventListener('contextmenu', onContextMenu);
      host.removeEventListener('dblclick', onDblClick);
    };
  }, [api, containerRef]);

  // 菜单项（VS Code 顺序：关闭 → 关闭其他 → 关闭右侧 → 全部关闭）。run 全走 dockview API：
  // 单格 panel.api.close()；关闭其他/右侧先 filter/slice **快照**再逐格关（group.panels 是活
  // getter——边遍历边关＝数组变形，内建 closeRight 同款快照纪律，dist 实读）。
  //  id＝R241 稳定锚（data-vv-item 渲染链由 ContextMenu.tsx 钉住），活闸按它认项，⛔ 按上屏文案。
  const panel = menu ? api?.getPanel(menu.panelId) : undefined;
  let items: ContextMenuItem[] = [];
  if (menu && panel && api) {
    // B16：组界定与快照算子上提 closePanels（命令注册表同调一颗——本菜单只算「右侧有没有」的禁用态）。
    const right = rightOfGroup(panel);
    // B5a：复制路径族的路径真源（⛔ 每颗各算一遍）。
    const rel = panelRelPath(panel);
    items = [
      // B32：预览格才有「保持打开」（VS Code 同款条件项——转正即摘旗，斜体回正）。
      ...(isPreview(panel.id) ? [{ id: 'tab-keep-open', label: t('保持打开'), action: () => pinPreview(panel.id) }] : []),
      // R422：四项全过 closeGuard——脏格（标题 ●）逐个弹问（一颗一 dialog），取消/保存不成＝
      // 中止整批；干净格直关。收口仍是 dockview api.close()（执行器内按 id 重查快照，
      // dialog 等待期间格可能已被别的链关掉）。
      { id: 'tab-close', label: t('关闭'), action: () => { void closePanelsGuarded([panel], () => panel.api.close()); } },
      // 关闭其他：同 group 其余全关（⛔ 把别的 group 的格也关了）。仅剩一格时 no-op 不禁用——
      // VS Code/dockview 内建同款（dist buildBuiltInTabItem 的 closeOthers 无 disabled 分支）。
      { id: 'tab-close-others', label: t('关闭其他'), action: () => closePanelsWithGuard(api, othersOfGroup(panel)) },
      // 关闭右侧：同 group 该 tab 右侧全关。无右侧 tab＝**禁用不隐藏**——VS Code 与 dockview 内建
      // closeRight 同款（dist：index >= group.panels.length - 1 时 disabled）：菜单形状稳定，
      // 隐藏＝每次右键菜单项跳位（肌肉记忆炸）；灰着＝看得见够不着，语义诚实。
      { id: 'tab-close-right', label: t('关闭右侧'), disabled: right.length === 0, action: () => closePanelsWithGuard(api, right) },
      // 全部关闭：全窗**所有** panel（api.panels 跨 group 含浮动组）——⛔ 误用 group.panels（那
      // 是内建 'closeAll' 的语义，只关本组）。pinned 死过滤已随算子同摘（closePanels.ts T3 注——
      // isPinned 恒 false，过滤是恒真死逻辑；日后开固定功能补回挡枪）。
      { id: 'tab-close-all', label: t('全部关闭'), action: () => closePanelsWithGuard(api, allPanels(api)) },
      // B22 固定/取消固定已摘除（87ece88 实证：community dockview 8.8 无 PinnedTabs module——
      //  panel.api.setPinned 走 module-gated 入口＝**no-op**＝死钮；pinnedTabs.enabled 同摘＝console
      //  报错与 tab 渲染病〔r163c/r164 全红实证〕。pin 本体 community 上是死的——死钮 ⛔ 上架
      //  〔父会话裁决：摘掉——死钮比没有更坏，用户点了没反应会以为坏了〕）。
      // B5a：复制路径族（VS Code tab 菜单的「这东西在盘上哪儿」段——sep 后两颗；无路径格＝禁用不隐藏）。
      // 写板失败/工程根缺席＝toast 照实说（⛔ 静默装成功）；成功静默（VS Code 同款⛔ 弹回执刷存在感）。
      { label: '---' },
      {
        id: 'tab-copy-path', label: t('复制路径'), disabled: rel === null,
        action: () => {
          if (!rel) return;
          if (!projectRoot) { showNotice(t('没能问到工程目录，复制不了绝对路径。'), { severity: 'warn' }); return; }
          void copyText(absPath(projectRoot, rel)).catch((e) => showNotice(t('没能写进剪贴板：') + why(e), { severity: 'error' }));
        },
      },
      {
        id: 'tab-copy-rel-path', label: t('复制相对路径'), disabled: rel === null,
        action: () => {
          if (!rel) return;
          void copyText(rel).catch((e) => showNotice(t('没能写进剪贴板：') + why(e), { severity: 'error' }));
        },
      },
    ];
  }

  // 面板查不到（菜单开着时被中键关掉）＝菜单自散（渲染 null；下一次右键重新摆）。坐标夹紧/视口
  // 滚动/Esc 关/外点关都归 ContextMenu（两用先例 R369、三用本刀——样式/键鼠行为一处主人）。
  if (!menu || !panel) return null;
  return <ContextMenu x={menu.x} y={menu.y} menuId="ide-tab-menu" items={items} onClose={() => setMenu(null)} />;
}
