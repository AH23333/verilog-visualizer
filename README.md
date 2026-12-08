# Verilog Visualizer — release site

GitHub Pages 发布站，独立 orphan 分支 `release`。

## 页面

- `index.html` — 首页 / 主视觉
- `features.html` — 六层能力
- `workflow.html` — 从 .v 到波形的完整链路
- `download.html` — Windows / macOS / VS Code / 源码
- `releases.json` — 检查更新静态版本册（桌面 `v*` / 扩展 `ext-v*`；发版后同步）
- `manifesto.html` — 设计原则与不做什么
- `404.html` — 自定义错误页

## 本地预览

```bash
python -m http.server 8080
# 或
npx serve .
```

## 发布

仓库 Settings → Pages → Build and deployment → Deploy from a branch → `release` / `/ (root)`。

所有截图来自真实应用窗口；没有使用生成式产品图。

发版后同步 `releases.json` 的 `tag_name` / `html_url`：应用内检查更新优先读这本静态册，GitHub API 只作限流时的兜底。
