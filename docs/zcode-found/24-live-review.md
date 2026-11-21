# 24-live-review：LR 滚动审查档（每 20 分钟定时任务维护）

- 任务：verilogviz 每 20min 深度审查／接手双态（用户授权代理停下可接手）
- 规则：⛔ 修改项目源码/测试（在岗代理施工时）；新发现编号续 LR-销账即时记批次；无新批次且无销账＝不写盘不提交
- 既有档案：zcode-found 01-08（首轮 110 条）· 13-23（二至七轮对标＋逐行深审约 200 条）· 15 号档为施工队列主档

---

## 本次快照：HEAD `3a5f5bf`（R536）· 2026-11-22 首轮

- **上次快照**：`cc665bd`（R513+）——区间 **54 提交**（R514-R536 共 23 批施工＋loomy-found 卷一/二独立审查＋docs）
- **抽验三处全属实**（行级）：
  - R536/R11 `reserve_ordinal`（agent_oc.rs:523-527）：ord=prompt_count+1＋*last_sid=sid 一把锁一步——claim_pending_restore「查空＋占位一步」同款， :1461 测试钉
  - R535/R8 `fenceFor` 动态围栏（sidecar:565-596＋agent.rs:285 对拍注）：正文含 ``` 即加长——R8 注入结构面闭合，aider/bypass 直达脸随刀拆
  - R533/R3+R4 `read_ndjson_line`（agent.rs）：MAX_AGENT_LINE 1MB 帧帽在累计时生效（过帽只记账不存字节＝峰值恒 ≤帽＋chunk）、BOM 剥、坏字节 lossy 续读＋真 I/O 错归 close 取真 status——R3「整轮静默截断」/R4「无帽＋BOM」双闭
- **15 号档现态**：47 条 → **45 销账（R507-R536 十六批；甲组 F16/F17/F23 已由 R514 清零）·开放仅乙组 R13/R15 两颗 P3**（R13 待 sidecar 配合批；R15 roles Map 生命周期；R25 新登记＝重启续会话 prompt_count 归零 vs server 消息续存断层——sidecar 侧与 R13/R15 同批）
- **平行审查流**：docs/loomy-found 卷一/二/三（F1-F9）＝独立审查代理产出——F3 已销案、F5 台账销行滞后（账落后盘的新镜像病灶）、F8 openExample 双开格对齐观察；引用不重复，其分诊向归该流
- **本轮新代码复核（R533-R536 四批 diff）**：零新增 P1/P2——R533 分块扫描帧帽纪律与 mcpserver::MAX_LINE 同构、R534 按根分槽＋prompt 帽 chars() 截＋spawn_failure_hint 按类别说真话、R535 围栏双壳对拍、R536 纯函数＋测试——施工质量维持

## 现役增量（LR 序列）

（首轮：无新发现——R533-R536 修复代码行级复核干净；后续轮次的 LR 编号自此起）

## 销账台账（本轮）

- R3/R4 → R533（`7b7f1e6`）
- R5/R6 → R534（`10e0c44`）
- R7/R8 → R535（`8a42153`）
- R11/R12 → R536（`3a5f5bf`）
- （甲组 F16/F17/F23 → R514，前轮已记）
