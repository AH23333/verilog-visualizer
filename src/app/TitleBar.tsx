import { useEffect, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';   // R380：真拖拽（startDragging——VS Code 同款抓哪儿都能拖）
import { t } from '../i18n';
import { bridgeStatus, desktopInvoke, isDesktopShell, type ShellStatus } from '../lib/host/desktop';
import { getVsCodeApiOrNull } from '../lib/host/vscodeHost';

/**
 * R362／#202：自绘标题栏（35px・VS Code Dark Modern 形・decorations off 后系统框退役）——IdeShell 框架的一行：
 * 左＝菜单栏（真功能下拉：「文件」「查看」——⛔ 编 VS Code 那排「编辑/转到/运行/终端」假菜单）｜
 * 中＝command center 形（工程名・真搜索＝P1 的 cmdk 刀，本刀诚实占位：⛔ 画成可点按钮而无动作）｜
 * 右＝窗口控制三颗（vvh_window_control command）。
 * 「查看」菜单＝真 toggle（资源管理器/AI 面板/底面板〔R382「切换问题面板」〕带勾态）＋切换主题（IdeShell 主题档位主人）。
 * ⚠ `window.__TAURI__` 只经 desktop.ts 的 desktopInvoke 摸（R166 纪律）；图标＝@vscode/codicons（⛔ lucide）。
 */

/** 「文件」「查看」两颗菜单的项——每颗都是真功能（⛔ 假菜单项）；checked＝「查看」那排 toggle 的勾态。 */
interface MenuEntry { label: string, action?: () => void, separator?: boolean, checked?: boolean }

/* R371：正主已修（main.rs strip_verbatim），代擦留作防御。R421 测试面：两颗纯 helper 提到模块级
   （行为逐字不变）——`plain` 擦 `\\?\` verbatim 前缀、`projectBasename` 念工程名（command center 那格）。 */
export const plain = (p: string) => p.replace(/^\\\\\?\\/, '');
export const projectBasename = (root: string): string => root.split(/[\\/]/).filter(Boolean).pop() || root;

export default function TitleBar({ sideOpen, auxOpen, panelOpen, onToggleSide, onToggleAux, onTogglePanel, onToggleTheme, onOpenPalette }: {
  sideOpen: boolean,
  auxOpen: boolean,
  panelOpen: boolean,          // R382：底面板（问题/输出）勾态——IdeShell 的 panelOpen 同一颗
  onToggleSide: () => void,
  onToggleAux: () => void,
  onTogglePanel: () => void,   // R382：与活动栏「面板」钮／命令面板 view.panel／Ctrl+J 同一颗 toggle
  onToggleTheme: () => void,
  onOpenPalette: () => void,   // R381：中框点击＝开命令面板（VS Code 同款；Ctrl+Shift+P 同一颗）
}) {
  const [open, setOpen] = useState<'file' | 'view' | null>(null);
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
  // 点外部关菜单（开着时挂一次全局监听，关了就摘——下拉菜单的基本礼貌）。
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [open]);
  // R422：最大化图标态——Rust 侧 vvh_window_control 真 toggle 窗口，前端此前写死 chrome-maximize（假）。
  //   订 Tauri onResized（最大化/还原都动尺寸）同步 isMaximized()；⛔ 轮询 IPC。非桌面壳（浏览器 dev）无 Tauri 窗口 API ⇒ 不订。
  useEffect(() => {
    if (!isDesktopShell()) return;
    let live = true;
    const win = getCurrentWindow();
    const sync = (): void => {
      win.isMaximized().then((v) => { if (live) setMaximized(v); }).catch(() => undefined);   // ⛔ 吞错＝图标停在缺省态（可接受的降级，非无声失败——窗没真变）
    };
    sync();
    const un = win.onResized(sync);
    return () => { live = false; void un.then((f) => f()).catch(() => undefined); };
  }, []);
  const fileMenu: MenuEntry[] = [
    { label: t('打开工程文件夹…'), action: () => desktopInvoke('vvh_open_project') },
    ...(rootPath ? [{ label: t('在新窗口打开当前工程目录'), action: () => desktopInvoke('vvh_open_project', { root: plain(rootPath) }) }] : []),
    { label: '', separator: true },
    { label: t('关闭窗口'), action: () => desktopInvoke('vvh_window_control', { op: 'close' }) },
  ];
  const viewMenu: MenuEntry[] = [
    { label: t('资源管理器'), action: onToggleSide, checked: sideOpen },
    { label: t('AI 面板'), action: onToggleAux, checked: auxOpen },
    { label: t('切换问题面板'), action: onTogglePanel, checked: panelOpen },   // R382：底面板（问题/输出两 tab）
    { label: '', separator: true },
    { label: t('切换主题'), action: onToggleTheme },
  ];
  const menu = (id: 'file' | 'view', title: string, entries: MenuEntry[]) => (
    <div className="tb-menu" key={id}>
      <button className={'tb-menu-title' + (open === id ? ' tb-menu-open' : '')}
        onClick={(e) => { e.stopPropagation(); setOpen(open === id ? null : id); }}>
        {title}
      </button>
      {open === id && (
        <div className="tb-dropdown" data-titlebar-menu={id}>
          {entries.map((entry, i) => entry.separator
            ? <div className="tb-sep" key={`sep${i}`} />
            : (
              <button className="tb-menu-item" key={entry.label}
                onClick={() => { setOpen(null); entry.action?.(); }}>
                <span className={'tb-menu-check' + (entry.checked ? ' codicon codicon-check' : '')} />
                {entry.label}
              </button>
            ))}
        </div>
      )}
    </div>
  );
  // R380 拖拽正主：data-tauri-drag-region 的判定只看 e.target 本身——标题栏被菜单/中框/按钮
  // 三块子件铺满 ⇒ 可拖面≈0（用户实测拖不动）。改手动 startDragging（VS Code 同款）：抓除交互件外的
  // 任意点都能拖；双击空白 toggle 最大化。core:default 已含 core:window:allow-start-dragging。
  const dragGap = (target: EventTarget | null): boolean => {
    const el = target as HTMLElement | null;
    if (!el) return false;
    return !el.closest('button, .tb-menu, [data-titlebar-command-center], a, input, select, textarea');
  };
  const onBarPointerDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (e.button !== 0 || !dragGap(e.target)) return;
    getCurrentWindow().startDragging().catch((err: unknown) => { console.error('[TitleBar] startDragging 被拒：', err); });   // ⛔ 吞声——ACL 拒单要说出口
  };
  const onBarDoubleClick = (e: React.MouseEvent<HTMLDivElement>): void => {
    if (!dragGap(e.target)) return;
    desktopInvoke('vvh_window_control', { op: 'maximize' });
  };
  return (
    <div className="ide-titlebar" data-titlebar-root onPointerDown={onBarPointerDown} onDoubleClick={onBarDoubleClick}>
      <div className="tb-left">
        {menu('file', t('文件(F)'), fileMenu)}
        {menu('view', t('查看(V)'), viewMenu)}
      </div>
      {/* command center 形：念工程名（basename）——R381 起可点＝开命令面板（Ctrl+Shift+P 同一颗；⛔ 死 div 回潮）。 */}
      <button className="tb-command-center" data-titlebar-command-center
        title={t('命令面板（Ctrl+Shift+P）')} onClick={onOpenPalette}>
        <span className="codicon codicon-search" />
        <span className="tb-cc-name">{rootPath ? projectBasename(rootPath) : 'Verilog Visualizer'}</span>
      </button>
      <div className="tb-right">
        <button className="tb-win-btn" data-titlebar-minimize title={t('最小化')}
          onClick={() => desktopInvoke('vvh_window_control', { op: 'minimize' })}><span className="codicon codicon-chrome-minimize" /></button>
        <button className="tb-win-btn" data-titlebar-maximize title={t('最大化/还原')}
          onClick={() => desktopInvoke('vvh_window_control', { op: 'maximize' })}><span className={`codicon codicon-${maximized ? 'chrome-restore' : 'chrome-maximize'}`} /></button>
        <button className="tb-win-btn tb-win-close" data-titlebar-close title={t('关闭')}
          onClick={() => desktopInvoke('vvh_window_control', { op: 'close' })}><span className="codicon codicon-chrome-close" /></button>
      </div>
    </div>
  );
}
