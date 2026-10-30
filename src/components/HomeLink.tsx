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
import { t } from '../i18n';
import { isDesktopShell } from '../lib/host/desktop';
import { requestIdeOpen } from '../app/ideBus';

export default function HomeLink() {
  if (!isDesktopShell()) return null;
  // 两态共用一颗角标样式（fixed 位置/配色沿用原样，⛔ 壳内 button 另起一套长相）。
  const badgeStyle = {
    position: 'fixed', left: 10, top: 10, zIndex: 4000,
    padding: '3px 10px', borderRadius: 6,
    background: 'var(--surface, #2b2b2b)', color: 'var(--text-primary, #ddd)',
    border: '1px solid var(--border, #3a3a3a)',
    fontSize: 'var(--fs-sm, 12px)', textDecoration: 'none', opacity: 0.82,
  } as const;
  // 壳标记渲染时读一颗：IdeShell 挂上 ⇒ 角标翻成"回欢迎格"事件钮；独立页没有标记 ⇒ 原锚点。
  if (document.body.dataset.ideShell === '1') {
    return (
      <button
        type="button"
        data-testid="home-link-exit"
        title={t('回到启动首页（工程文档列表）')}
        style={badgeStyle}
        onClick={() => requestIdeOpen({ kind: 'welcome' })}
      >
        ‹ {t('首页')}
      </button>
    );
  }
  return (
    <a href="app.html" title={t('回到启动首页（工程文档列表）')} style={badgeStyle}>
      ‹ {t('首页')}
    </a>
  );
}
