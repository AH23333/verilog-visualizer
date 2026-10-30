import { useEffect, useState } from 'react';
import { t } from '../i18n';
import { Search, Minus, Square, X } from 'lucide-react';
import { bridgeStatus, desktopInvoke, isDesktopShell, type ShellStatus } from '../lib/host/desktop';
import { getVsCodeApiOrNull } from '../lib/host/vscodeHost';

/**
 * R359／#202：自绘标题栏（VS Code 形・decorations off 后系统框退役）——两态共用（欢迎/工作台）：
 * 左＝菜单栏（真功能下拉：「文件」「查看」——⛔ 编 VS Code 那排「编辑/转到/运行/终端」假菜单，
 * 没有那功能的菜单项一颗都不画）；中＝command center 形（工程名・真搜索＝P1 的 cmdk 刀，
 * 本刀诚实占位：⛔ 画成可点按钮而无动作）；右＝窗口控制三颗（vvh_window_control command）。
 * ⚠ `window.__TAURI__` 只经 desktop.ts 的 desktopInvoke 摸（R166 纪律）。
 */

/** 「文件」「查看」两颗菜单的项——每颗都是真功能（⛔ 假菜单项）。 */
interface MenuEntry { label: string, action?: () => void, separator?: boolean }

export default function TitleBar({ mode }: { mode: 'home' | 'workbench' }) {
  const [open, setOpen] = useState<'file' | 'view' | null>(null);
  const [rootPath, setRootPath] = useState<string | null>(null);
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
  const plain = (p: string) => p.replace(/^\\\\\?\\/, '');
  const fileMenu: MenuEntry[] = [
    { label: t('打开工程文件夹…'), action: () => desktopInvoke('vvh_open_project') },
    ...(rootPath ? [{ label: t('在新窗口打开当前工程目录'), action: () => desktopInvoke('vvh_open_project', { root: plain(rootPath) }) }] : []),
    { label: '', separator: true },
    { label: t('关闭窗口'), action: () => desktopInvoke('vvh_window_control', { op: 'close' }) },
  ];
  const viewMenu: MenuEntry[] = [
    mode === 'home'
      ? { label: t('进入工作台'), action: () => { location.hash = 'workbench'; } }
      : { label: t('回到欢迎页'), action: () => { location.hash = ''; } },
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
                onClick={() => { setOpen(null); entry.action?.(); }}>{entry.label}</button>
            ))}
        </div>
      )}
    </div>
  );
  return (
    // R361 返修：data-tauri-drag-region="deep"＝Tauri 内建拖拽面（decorations off 后窗口唯一移动手段）——
    // 拖空白移动窗口・双击空白 toggle 最大化/还原（drag.js 内建 internal_toggle_maximize）；按钮/菜单等
    // 可点元素被 Tauri 判定天然阻断（点了不拖）——⛔ 自写 mousedown 拖拽（IPC 往返丢 mouseup，跟手性差）。
    <div className="titlebar" data-titlebar-root data-tauri-drag-region="deep">
      <div className="tb-left">
        {menu('file', t('文件(F)'), fileMenu)}
        {menu('view', t('查看(V)'), viewMenu)}
      </div>
      {/* command center 形：念工程名（basename）——真搜索/命令面板＝P1 的 cmdk 刀，本刀⛔ 假可点。 */}
      <div className="tb-command-center" data-titlebar-command-center
        title={t('命令面板在 P1 接入 cmdk 后可用')}>
        <Search size={12} />
        <span className="tb-cc-name">{rootPath ? rootPath.split(/[\\/]/).filter(Boolean).pop() : 'Verilog Visualizer'}</span>
      </div>
      <div className="tb-right">
        <button className="tb-win-btn" data-titlebar-minimize title={t('最小化')}
          onClick={() => desktopInvoke('vvh_window_control', { op: 'minimize' })}><Minus size={14} /></button>
        <button className="tb-win-btn" data-titlebar-maximize title={t('最大化/还原')}
          onClick={() => desktopInvoke('vvh_window_control', { op: 'maximize' })}><Square size={11} /></button>
        <button className="tb-win-btn tb-win-close" data-titlebar-close title={t('关闭')}
          onClick={() => desktopInvoke('vvh_window_control', { op: 'close' })}><X size={14} /></button>
      </div>
    </div>
  );
}
