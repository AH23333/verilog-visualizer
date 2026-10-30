/** 桌面壳启动首页（app.html 入口）：标题栏（自绘・R359 起）＋欢迎态（Home）／工作台态（Workbench・R356 起）双态路由＋文档卡（openDoc 桥）＋ 免文档入口兜底。 */
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import Home from './Home';
import Workbench from './Workbench';
import TitleBar from './TitleBar';
import ErrorBoundary from '../components/ErrorBoundary';
import { LocaleLive } from '../i18n/useLocale';
import { bootLocale } from '../lib/host/locale';
import '../index.css';
// R200／束22／#158：渲染前**有界地**问一次宿主那颗语言设置（桌面壳 ≤400ms・问不到照旧 zh-CN）。
// R245／#172：画上之后也要会翻——LocaleLive 订阅换档（⛔ 重载/⛔ remount）。

/**
 * R356／#202：app.html 的双态路由——欢迎态（Home・默认）／工作台态（Workbench・`#workbench`）。
 * ⚠ ⛔ 新 html 入口（免动 vite 入口表与 tauriMirror 垫片名册的涟漪）；hash 切换与 `#sb`
 * 独立模式（垫片里那颗短路）不撞——'workbench' ≠ 'sb'。
 * R359／#202：自绘标题栏两态共用（VS Code 的标题栏也是全局的——欢迎页也在 IDE 框架里）。
 */
function Shell() {
  const [mode, setMode] = useState<'home' | 'workbench'>(location.hash.indexOf('workbench') >= 0 ? 'workbench' : 'home');
  useEffect(() => {
    const onHash = () => setMode(location.hash.indexOf('workbench') >= 0 ? 'workbench' : 'home');
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  return (
    <>
      <TitleBar mode={mode} />
      {mode === 'workbench' ? <Workbench /> : <Home />}
    </>
  );
}

void bootLocale().finally(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ErrorBoundary>
        <LocaleLive render={() => <Shell />} />
      </ErrorBoundary>
    </StrictMode>,
  );
});
