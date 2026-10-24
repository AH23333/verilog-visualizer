import React from "react";
import ReactDOM from "react-dom/client";
import CanvasApp from "./CanvasApp";
import ErrorBoundary from "../components/ErrorBoundary";
import "../index.css";
import { bootLocale } from "../lib/host/locale";


// R200／束22／#158：渲染前**有界地**问一次宿主那颗语言设置（桌面壳 ≤400ms・问不到照旧 zh-CN）。
// ⚠ 门道在"渲染前"三个字：`initLocale` 改的是模块级那颗 `current`，已经画上去的字⛔ 会自己翻。
void bootLocale().finally(() => ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <ErrorBoundary>
      <CanvasApp />
    </ErrorBoundary>
  </React.StrictMode>,
));
