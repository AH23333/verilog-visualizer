/** 桌面壳启动首页（app.html 入口）：文档卡（openDoc 桥）＋ 免文档入口兜底。 */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import Home from './Home';
import { initLocale } from '../i18n';
import '../index.css';
initLocale();
createRoot(document.getElementById('root')!).render(
  <StrictMode><Home /></StrictMode>,
);
