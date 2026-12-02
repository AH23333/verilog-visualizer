/** 桌面壳唯一入口（app.html）：R362／#202 推翻重做——杀双态路由，app.html 直启 IDE 框架
 *  （IdeShell：标题栏＋活动栏＋侧边栏＋dockview 编辑区〔欢迎格＝Home〕＋AI 辅助栏＋状态栏）。
 *  欢迎页不再是「一态」——它是编辑区里的第一颗 tab（VS Code 的 Get Started 也是一颗 tab）。 */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { DndProvider } from 'react-dnd';
import { HTML5Backend } from 'react-dnd-html5-backend';
import IdeShell from './IdeShell';
import QuickInputLayer from './quickInput/QuickInputLayer';
import ErrorBoundary from '../components/ErrorBoundary';
import { LocaleLive } from '../i18n/useLocale';
import { bootLocale } from '../lib/host/locale';
import { installThemeTokens } from './themeTokens';
import { installExternalDropGuard } from './dragOpen';
import { installContextMenuGuard } from './contextGuard';   // R666s（c16）：缺省右键菜单闸
import '../index.css';
import './ide.css';
import '../lib/host/desktop';
import { installHostDocks } from './hostDockBoot';   // R401／I3：宿主窗(app.html)挂回 vvh_request 应答环——R367 删了入口后 status 无人接（I3 根因）；审批浮卡/姿态角标随模块尾自装
// 批次 A-1：主题令牌层装载——渲染前同步注入 <style id="vv-theme-tokens">（--vv-* 值表＋--ide-* 别名）；
// app.html 先行脚本已按档位把 html 底色挂上，这里补全整套令牌（⛔ 白闪不变）。
installThemeTokens();
installHostDocks();   // 解耦刀2：dock/ingress 装配从桥层尾自启改 boot 显式接线（环收口）
// 审查 C1：外部 OS 文件拖入的窗级兜底（dragDropEnabled:false ⇒ WebView2 缺省＝导航卸载整窗）——
// 拦 dragover/drop＋一句告知；页内拖拽（types 无 Files）原样放行。实现与判据见 dragOpen.ts。
installExternalDropGuard(window);
// R666s（c16）：全窗右击闸——画布域级形（CanvasApp）在本壳无对应物，
// 空处右击直出 WebView2「刷新/打印/检查」原生菜单。bubble 相⛔ capture（组件自绘菜单先行无伤）。
installContextMenuGuard(document);
// R200／束22／#158：渲染前**有界地**问一次宿主那颗语言设置（桌面壳 ≤400ms・问不到照旧 zh-CN）。
// R245／#172：画上之后也要会翻——LocaleLive 订阅换档（⛔ 重载/⛔ remount）。

void bootLocale().finally(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ErrorBoundary>
        {/* R421／批次⑫-A③：DndProvider 上提到根——侧栏树的拖源（react-arborist 内建）与编辑区
            落点（IdeShell useDrop）必须共用同一 manager：两颗 Provider 的 monitor 互不通信，
            且 HTML5Backend 对同一 root 的第二实例直接 throw（drop 永远对不上号＝拖到编辑区没反应）。 */}
        <LocaleLive render={() => (<><DndProvider backend={HTML5Backend}><IdeShell /></DndProvider><QuickInputLayer /></>)} />
      </ErrorBoundary>
    </StrictMode>,
  );
});
