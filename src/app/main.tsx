/** 桌面壳启动首页（app.html 入口）：文档卡（openDoc 桥）＋ 免文档入口兜底。 */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import Home from './Home';
import { bootLocale } from '../lib/host/locale';
import '../index.css';
// R200／束22／#158：渲染前**有界地**问一次宿主那颗语言设置（桌面壳 ≤400ms・问不到照旧 zh-CN）。
void bootLocale().finally(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode><Home /></StrictMode>,
  );
});
