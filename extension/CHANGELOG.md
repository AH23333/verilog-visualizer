# Changelog

> 仓库级的完整变更日志（按开发批次 R<n> 主键、逐颗动机与判据）见 [`docs/CHANGELOG.md`](https://github.com/AH23333/verilog-visualizer/blob/main/docs/CHANGELOG.md)。本页只记**市场面版本**的用户可读要点。

## [0.0.3]

- **检查扩展更新**：命令面板新增「Verilog Visualizer: 检查扩展更新」——对 GitHub 的 ext-v 发布线对账，有新 .vsix 直开下载页；通道没接通照实说（不把「没联网」报成「已是最新」）。
- **画布与仿真**（与桌面壳同源升级）：`.v` 单文件增量重编译（改一颗只重编该模块）；波形导出补多位总线口的 CSV/图像形，读数口径修正；位宽/initial 语义同族修复。
- **稳健性闭环**：BOM/UTF-8 文件静默退化面两壳修净；ReDoS、定时器泄漏、递归环、NaN 传播、RegExp 注入等防护面逐颗审查落钉。
- **人面文案**：命令面板/侧栏/MCP 回包剥除开发账腔——屏显即人话（中英双侧同步）。

## [0.0.2]

- **Agent / MCP 面（同一调用层对外）**：命名管道桥（`mcp/mcp-server.cjs`＝参考实现）把 agent 工具枪接进扩展的统一工具层；三档工程外权限（ask/auto/full）＋工程内审批浮卡；`user.*` 自建工具族（工程级 `.vv/tools/` 落盘、装回、回滚、清单页）。
- **绑定权威链**：目录级 `.verilogviz.json` 读写/完整性审计/一键写全/物化落盘；R152「绑定即权威」——未录部件编译时拦下说清，⛔ 同名静默兜底。
- **沙盒画布**：`.djs` 电路文档原生编辑、部件角色切换、层次结构视图与跨文件跳转、DigitalJS 仿真（暂停/单步/导出 SVG）。
- **i18n**：中/英双语界面（`verilogViz.language`），命令与视图全量本地化。

## [0.0.1]

- 首版：Verilog/SystemVerilog 语法高亮、`compileAndShow`（Yosys WASM 综合 → DigitalJS 画布）一键出图、侧栏文件/模块/层次三视图、`.djs` 沙盒画布与仿真。
