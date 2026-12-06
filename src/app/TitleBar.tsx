import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as RKeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { getCurrentWindow } from '@tauri-apps/api/window';   // R380：真拖拽（startDragging——VS Code 同款抓哪儿都能拖）

import { t } from '../i18n';
import { bridgeStatus, desktopInvoke, isDesktopShell, type ShellStatus } from '../lib/host/desktop';
// R667e（c27）：菜单项执行完的还焦兜底——活动源码格有主时回格（⛔ 落 body）。
import { focusActiveEditor } from './workbenchFocus';
import { getVsCodeApiOrNull } from '../lib/host/vscodeHost';
// 批次 A1：两级菜单不再手写两份数组——「文件/查看」项由命令注册表派生（勾态/when/分节线都在名册声明）。
import { toMenuEntries, type CommandContext } from './commands';
import { toAriaShortcut } from './commands/keybindings';
// R561：下拉自己也是 Esc 消费者（与 ContextMenu/SettingsWorkbench 同族第八颗——判据见 keyboardGuards 档头）。
import { claimEsc, escBelongsTo, releaseEsc } from './keyboardGuards';
import { showNotice } from './notice';
import { errorText } from './errorText';

/** 标题栏下拉在 Esc 台账里的名字（一颗账管四族菜单：同一时刻只可能开着 `open` 那一颗）。 */
const TB_MENU_ESC_ID = 'ide-titlebar-menu';

/** 真·窗口 API 在场判定：getCurrentWindow 读 `__TAURI_INTERNALS__.metadata.currentWindow`（v2 内管），
 *  而假宿主只 mock `__TAURI__`（invoke 形状）——isDesktopShell 认前者，窗口内管缺席 ⇒ 批次⑧ 九颗
 *  假宿主闸（r164/r163c/r195/r369/r370/r401/r402/r115/r135）当场炸壳的共因。本文件所有
 *  getCurrentWindow 调用点⛔ 裸调，先过这道闸（真桌面壳内管必在场，判定不改变桌面行为）。 */
const hasWindowApi = (): boolean => {
  try {
    return !!(window as unknown as { __TAURI_INTERNALS__?: { metadata?: { currentWindow?: { label?: string } } } })
      .__TAURI_INTERNALS__?.metadata?.currentWindow;
  } catch { return false; }
};

/**
 * R362／#202：自绘标题栏（35px・VS Code Dark Modern 形・decorations off 后系统框退役）——IdeShell 框架的一行：
 * 左＝菜单栏（真功能下拉：「文件」「查看」——⛔ 编 VS Code 那排「编辑/转到/运行/终端」假菜单）｜
 * 中＝command center 形（工程名・真搜索＝P1 的 cmdk 刀，本刀诚实占位：⛔ 画成可点按钮而无动作）｜
 * 右＝窗口控制三颗（vvh_window_control command）。
 * 「查看」菜单＝真 toggle（资源管理器/AI 面板/底面板〔R382「切换问题面板」〕带勾态）＋切换主题（IdeShell 主题档位主人）。
 * 批次 A1：props 从八颗散装（三 bool＋四回调＋palette 回调）收成一颗 ctx——菜单项＝注册表投影，
 * 与命令面板/全局键位同一张名册（⛔ 第二份菜单真相：R422 之前菜单/数组/键表三处各写各的）。
 * ⚠ `window.__TAURI__` 只经 desktop.ts 的 desktopInvoke 摸（R166 纪律）；图标＝@vscode/codicons（⛔ lucide）。
 */

/** 八根菜单（文件/编辑/选择/查看/转到/运行/终端/帮助——c7 扩形后账；⚠ ide.css:941 那句「四颗」＝设置遮罩批旧账未随）
 *  的项——每颗都是真功能（⛔ 假菜单项）；checked＝toggle 的勾态（R666y c22＝开单那刻现读形）。 */
interface MenuEntry { label: string, action?: () => void, separator?: boolean, checked?: boolean, accelerator?: string }

/* R371：正主已修（main.rs strip_verbatim），代擦留作防御。R421 测试面：两颗纯 helper 提到模块级
   （行为逐字不变）——`plain` 擦 `\\?\` verbatim 前缀、`projectBasename` 念工程名（command center 那格）。 */
export const plain = (p: string) => p.replace(/^\\\\\?\\/, '');
export const projectBasename = (root: string): string => root.split(/[\\/]/).filter(Boolean).pop() || root;

/** 批次③ a11y：菜单行键盘裁决（VS Code 菜单行为——↑↓ 环绕、Home/End 首尾；其余键 null＝不动）。
 *  cur<0（焦点不在行上）＝ArrowDown→0、ArrowUp→末。纯函数上提给单测直跑（R421 同款测试面）。 */
export function menuNavIndex(key: string, cur: number, n: number): number | null {
  if (n <= 0) return null;
  switch (key) {
    case 'ArrowDown': return cur < 0 ? 0 : (cur + 1) % n;
    case 'ArrowUp': return cur < 0 ? n - 1 : (cur - 1 + n) % n;
    case 'Home': return 0;
    case 'End': return n - 1;
    default: return null;
  }
}

/** B5c：窗口标题拼形（VS Code「{dirty ●}{活动编辑器} - {工程名}」——无活动格＝只念工程名）。
 *  纯函数上提给单测直跑（menuNavIndex 同款测试面）。 */
export function formatWindowTitle(activeTitle: string | null, activeDirty: boolean, project: string): string {
  if (!activeTitle) return project;
  return `${activeDirty ? '● ' : ''}${activeTitle} - ${project}`;
}

/** R452／#221（中②）：Alt+F／Alt+V 开「文件/查看」菜单——标题钮文案「文件(F)／查看(V)」括注的
 *  兑现腿（VS Code Windows 同款）。R466（用户验收⑤）菜单扩四颗后同样认 Alt+T／Alt+H（「终端(T)／
 *  帮助(H)」括注的兑现腿；键位表 Alt 系只有 Alt+←/→/Z，纯 Alt+t/h 无冲突）。纯函数上提给单测直跑
 *  （menuNavIndex 同款测试面）；接线在组件内的 window keydown（标题钮没焦点也要应）。
 *  带 ctrl/meta/shift＝null（⛔ 抢注册表组合键）；其余键＝null（⛔ 拦截不认识的键）。 */
// R666c（c4・IDE 基线）：edit 组入列——此前菜单栏只有 文件/查看/终端/帮助 四颗，
// 撤销/重做/剪贴板/全选/查找/替换全数菜单不可达（审计在册轻罪「Edit 菜单族⛔」；
// VS Code 基线＝五根，Edit 是第二根）。访问键 Alt+E（menuAccessKey 同族）。
// R666j（c7・VS Code 环对照）：补 Selection(S)/Go(G)/Run(R) 三根——全选/列选择/后退前进/
// 转到符号·行·括号/切格/重编译·仿真启停全在册却只键/palette 可达＝菜单面整族失踪（同 c4 病）。
export type MenuId = 'file' | 'edit' | 'selection' | 'view' | 'go' | 'run' | 'terminal' | 'help';
/** ←→ 环形邻接序（菜单栏左→右实况；旧形 file⇄view/terminal⇄help 两对＝三颗对开缝的补丁形，
 *  五根入列后统一走数组环——跨「查看↔终端」也连得上；八根照 VS Code 位序环）。 */
export const MENU_ORDER: readonly MenuId[] = ['file', 'edit', 'selection', 'view', 'go', 'run', 'terminal', 'help'];
export function menuAccessKey(e: { altKey: boolean; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; key: string }): MenuId | null {
  if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return null;
  if (e.key === 'f' || e.key === 'F') return 'file';
  if (e.key === 'e' || e.key === 'E') return 'edit';
  if (e.key === 's' || e.key === 'S') return 'selection';
  if (e.key === 'v' || e.key === 'V') return 'view';
  if (e.key === 'g' || e.key === 'G') return 'go';
  if (e.key === 'r' || e.key === 'R') return 'run';
  if (e.key === 't' || e.key === 'T') return 'terminal';
  if (e.key === 'h' || e.key === 'H') return 'help';
  return null;
}
/** R856：标题栏下拉的水平落点——先右夹 4px，再左夹 4px；窄档（280）菜单不左右出屏。 */
export function clampMenuLeft(left: number, width: number, viewportWidth: number, margin = 4): number {
  let x = left;
  if (x + width > viewportWidth - margin) x = viewportWidth - margin - width;
  if (x < margin) x = margin;
  return x;
}

export default function TitleBar({ ctx, activeTitle = null, activeDirty = false }: {
  ctx: CommandContext;
  /** B5c：活动格标题（已剥 `● ` 前缀——前缀还原成脏点由本壳画）。 */
  activeTitle?: string | null;
  /** B5c：活动格脏点（SourcePanel syncDirtyTitle 的 `● ` 前缀契约）。 */
  activeDirty?: boolean;
}) {
  const [open, setOpen] = useState<MenuId | null>(null);
  const [rootPath, setRootPath] = useState<string | null>(null);
  const [maximized, setMaximized] = useState(false);   // R422：最大化钮图标态（⛔ 静态写死 chrome-maximize 的谎）
  // 工程名（command center 那格念 basename）：bridgeStatus 有界轮询到桥亮为止（同 Home 那套口径）。
  useEffect(() => {
    if (!isDesktopShell()) return;
    let live = true;
    const poll = setInterval(() => {
      if (!getVsCodeApiOrNull()) return;
      clearInterval(poll);
      bridgeStatus().then((s: ShellStatus) => { if (live) setRootPath(s.projectRoot || null); })
        .catch(() => { if (live) setRootPath(null); });
    }, 120);
    const kill = setTimeout(() => clearInterval(poll), 4000);
    return () => { live = false; clearInterval(poll); clearTimeout(kill); };
  }, []);
  // 换根即重读（批次⑮／§6-B 的 root-swapped 事件腿）：起手那颗 poll 只管「桥亮那一拍」——
  //  同窗换根后树/格都经 IdeShell 的 applyRootSwap 刷新了，这颗名若不订阅＝永远停在旧根
  //  （2026-11-06 DT-2 C 路实锤：swap ok＋桥回新根，TitleBar 仍念旧根名）。⛔ 整页 reload 掩盖。
  useEffect(() => {
    if (!isDesktopShell()) return;
    const onSwap = (e: MessageEvent) => {
      const d = e.data as { vvh?: string; op?: string; kind?: string } | null;
      if (!d || d.vvh !== 'push' || d.op !== 'fsChanged' || d.kind !== 'root-swapped') return;
      bridgeStatus().then((s: ShellStatus) => setRootPath(s.projectRoot || null)).catch(() => { /* 重读失败＝留旧名，下一事件再试 */ });
    };
    window.addEventListener('message', onSwap);
    return () => window.removeEventListener('message', onSwap);
  }, []);
  // 点外部关菜单（开着时挂一次全局监听，关了就摘——下拉菜单的基本礼貌）。
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [open]);
  // R667e（c27）：开单前的焦点主人——菜单项执行完若焦点丢了（菜单钮卸载⇒body），按它还焦；
  //  ⛔ 记标题栏自己的钮（鼠标开单时 activeElement 已是钮，不是用户以为的编辑器）。
  //  点击路径在 onPointerDown 先记（浏览器把焦点挪到钮之前），Alt 访问键路径在 setOpen 前记。
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const rememberReturnFocus = (): void => {
    const el = document.activeElement;
    if (el instanceof HTMLElement && el !== document.body && el !== document.documentElement && !el.closest('.ide-titlebar')) {
      returnFocusRef.current = el;
    }
  };
  /** 菜单项 action 跑完后：动作自己接了焦点（palette/dialog/输入框）＝不动；仍是 body/根＝
   *  还开单前主人，主人已卸载⇒活动源码格，再不成⇒触发钮（⛔ 键盘悬空在 body）。 */
  const restoreFocusAfterMenuAction = (trigger: HTMLButtonElement | null): void => {
    window.setTimeout(() => {
      const now = document.activeElement;
      if (now && now !== document.body && now !== document.documentElement) return;
      const back = returnFocusRef.current;
      if (back?.isConnected) { back.focus(); return; }
      if (!focusActiveEditor() && trigger?.isConnected) trigger.focus();
    }, 0);
  };
  // R561（真机起屏现读 C2 那一拍）：开着设置面真点「文件」开下拉，再按一颗 Esc——下拉与**整面设置页**
  // 一起没了（下拉缺席 Esc 在场台账，底下那层的守卫照判"最顶报到者＝我"，把归下拉那一颗也吃了）。
  // ⇒ 下拉开＝报到、关＝销账，与 palette/quickInput/右键菜单同族：在场账管的是 zen 的 window capture
  // （它先于目标触发，只认在场判据＝R531·U7），同一颗事件的两层互斥靠 onMenuKeys 就地消费。
  useEffect(() => {
    if (!open) return;
    claimEsc(TB_MENU_ESC_ID);
    return () => releaseEsc(TB_MENU_ESC_ID);
  }, [open]);
  // R452／#221（中②）：Alt+F／Alt+V 开对应菜单（标题钮括注 (F)/(V) 的兑现腿——window 级：
  // 标题钮没焦点也要应；下拉内的键盘链〔onMenuKeys〕管不到按钮外）。命中即 preventDefault
  // （⛔ 浏览器默认再抢一口）。
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const m = menuAccessKey(e);
      if (!m) return;
      e.preventDefault();
      rememberReturnFocus();   // R667e：Alt 开单前那口焦点（通常是编辑器/AI 输入框）
      setOpen(m);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  // R422：最大化图标态——Rust 侧 vvh_window_control 真 toggle 窗口，前端此前写死 chrome-maximize（假）。
  //   订 Tauri onResized（最大化/还原都动尺寸）同步 isMaximized()；⛔ 轮询 IPC。非桌面壳（浏览器 dev）无 Tauri 窗口 API ⇒ 不订。
  useEffect(() => {
    if (!isDesktopShell() || !hasWindowApi()) return;   // 假宿主无窗口内管（见 hasWindowApi 档头）
    let live = true;
    const win = getCurrentWindow();
    const sync = (): void => {
      win.isMaximized().then((v) => { if (live) setMaximized(v); }).catch(() => undefined);   // ⛔ 吞错＝图标停在缺省态（可接受的降级，非无声失败——窗没真变）
    };
    sync();
    const un = win.onResized(sync);
    return () => { live = false; void un.then((f) => f()).catch(() => undefined); };
  }, []);
  // 批次 A1：菜单＝注册表投影（menu 字段声明归属与排序；when 过滤〔如 project.reopen 要有工程〕、
  // 勾态〔isChecked〕、分节线〔separatorBefore〕都在名册那颗纯函数里——本文件⛔ 再列一遍菜单真相）。
  // R466（用户验收⑤）：「文件/查看」之外补「终端(T)」「帮助(H)」两颗（项全由名册派生——真通道见 definitions.ts）。
  const fileMenu: MenuEntry[] = toMenuEntries('file', ctx);
  const editMenu: MenuEntry[] = toMenuEntries('edit', ctx);   // R666c（c4）：Edit 族投影（名册派生——⛔ 本文件列真相）
  const selectionMenu: MenuEntry[] = toMenuEntries('selection', ctx);   // R666j（c7）
  const viewMenu: MenuEntry[] = toMenuEntries('view', ctx);
  const goMenu: MenuEntry[] = toMenuEntries('go', ctx);                  // R666j（c7）
  const runMenu: MenuEntry[] = toMenuEntries('run', ctx);                // R666j（c7）
  const terminalMenu: MenuEntry[] = toMenuEntries('terminal', ctx);
  const helpMenu: MenuEntry[] = toMenuEntries('help', ctx);
  // R381：中框点击＝开命令面板（VS Code 同款；Ctrl+Shift+P 经注册表走同一颗 workbench.paletteCommands）。
  const onOpenPalette = (): void => ctx.openPalette('commands');
  // 批次③ a11y：菜单键盘链（VS Code 行为——标题钮 ↓/Enter 开且焦点进首行；行内 ↑↓/Home/End 环绕、
  // ←→ 跳相邻菜单并开之、Esc 关且焦点**归还标题钮**；⛔ 发明新交互）。
  const titleRefs = useRef<Record<MenuId, HTMLButtonElement | null>>({ file: null, edit: null, selection: null, view: null, go: null, run: null, terminal: null, help: null });
  const dropRef = useRef<HTMLDivElement | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);
  const stripRef = useRef<HTMLDivElement | null>(null);
  // R920：窄窗（320/280）下 .tb-left 只剩 142/102px，8 根菜单排到 512px，后面的「选择…帮助」
  // 被 overflow 裁掉；滚动条又被藏了，鼠标滚轮落在标题栏只滚页面不滚菜单＝鼠路彻底到不了。
  // 这里把纵向滚轮翻译成横滚（仅确有横溢时），触控板横向手势仍走原生；下拉是 portal（R856）不受影响。
  useEffect(() => {
    const el = stripRef.current;
    if (!el) return;
    const sync = (): void => {
      el.dataset.overflow = el.scrollWidth > el.clientWidth ? '1' : '0';
      el.dataset.atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 1 ? '1' : '0';
    };
    const onWheel = (e: WheelEvent): void => {
      if (el.scrollWidth <= el.clientWidth) return;
      if (Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
      const before = el.scrollLeft;
      el.scrollLeft = before + e.deltaY;
      if (el.scrollLeft !== before) e.preventDefault();
      sync();
    };
    sync();
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('scroll', sync, { passive: true });
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('scroll', sync);
      ro.disconnect();
    };
  }, []);
  // R856：.tb-left 是 overflow-x:auto 的横滚条（overflow-y 被算成 auto），窄宽下 focus 首行/
  // 方向键移焦会把标题栏自己纵向滚 39px（菜单顶到 y=-3.9、首行被裁）；280 档菜单还会右溢。
  // 现在下拉 portal 到标题栏根（fixed 逃出 .tb-left 裁剪），开单后按触发钮 rect 定位并夹回 4px 边距。
  useLayoutEffect(() => {
    if (!open) return;
    const el = dropRef.current;
    const tr = titleRefs.current[open];
    if (!el || !tr) return;
    const place = (): void => {
      const b = tr.getBoundingClientRect();
      // 量宽前先藏起来：万一 portal 节点被复用、上一轮 inline visible 还在，
      // 这行保证改 left/top 的中间态不会被画出来。
      el.style.visibility = 'hidden';
      el.style.left = '0px';
      const w = el.getBoundingClientRect().width;
      el.style.top = `${b.bottom + 5}px`;
      el.style.left = `${clampMenuLeft(b.left, w, window.innerWidth)}px`;
      // R1038：.tb-dropdown 缺省 visibility:hidden——定位写完再露，⛔ 让首帧的 left:0/top:0
      // 在左上角闪一下（真窗点菜单的可感知闪帧）。
      el.style.visibility = 'visible';
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    dropRef.current?.querySelector<HTMLButtonElement>('button:not([disabled])')?.focus({ preventScroll: true });
  }, [open]);
  const focusableRows = (): HTMLButtonElement[] =>
    Array.from(dropRef.current?.querySelectorAll<HTMLButtonElement>('button:not([disabled])') ?? []);
  const onMenuKeys = (e: RKeyboardEvent): void => {
    if (e.key === 'Escape') {
      // 台账守卫（R561 同族）：更上层消费者后开＝这颗 Esc 归它，下拉⛔ 连坐。
      if (!escBelongsTo(TB_MENU_ESC_ID)) return;
      // 就地吃掉这一颗：报到⛔ 够——React 把 effect 清理（销账）赶在事件冒泡到 window 之前跑完，
      // 底下那层（SettingsWorkbench 的 window 监听）再问台账时账已空，照判"最顶＝我"＝两层一起关
      // （r-f12 [7f] 首跑现读：drop:false 且 overlay:false）。stopPropagation＝确定性消费（native
      // 事件随合成一起停，IdeShell 的 MRU 循环收口同族）；账照旧留＝zen 的 window capture 先于目标
      // 触发，那一头只认在场账（R531·U7）。
      e.preventDefault();
      e.stopPropagation();
      const k = open;
      setOpen(null);
      if (k) titleRefs.current[k]?.focus();   // 焦点归还触发件（硬指标——⛔ 关完掉回 body）
      return;
    }
    if (e.key === 'Tab') {
      // R667e（c27）：Tab/Shift+Tab＝收单回触发钮（VS Code 菜单⛔ 把焦点留在浮层里）。
      //  旧形：Tab 在行间移焦、菜单照开——焦点可一路走出下拉，浮层却悬在屏上。
      e.preventDefault();
      e.stopPropagation();
      const k = open;
      setOpen(null);
      if (k) titleRefs.current[k]?.focus();
      return;
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      // R466（用户验收⑤）菜单扩四颗：←→ 仍按对开（file⇄view／terminal⇄help 两对）——
      // 换菜单＝开对面那颗，effect 把焦点送进首行（VS Code 同款）。
      // R666c（c4）：edit 入列后两对补丁形换 MENU_ORDER 环（五根左→右邻接循环＝VS Code 实况）。
      if (!open) return;
      const i = MENU_ORDER.indexOf(open);
      if (i < 0) return;
      setOpen(MENU_ORDER[(i + (e.key === 'ArrowRight' ? 1 : MENU_ORDER.length - 1)) % MENU_ORDER.length]);
      return;
    }
    const rows = focusableRows();
    const next = menuNavIndex(e.key, rows.indexOf(document.activeElement as HTMLButtonElement), rows.length);
    if (next !== null) { e.preventDefault(); rows[next]?.focus({ preventScroll: true }); }
  };
  const menu = (id: MenuId, title: string, entries: MenuEntry[]) => (
    <div className="tb-menu" key={id}>
      <button type="button" className={'tb-menu-title' + (open === id ? ' tb-menu-open' : '')}
        data-titlebar-menu-btn={id}   // R589（F）：四颗根钮此前**没有任何 data 钩子**（真窗 tabwalk 链 11–14：
                                       // `hook/ds` 与 `aria` 全空）＝台架与测试只能按中文文本「文件(F)」认它，
                                       // 换 en 壳必失效——同 R582 那颗「发送」钮的形状。纯钩子，⛔ 动文案/助记。
        ref={(el) => { titleRefs.current[id] = el; }}
        aria-haspopup="menu" aria-expanded={open === id}
        aria-controls={open === id ? `vv-tb-menu-${id}` : undefined}
        onPointerDown={rememberReturnFocus}
        onMouseEnter={() => { if (open && open !== id) setOpen(id); }}   // R667e：开着单扫过邻根＝换单（VS Code 同款）
        onClick={(e) => { e.stopPropagation(); rememberReturnFocus(); setOpen(open === id ? null : id); }}
        onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(id); } }}>
        {title}
      </button>
      {open === id && createPortal((
        <div className="tb-dropdown" data-titlebar-menu={id} id={`vv-tb-menu-${id}`} ref={dropRef} role="menu" aria-label={title} onKeyDown={onMenuKeys}>
          {entries.map((entry, i) => entry.separator
            ? <div className="tb-sep" key={`sep${i}`} role="separator" />
            : (
              <button type="button" className="tb-menu-item" key={entry.label}
                role={entry.checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
                aria-checked={entry.checked}
                aria-keyshortcuts={toAriaShortcut(entry.accelerator)}
                // R667e（c27）：指针扫过＝焦点跟到该行（原生菜单同款）——旧形 hover 只上色、
                //  焦点仍钉首行，Enter 会跑错命令（悬停「保存当前文件」却执行「新建窗口」）。
                onMouseEnter={(e) => { e.currentTarget.focus({ preventScroll: true }); }}
                onClick={() => {
                  const trigger = titleRefs.current[id];
                  setOpen(null);
                  entry.action?.();
                  restoreFocusAfterMenuAction(trigger);
                }}>
                <span className={'tb-menu-check' + (entry.checked ? ' codicon codicon-check' : '')} aria-hidden="true" />
                <span className="tb-menu-label" title={entry.label}>{entry.label}</span>
                {/* R666p（c13）：右对齐键位窗（VS Code 菜单行同款）——键位腿在 menuProjections
                    与 palette 同一颗主人（覆盖单串赢・主键一幅面孔・also 次键⛔ 渗）。 */}
                {entry.accelerator ? <span className="tb-menu-accel">{entry.accelerator}</span> : null}
              </button>
            ))}
        </div>
      ), barRef.current ?? document.body)}
    </div>
  );
  // R380 拖拽正主：data-tauri-drag-region 的判定只看 e.target 本身——标题栏被菜单/中框/按钮
  // 三块子件铺满 ⇒ 可拖面≈0（用户实测拖不动）。改手动 startDragging（VS Code 同款）：抓除交互件外的
  // 任意点都能拖；双击空白 toggle 最大化。core:default 已含 core:window:allow-start-dragging。
  const dragGap = (target: EventTarget | null): boolean => {
    const el = target as HTMLElement | null;
    if (!el) return false;
    // R1036：下拉是 portal 到标题栏的兄弟层，不在 .tb-menu 里；旧选择器只排 button，
    // 菜单空白/分隔线/滚动条一按就走 startDragging（真窗拖滚动条＝整窗跟着跑）。
    return !el.closest('button, .tb-menu, .tb-dropdown, [data-titlebar-command-center], a, input, select, textarea');
  };
  const onBarPointerDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (e.button !== 0 || !dragGap(e.target) || !hasWindowApi()) return;
    getCurrentWindow().startDragging().catch((err: unknown) => {
      console.error('[TitleBar] startDragging 被拒：', err);
      // ACL 拒单/窗口内管缺席时用户只会觉得「拖不动」——必须给一句可行动的回执。
      showNotice(t('标题栏拖动失败：{msg}', { msg: errorText(err, 120) }), { severity: 'warn' });
    });
  };
  const onBarDoubleClick = (e: React.MouseEvent<HTMLDivElement>): void => {
    if (!dragGap(e.target)) return;
    desktopInvoke('vvh_window_control', { op: 'maximize' });
  };
  const windowTitle = formatWindowTitle(activeTitle, activeDirty, rootPath ? projectBasename(rootPath) : 'Verilog Visualizer');
  return (
    <div className="ide-titlebar" data-titlebar-root role="banner" aria-label={t('标题栏')} ref={barRef} onPointerDown={onBarPointerDown} onDoubleClick={onBarDoubleClick}>
      <div className="tb-left" ref={stripRef}>
        {menu('file', t('文件(F)'), fileMenu)}
        {menu('edit', t('编辑(E)'), editMenu)}   {/* R666c（c4）：Edit 根（Alt+E・项全由名册派生） */}
        {menu('selection', t('选择(S)'), selectionMenu)}   {/* R666j（c7）：Selection 根（VS Code 位三） */}
        {menu('view', t('查看(V)'), viewMenu)}
        {menu('go', t('转到(G)'), goMenu)}   {/* R666j（c7）：Go 根（导航/转到族——键全在册，补菜单面） */}
        {menu('run', t('运行(R)'), runMenu)}   {/* R666j（c7）：Run 根（本产品＝画布编译/仿真域） */}
        {/* R466（用户验收⑤）：菜单栏扩展——终端/帮助两颗（括注字母＝Alt+T/Alt+H 访问键，menuAccessKey 同族）。 */}
        {menu('terminal', t('终端(T)'), terminalMenu)}
        {menu('help', t('帮助(H)'), helpMenu)}
      </div>
      {/* command center 形：念工程名（basename）——R381 起可点＝开命令面板（Ctrl+Shift+P 同一颗；⛔ 死 div 回潮）。
          B5c：有活动格＝「● name - 工程名」（VS Code 窗口标题形；脏点随 syncDirtyTitle 的 ● 契约）。 */}
      <button type="button" className="tb-command-center" data-titlebar-command-center
        title={t('命令面板（Ctrl+Shift+P）')} aria-label={`${windowTitle}，${t('命令面板（Ctrl+Shift+P）')}`} aria-keyshortcuts="Control+Shift+P" onClick={onOpenPalette}>
        <span className="codicon codicon-search" aria-hidden="true" />
        <span className="tb-cc-name" title={windowTitle}>{windowTitle}</span>
      </button>
      <div className="tb-right">
        {/* 批次③：图标钮给可读名（title 只喂鼠标；读屏认 aria-label——VS Code 窗口钮同款语义）。
            R582：三颗窗控钮**不进 Tab 序**（`tabIndex={-1}`）——真窗实测（p101 gate `tabwalk`）
            从 AI 面板一路 Tab 会走到「最小化 → 最大化 → 关闭」，回车即关程序＝键盘路径上的破坏性动作。
            Windows 惯例＝标题栏按钮由鼠标与系统快捷键（Alt+F4／Win）负责；⛔ 顺手 aria-hidden（读屏照常念）。 */}
        <button type="button" className="tb-win-btn" data-titlebar-minimize tabIndex={-1} title={t('最小化')} aria-label={t('最小化')}
          onClick={() => desktopInvoke('vvh_window_control', { op: 'minimize' })}><span className="codicon codicon-chrome-minimize" aria-hidden="true" /></button>
        <button type="button" className="tb-win-btn" data-titlebar-maximize tabIndex={-1} title={t('最大化/还原')} aria-label={t('最大化/还原')}
          onClick={() => desktopInvoke('vvh_window_control', { op: 'maximize' })}><span className={`codicon codicon-${maximized ? 'chrome-restore' : 'chrome-maximize'}`} aria-hidden="true" /></button>
        <button type="button" className="tb-win-btn tb-win-close" data-titlebar-close tabIndex={-1} title={t('关闭')} aria-label={t('关闭')}
          onClick={() => desktopInvoke('vvh_window_control', { op: 'close' })}><span className="codicon codicon-chrome-close" aria-hidden="true" /></button>
      </div>
    </div>
  );
}
