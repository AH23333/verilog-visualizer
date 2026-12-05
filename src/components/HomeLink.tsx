/**
 * 桌面壳（Tauri）单窗口的"回首页"角标。
 *
 * 为什么要有：桌面壳只有一扇窗，首页卡片是**导航同一扇窗**过去的（`app.html` → `doc.html`/`index.html`）。
 * 没有这颗角标，用户进了画布就出不去——既回不了文档列表，也换不了工程，只能杀进程。
 * VS Code 壳与浏览器 dev 下 `window.__TAURI__` 不存在 ⇒ 渲染为空，画面零变化。
 *
 * R367／#202：壳内（`body[data-ide-shell="1"]`，B 刀在 IdeShell 挂的标记）＝回欢迎**格**——
 * button 发 `requestIdeOpen({kind:'welcome'})` 让壳主把欢迎 tab 聚焦回来，⛔ 整页跳 `app.html`
 * 把壳拆了重开一遍。壳外（doc.html／index.html 独立页）没有壳可回，照旧真跳 `app.html`。
 */
import { useEffect, useRef } from 'react';
import { t } from '../i18n';
import { isDesktopShell } from '../lib/host/desktop';

export function homeLinkVisible(): boolean {
  return isDesktopShell() && document.body.dataset.ideShell !== '1';
}

interface Props {
  /** R935：把角标实宽报给同屏工具条，供它让出左净空（窄档角标只剩「‹」）。 */
  onWidth?: (width: number) => void;
}

export default function HomeLink({ onWidth }: Props) {
  const linkRef = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    const el = linkRef.current;
    if (!el || !onWidth) return;
    const report = () => onWidth(el.getBoundingClientRect().width);
    report();
    const ro = new ResizeObserver(report);
    ro.observe(el);
    return () => ro.disconnect();
  }, [onWidth]);
  if (!homeLinkVisible()) return null;
  // R473（#202 用户报障③）：壳内⛔ 渲染——fixed 角标（left:10 top:10 z:4000）在壳里恰好压住
  // dockview 的标签条/画布工具条（编译画布左上角那颗「‹ 首页」遮挡＝真窗实测 (296,81)）。
  // 壳内回欢迎已有三路正主：活动栏/标签格/命令面板（openWelcome 主人 IdeShell:2686 在册）；
  // 浮球重复同一功能＝纯遮挡。独立页（doc.html/index.html）没有壳导航，角标照旧（真跳 app.html）。
  // R935：独立画布页同样会压工具条——CanvasApp 按 homeLinkVisible() 给工具条让出 72px 左净空。
  // 独立页两态共用一颗角标样式（fixed 位置/配色沿用原样）。
  const badgeStyle = {
    position: 'fixed', left: 10, top: 10, zIndex: 4000,
    padding: '3px 10px', borderRadius: 6, minHeight: 24, boxSizing: 'border-box',
    display: 'inline-flex', alignItems: 'center',
    background: 'var(--surface, #2b2b2b)', color: 'var(--text-primary, #ddd)',
    border: '1px solid var(--border, #3a3a3a)',
    fontSize: 'var(--fs-sm, 12px)', textDecoration: 'none', opacity: 0.82,
  } as const;
  return (
    <a href="app.html" data-testid="home-link-exit" ref={linkRef} className="home-link-exit" title={t('回到启动首页（工程文档列表）')} aria-label={t('回到启动首页（工程文档列表）')} style={badgeStyle}>
      <span aria-hidden="true">‹</span> <span className="home-link-text">{t('首页')}</span>
    </a>
  );
}
