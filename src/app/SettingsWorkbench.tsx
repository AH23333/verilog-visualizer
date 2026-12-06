/**
 * R466②（用户验收②「设置面板也完全不像 vscode」）：设置页的 **VS Code Settings 编辑器形改形壳**。
 *
 * 分工（⛔ 第二份设置真相——tauriMirror ①-l 同一条反钉纪律）：
 *   - 本壳只出 **形**：设置不再是右上角的 480px 浮卡，而是一整面居中的「设置编辑器」（VS Code
 *     把 Settings 开成编辑器 tab 的那形）；左＝分类导航（TOC，settingsGroups 名册那十族＋「全部」），
 *     右＝**调用方给的设置面板**（IdeShell 递画布侧 SettingsPanel 整颗——children 组合，换代键/
 *     写回链/活闸 testid 家族全住面板自身，一颗不动）；
 *   - 「改形」的手法＝布局归本壳（.ide-settings-shell 网格）＋ CSS 覆写把面板自身的浮动盒
 *     （absolute right/top/width 内联样式）在壳内**就地摊平**成右栏满幅：
 *     `position:static !important` 压掉内联定位（样式表 !important 赢内联非重要声明），
 *     ⛔ 改 SettingsPanel 一行——画布页（SettingsDock）那两块脸原样不动；
 *   - 导航只做**视图层**的事：点分类＝面板体内滚到该族组标题（组标题/两块副段的 data-testid
 *     就是现成锚），滚动跟拍高亮当前族（onScrollCapture——scroll 不冒泡，React 捕获段照收）。
 *     某族此刻没行（搜索滤空/非桌面壳的窗口/编辑器段）＝锚缺席＝点了不动（诚实 no-op，
 *     ⛔ 编造一个假滚）；
 *   - **双导航让位**：面板本体若自带左栏分类（R466⑥ 并行刀的 data-workbench-settings-cats
 *     聚焦过滤形——过滤范式与本壳的滚动范式二选一），本壳 TOC 由 CSS `:has()` 探测让位
 *     （ide.css——零 JS，⛔ 两栏导航同屏打架）。
 *
 * ⚠ 标签全部**渲染期 t()**（SETTINGS_GROUPS 的 label 是中文原文键——⛔ 模块级快照：
 *    语言切换后面板整树重渲染，TOC 若吃模块级译名就念旧话，EditorSettingsRows 同款教训）。
 */
import { useCallback, useEffect, useRef, useState, type MouseEvent as RMouseEvent, type ReactNode } from 'react';
import { claimEsc, escBelongsTo, imeComposing, releaseEsc } from './keyboardGuards';   // R531·U13：Esc 台账（设置页报到/守卫）
import { SETTINGS_GROUPS, type SettingsGroupId } from '../canvas/settingsGroups';
import { t } from '../i18n';

/**
 * 十族的导航图标（⚠ 名册的族⛔ 许缺席这颗表里的一格——缺席＝TOC 摆不出图标＝空槽脸；
 * 覆盖性由 `tests/unit/settingsGroups.test.ts` 真跑钉，⛔ 靠人复查。
 * 名字全部**现读** @vscode/codicons 那份 css（`ideShell.test.ts` ④ 全壳 glyph 审计走 src/app，
 * 这颗表留在壳里就是为了落进那把尺的射程）。
 */
export const GROUP_ICON: Record<SettingsGroupId, string> = {
  appearance: 'codicon-color-mode',
  compile: 'codicon-tools',
  sandbox: 'codicon-circuit-board',
  bindings: 'codicon-link',
  agent: 'codicon-hubot',
  mcp: 'codicon-shield',
  window: 'codicon-window',
  editor: 'codicon-edit',
  keybindings: 'codicon-keyboard',   // F12／U11：第九族（快捷键页嵌进本壳，⛔ 第二套实现）
  other: 'codicon-settings-gear',
};

/** 组锚 → 导航 id（面板里组标题/两块副段的 testid 就是现成 DOM 锚，⛔ 再造一套锚）。 */
const anchorToId = (anchor: string): string =>
  anchor.startsWith('settings-group-') ? anchor.slice('settings-group-'.length)
    : anchor === 'set-window-open' ? 'window'
      : anchor === 'eset-section' ? 'editor'
        : '';

/** 从 el 向上找第一颗真在滚的容器（面板体内那颗 overflow:auto；帽住 pane——⛔ 滚出壳）。 */
function scrollerOf(el: HTMLElement, stopAt: HTMLElement): HTMLElement {
  let n: HTMLElement | null = el;
  while (n && n !== stopAt) {
    if (n.scrollHeight > n.clientHeight + 1) return n;
    n = n.parentElement;
  }
  return stopAt;
}

export default function SettingsWorkbench({ children, onClose }: {
  /** 调用方递入的设置面板整颗（IdeShell：画布侧 SettingsPanel 带 key=projectRoot 换代键——
   *  F12／U11 的第九族落在**面板自己那栏分类**上，⛔ 在本壳再分一股内容：本壳 TOC 由 ide.css 的
   *  `:has()` 让位规则今天恒隐藏（探针实测 cats w=132・toc display:none），活的主人在面板里）。 */
  children: ReactNode;
  onClose: () => void;
}) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const paneRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  const [active, setActive] = useState('all');
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);
  // R466A 补笔：Esc 关设置编辑器（onClose 的真实消费——VS Code Settings 编辑器同款键盘出口；
  // ⛔ 收下 prop 不用＝TS6133 假挂件）。window 级＝编辑器内焦点也在场照关。
  // R531·U13（16 号档 P3）：Esc 在场报到＋守卫（台账住 keyboardGuards——最后报到者＝最顶层；
  // 更上层消费者后开＝让路，⛔ 一颗 Esc 连坐关掉人家底下的设置页）。
  useEffect(() => {
    claimEsc('ide-settings');
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && !imeComposing(e) && escBelongsTo('ide-settings')) onCloseRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => { releaseEsc('ide-settings'); window.removeEventListener('keydown', onKey); };
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!root) return;
    root.focus();
    let disposed = false;
    const focusContent = (): void => {
      if (disposed || document.activeElement !== root) return;
      const search = root.querySelector<HTMLInputElement>('[data-testid="settings-search"]');
      const keybindings = root.querySelector<HTMLElement>('[data-workbench-settings-keybindings]');
      const target = search ?? keybindings?.querySelector<HTMLElement>('input:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])');
      if (!target) return;
      target.focus();
      if (search) search.select();
    };
    const observer = new MutationObserver(focusContent);
    observer.observe(root, { childList: true, subtree: true });
    focusContent();
    const onTab = (e: KeyboardEvent): void => {
      if (e.key !== 'Tab') return;
      const stops = Array.from(root.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )).filter((el) => (el.offsetParent !== null || el === document.activeElement)
        && el.tabIndex >= 0
        && !el.closest('[aria-hidden="true"], [inert]'));
      if (stops.length === 0) { e.preventDefault(); root.focus(); return; }
      const first = stops[0];
      const last = stops[stops.length - 1];
      const at = document.activeElement;
      if (e.shiftKey && (at === first || at === root)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && at === last) { e.preventDefault(); first.focus(); }
    };
    root.addEventListener('keydown', onTab);
    return () => {
      disposed = true;
      observer.disconnect();
      root.removeEventListener('keydown', onTab);
      // R667pi：从标题栏「管理」菜单进来时，menu item 随菜单卸载＝previous 断开，
      // 旧形 cleanup 什么也不做，焦点掉到 <body>（键盘用户回不到齿轮）。断开时退回齿轮钮。
      if (previous?.isConnected) previous.focus();
      else document.querySelector<HTMLElement>('[data-workbench-open-gear]')?.focus();
    };
  }, []);

  /** 点导航＝面板体内滚到该族组标题（锚缺席＝no-op——⛔ 编造假滚）。 */
  const jump = useCallback((id: string, anchor: string) => {
    setActive(id);
    const pane = paneRef.current;
    if (!pane) return;
    if (anchor === '') {
      const root = pane.querySelector<HTMLElement>('[data-testid="settings-panel"]');
      if (root) scrollerOf(root, pane).scrollTo({ top: 0 });
      root?.querySelector<HTMLElement>('[data-testid="settings-search"]')?.focus({ preventScroll: true });
      return;
    }
    const target = pane.querySelector<HTMLElement>(`[data-testid="${anchor}"]`);
    if (!target) return;
    target.scrollIntoView({ block: 'start' });
    target.querySelector<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')
      ?.focus({ preventScroll: true });
  }, []);

  /** 滚动跟拍：面板体内最靠上的组标题＝当前族（onScrollCapture 收面板体内那颗 overflow:auto 的滚）。 */
  const onScrollCapture = useCallback(() => {
    const pane = paneRef.current;
    if (!pane) return;
    const headings = Array.from(
      pane.querySelectorAll<HTMLElement>('[data-testid^="settings-group-"], [data-testid="set-window-open"], [data-testid="eset-section"]'),
    );
    if (headings.length === 0) return;
    const line = pane.getBoundingClientRect().top + 48;
    let cur = 'all';
    for (const h of headings) {
      if (h.getBoundingClientRect().top <= line) {
        const id = anchorToId(h.getAttribute('data-testid') ?? '');
        if (id) cur = id;
      }
    }
    setActive(cur);
  }, []);

  const stop = (e: RMouseEvent) => { e.stopPropagation(); };

  return (
    <div
      ref={rootRef}
      className="ide-settings-shell"
      data-workbench-settings-shell
      role="dialog"
      aria-modal="true"
      aria-label={t('设置')}
      tabIndex={-1}
      onClick={stop}
    >
      {/* 左栏：分类导航（VS Code Settings TOC 形——族名＋图标，当前族亮底）。
          ⚠ 面板本体自带左栏分类（R466⑥）时这栏由 ide.css 的 :has() 整栏让位——两范式⛔ 同屏。 */}
      <nav className="ide-settings-toc" aria-label={t('设置分类')}>
        <p className="ide-settings-toc-title">{t('设置')}</p>
        <button
          type="button"
          className={'ide-settings-toc-item' + (active === 'all' ? ' ide-settings-toc-item-active' : '')}
          data-workbench-settings-toc="all"
          aria-current={active === 'all' ? 'true' : undefined}
          onClick={() => jump('all', '')}>
          <span className="codicon codicon-list-unordered" aria-hidden="true" />
          <span className="ide-settings-toc-label">{t('全部设置')}</span>
        </button>
        {SETTINGS_GROUPS.map((g) => {
          // window/editor 两族的行不在分组流里（独立副段 set-window-open/eset-section）——锚分流。
          const anchor = g.id === 'window' ? 'set-window-open' : g.id === 'editor' ? 'eset-section' : `settings-group-${g.id}`;
          return (
            <button
              key={g.id}
              type="button"
              className={'ide-settings-toc-item' + (active === g.id ? ' ide-settings-toc-item-active' : '')}
              data-workbench-settings-toc={g.id}
              aria-current={active === g.id ? 'true' : undefined}
              onClick={() => jump(g.id, anchor)}>
              <span className={'codicon ' + GROUP_ICON[g.id]} aria-hidden="true" />
              <span className="ide-settings-toc-label">{t(g.label)}</span>
            </button>
          );
        })}
      </nav>
      {/* 右栏：调用方递入的设置面板整颗（它的盒由 ide.css 的 !important 覆写就地摊平成满幅）。 */}
      <div className="ide-settings-pane" ref={paneRef} onScrollCapture={onScrollCapture}>
        {children}
      </div>
    </div>
  );
}
