# 审查③：前端基建/桥层/共享层（只读紧凑版）

> 说明：本分区原计划由并行代理深审，两次撞并发限额未跑成——主控以靶向 grep 对账补出紧凑版（覆盖原任务书 6 项中的 1/2/5/6 项；3/4 项部分由审查①的 19 处监听点审计与竞态发现覆盖）。如需逐文件深读版，待并发空出后可补。
> 快照：HEAD c80c8fa（R457+）· 只读。

## ③-1 RPC 名册对账（desktop.ts ⇔ protocol.rs dispatch）——✅ 无缺臂

- desktop.ts 37 处 `rpc('…')` 调用（去重后 31 颗方法）逐一对照 protocol.rs dispatch 臂：**全部有对应臂**（此前疑缺的 agentApproval=protocol.rs:8219、termControl=:8245 都在，grep 缩进假阳性）。
- 反向：dispatch 65 臂中 desktop 未调的 34 臂＝扩展壳专享（toolsDomain 家族）＋ doc/push 通道＋ deskLocal 新族——分层干净，无幽灵调用。
- 结论：R456 的「契约 mcp 面 56 ⊆ 桌面 56」之外，**桌面 RPC 面无缺臂漂移**。

## ③-2 第六处快照族写面（审查② N3 家族漏网点）——P2

- `src-tauri/src/search.rs:419`：replaceInProject 逐档 `write_with_snapshot(root, &path, …)`——**无 refuse_link_escape**（全文件 grep 零命中；N3 清单五处之外的第 6 处）。
- 缓解面：replace 的 path 来自自身走树（symlink 两头不沾跳过、is_excluded_dir_name 跳点目录/构建产物）——逃逸面比 N3 五处窄（那五处的 path 可来自外部实参）。
- 但家族纪律（write_with_snapshot 调用点过链接逃逸闸）破口：writeSites.json 只登记了 search.rs 一行「file」登记（773 行）而无链接闸语义；**R458 修 N3 时应把 search.rs:419 一并入批**。
- 附加：search.rs 的 walk 正确跳 symlink（:175/:197）＝走树本身环安全 ✓。

## ③-3 类型强转面——P2 计量

- `as any`：src/lib+src/app+src/store+src/hooks 合计 **40 处**；`as unknown as` **8 处**。
- 热点（粗扫）：SandboxCanvas/digitaljs 交互层（第三方无类型）与 MessageEvent data 过滤层（d unknowable）为主——多数有 dispatch 形状守卫，⛔ 全部当债；但审查①的 ⑫/⑭ 系（AI 面板 result 强转族）里 `(e as { old?: string })` 这类**事件字段宽化**应回 shared/agentEvent 类型主人补字段，而不是逐处 as。
- 建议：shared/agentEvent 的 file_edit 分支补 `old?: string`（R391 的透传字段进类型主人），清掉 AIPanel 的 inline cast。

## ③-4 vvh-message 监听点全量——19 处

- 全仓（非测试）19 处 message 监听：面板（res/doc/push）、状态角标（push approval/agent）、审批浮卡、watch 链（fsChanged）、画布推送（R457 canvasPush 族）、doc 通道（init/revert/edit）……
- 过滤形状逐个核：全部带 `vvh` 判别＋op/事件细分，未发现「万能口」（无过滤直收）——审查①的竞态发现（TerminalPanel 切会话串屏 P1-1）之外，桥层过滤纪律成立。
- 风险面：19 处监听＝每次 app.emit 都唤醒全部页面回调——收发双方都是 broadcast 模型，量大时的浪费可接受（P2 观察）。

## ③-5 shared 纪律漂移——✅ 基本咬合，两小口

- writeSites.json：search.rs:419 的写**有登记**（773 行）但登记语义没含链接闸（见 ③-2）。
- selfClaims/apiRequired：R456/R457 批的 deskLocal 纪律（⛔ 进 apiRequired）在 tauriMirror/vscodeShell 双册咬合（审查② §0 验证）。
- verilogDomain 域界主人：grep 全仓扩展名表——VERILOG_EXT 主人在位；源码面板 langOf 的回落 plaintext（R388）不破域界 ✓。统一树列示全量与 compile 域过滤分治 ✓。

## ③-6 竞态/单例（与审查①交叉验证）

- 模块级单例（approvalDock/statusDock/agentHost/locale）：多窗下各窗各进程（桌面 spawn 隔离）✓；StrictMode 双挂由 ① 报的 TerminalPanel updater 副作用（P2-15）与 LocaleLive 订阅时序（wb-found 08 §5.D 在册）覆盖。
- bootLocale 竞态：main.tsx 先等后画（≤400ms）在册未动（wb-found 08 §5.D）＝③ 范围确认在册。

## 方法边界

- 本紧凑版覆盖原任务书的 1（名册对账）、2（部分：计数+热点，未逐处审 48 处强转）、5（计数+主人核对）、6（shared 纪律）。
- 未覆盖深读：3（19 处监听只核了过滤形状，未逐处追卸载）、4（模块单例的时序只核了在册项）。
- 并发限额两挡后主控自补；如需逐文件深读版待并发空出。
