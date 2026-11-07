# Changelog

> 仓库级的完整变更日志（按开发批次 R<n> 主键、逐颗动机与判据）见 [`docs/CHANGELOG.md`](https://github.com/AH23333/verilog-visualizer/blob/main/docs/CHANGELOG.md)。本页只记**市场面版本**的用户可读要点。

## [0.0.2]

- **Agent / MCP 面（同一调用层对外）**：命名管道桥（`mcp/mcp-server.cjs`＝参考实现）把 agent 工具枪接进扩展的统一工具层；三档工程外权限（ask/auto/full）＋工程内审批浮卡；`user.*` 自建工具族（工程级 `.vv/tools/` 落盘、装回、回滚、清单页）。
- **绑定权威链**：目录级 `.verilogviz.json` 读写/完整性审计/一键写全/物化落盘；R152「绑定即权威」——未录部件编译时拦下说清，⛔ 同名静默兜底。
- **沙盒画布**：`.djs` 电路文档原生编辑、部件角色切换、层次结构视图与跨文件跳转、DigitalJS 仿真（暂停/单步/导出 SVG）。
- **i18n**：中/英双语界面（`verilogViz.language`），命令与视图全量本地化。

## [0.0.1]

- 首版：Verilog/SystemVerilog 语法高亮、`compileAndShow`（Yosys WASM 综合 → DigitalJS 画布）一键出图、侧栏文件/模块/层次三视图、`.djs` 沙盒画布与仿真。
