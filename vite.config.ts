import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// `base: './'` 是给 VS Code 壳与打包态用的：webview 里读的是 `asWebviewUri` 指过去的文件，
// 绝对 `/assets/...` 落不进 webview 的 scheme；dev 服务器仍要 `/`（Vite dev 不支持相对 base）。
// 端口 1420 是闸门体系在用的（每颗闸门自己 `--port`，这颗是 `pnpm dev` 与文档里那个入口）。
// 两入口：`index.html`＝编译画布（canvas），`doc.html`＝.djs 文档编辑器（custom editor）。
// （第三入口 `binding.html`＝独立绑定面板已退役——R157⑥ 用户裁决绑定改弹窗，QuickInput 原生承载。）
export default defineConfig(async ({ command }) => ({
  plugins: [react(), tailwindcss()],
  base: command === "build" ? "./" : "/",
  clearScreen: false,
  server: {
    // R1037：开发/桌面壳只认 IPv4 回环。Windows 上 `localhost` 会先解析到 ::1，
    // 旧形 Vite 监听 0.0.0.0/127.0.0.1 时 Tauri 的 devUrl 可能连到另一条协议栈上的
    // 旧 Vite（双监听/白屏/旧代码三连），`pnpm app` 与探针看到的就不是同一页面。
    host: '127.0.0.1',
    port: 1420,
    strictPort: true,
    // 排除 Cargo 构建产物目录：cargo 在 `pnpm app` 里持续写 src-tauri/target，
    // Windows 下链接器会锁 .exe，Vite 的 chokidar 去 watch 会 EBUSY 崩溃拖垮整个 tauri dev。
    // 2026-11-07 第二颗同族实证：.tmpbuild 里闸门/探针落的 WebView2 档案（np-profile-* 的
    // Network/Cookies 等锁档）让 vite  watcher 同样 EBUSY 整颗暴毙（真机闸两连炸的元凶）——
    // .tmpbuild 是弃物目录，watch 它零收益，同例排除。
    watch: {
      ignored: ["**/src-tauri/**", "**/.tmpbuild/**"],
    },
  },
  build: {
    rollupOptions: {
      input: {
        main: "index.html",
        doc: "doc.html",
        app: "app.html",
      },
    },
  },
}));
