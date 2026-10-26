/** 桌面壳启动首页（app.html 入口）：文档卡（openDoc 桥）＋ 免文档入口兜底。 */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import Home from './Home';
import ErrorBoundary from '../components/ErrorBoundary';
import { LocaleLive } from '../i18n/useLocale';
import { bootLocale } from '../lib/host/locale';
import '../index.css';
// R200／束22／#158：渲染前**有界地**问一次宿主那颗语言设置（桌面壳 ≤400ms・问不到照旧 zh-CN）。
// R245／#172：画上之后也要会翻——LocaleLive 订阅换档（⛔ 重载/⛔ remount）。
void bootLocale().finally(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ErrorBoundary>
        <LocaleLive render={() => <Home />} />
      </ErrorBoundary>
    </StrictMode>,
  );
});
