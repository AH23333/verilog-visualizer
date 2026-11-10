import React from "react";
import ReactDOM from "react-dom/client";
import CanvasApp from "./CanvasApp";
import ErrorBoundary from "../components/ErrorBoundary";
import { LocaleLive } from "../i18n/useLocale";
import "../index.css";
import { bootLocale } from "../lib/host/locale";
import { installHostDocks } from "../app/hostDockBoot";   // 解耦刀2：原 desktop 模块尾自启改显式接线


// R200／束22／#158：渲染前**有界地**问一次宿主那颗语言设置（桌面壳 ≤400ms・问不到照旧 zh-CN）。
// ⚠ 门道在"渲染前"三个字：`initLocale` 改的是模块级那颗 `current`，已经画上去的字⛔ 会自己翻。
// R245／#172：画上之后也要会翻——LocaleLive 订阅换档（面板改 language ⇒ setLocale 广播 ⇒ 整树重渲染）。
installHostDocks();
void bootLocale().finally(() => ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <ErrorBoundary>
      <LocaleLive render={() => <CanvasApp />} />
    </ErrorBoundary>
  </React.StrictMode>,
));
