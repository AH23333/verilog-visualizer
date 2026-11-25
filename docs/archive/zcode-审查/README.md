# Zcode 审查档归档

2026-11-24 整理批从 `docs/zcode-found/` 移入的 23 颗只读代码审查报告（前端壳／宿主 Rust／
桥接／扩展壳／UI 线级／MCP 全审等）。这些是**静态审查当时的快照**，结论可能已被后续批次
推翻或修复——**只作考古，不作现状依据**。

- 来源：`docs/zcode-found/`，该目录保留 `README.md` 与 `cross-cutting.md` 两颗总览。
- 归档方式：`git mv` 留痕；本目录在文档指针闸的 `skipDirs` 内。
- 要确认某条问题是否已修，回 `docs/CHANGELOG.md` 按 R 号查，或看 `tests/unit/` 里对应闸门。
