/**
 * 桌面壳（Tauri）单窗口的"回首页"角标。
 *
 * 为什么要有：桌面壳只有一扇窗，首页卡片是**导航同一扇窗**过去的（`app.html` → `doc.html`/`index.html`）。
 * 没有这颗角标，用户进了画布就出不去——既回不了文档列表，也换不了工程，只能杀进程。
 * VS Code 壳与浏览器 dev 下 `window.__TAURI__` 不存在 ⇒ 渲染为空，画面零变化。
 */
import { t } from '../i18n';
import { isDesktopShell } from '../lib/host/desktop';

export default function HomeLink() {
  if (!isDesktopShell()) return null;
  return (
    <a
      href="app.html"
      title={t('回到启动首页（工程文档列表）')}
      style={{
        position: 'fixed', left: 10, top: 10, zIndex: 4000,
        padding: '3px 10px', borderRadius: 6,
        background: 'var(--surface, #2b2b2b)', color: 'var(--text-primary, #ddd)',
        border: '1px solid var(--border, #3a3a3a)',
        fontSize: 'var(--fs-sm, 12px)', textDecoration: 'none', opacity: 0.82,
      }}
    >
      ‹ {t('首页')}
    </a>
  );
}
