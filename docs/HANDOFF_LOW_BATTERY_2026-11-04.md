# 接手说明（低电硬停 · 2026-11-04）

1. 块④（模型切换 UI）代码面已全落地并提交：b42b763（sidecar）→ 85fe004（Rust）→ cddfb85（面板+i18n+验证档+计划§10）。
2. **未验证**：vitest（opencodeBridge 新增两 describe＋ProviderAuthError 案断言升级为带 `context:'model'`）、cargo 定向（agent_oc 新增 ready_roster 测）、r429 闸（写而未跑，**未入 run-all 名册**）。
3. 已跑且绿：`node --check`×3、`tsc --noEmit` 0 错（唯一红＝他线 sandboxPerf 自伤，勿修）。
4. 下次开工第一步（磁盘恢复后）：`vitest run tests/unit/opencodeBridge.test.ts tests/unit/i18n.test.ts` → `cargo test --lib agent_oc` → `node tests/r429-oc-models-gate.cjs`；全绿后 r429 入册三处（run-all GATES＋selfClaims.json＋README）。
5. 之后按队列开块⑤（上下文注入），设计要点见计划文档 §10 末尾与摘要档。
6. 纪律沿用：⛔ 碰 protocol.rs/mcpserver.rs/extension MCP 面；commit 用 `--only`；磁盘红线未解除前不跑重活。
