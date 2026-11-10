# 解耦与架构梳理专项批（2026-11-10 起，滚动追加）

> 缘起：用户令「开刀，删除非必要文件/日志/垃圾文件，本批专注解耦和架构梳理重构」。
> 纪律：只动现读确认 clean 的床（并行方在途 68 件零沾染）；每刀带正反钉；动账前先读卷号防撞。

## 刀 0 · 仓库卫生（判卷全实测）

| 动作 | 依据 |
|---|---|
| 删 `vitest_run.log` / `warm-vite.log` | 0KB 遗壳，实测当日零写入 |
| 删 `.npm-local-cache`（152.8MB） | 与 `.npm-cache` 顶层同名、抽样 6/6 哈希全等＝确定性重复镜像；`.npmrc` 不存在、tracked 文件零引用（仅 .gitignore 两条忽略声明）——留 `.npm-cache` 一份 |
| `.git-broken-backup` 34 件解除跟踪 | 前刀 5e4a225（灾备遗物移出 `_vv-archive` 归档 + message 证物抢救进 vrp-analysis §五） |
| **不动**：`.tmpbuild`（50MB，今晨 03:50 并行线还在写）/ `.vv`（工具台账区）/ `test_files`（回归样本资产，tracked 25）/ `.npm-cache`（保留的一份） | 现场占用与资产证据在案 |

## 刀 1 · readDisk 域分流收编进主人（shared/verilogDomain → 壳）

- **病**：`src/app/IdeShell.tsx` readDisk（初读/保存对账/watch 三腿共用的分流判据）里住着私有正则 `/\.(djs|gate)$/i`——域界主人 `shared/verilogDomain.ts` 头注自白"历史上分三处各写一遍，加一颗扩展名要改三遍"病的**第四份散抄**（且 `.gate` 语义只在主人家有案：R37 起只读部件档，⛔ 判废但谓词仍认）。
- **刀**：主人加 `isDomainBridgePath()`（编译域 ∪ 沙盒域 ∪ 旧版 `.gate`＝isBindablePath ∪ LEGACY 一条并集；与 isBindingTargetValue 同集不同义，注释写明两颗各答什么）；壳侧分流行改问主人一句；import 保持并集（isVerilogPath 在 371/2756 另有两处消费——差点摘错，实测拦下）。
- **钉**（tests/unit/ideShell.test.ts 追加 116 号）：主人谓词九径真值表（含 Windows 反斜杠口径——首稿此钉写成 `expect(f(x)).toBe(f(x))` 恒言自证，当场识破改真期望）+ 壳源码 `djs|gate` 私有正则清零反钉 + `domainFile = isDomainBridgePath(path)` 现状正钉。
- **闸**：ideShell 116/116 → 域相关三镜像尺（vscodeShell/tauriMirror/projectScan）83/83 → **tsc --noEmit=0** → **全量 vitest 204 文件 2190/2190 exit 0**。

## 在途观察与下一刀清单（只登记不擅动）

1. **protocol.rs（11840 行）/ mcpserver.rs（5013 行）＝两大巨石，但并行线床上有在途 diff（41+/78+）**——拆分刀等其落账；届时按 vvh 方法域（非 vrp 文档的 compile/render/files 粗切）出拆法。Rust 侧 `readSource` 域分流与本轮 TS 主人同一域界，**两壳不对称在册**（Rust 未动）——protocol.rs 落刀时一并收编。
2. IdeShell.tsx 2916 行：断层扫描判定其 B 系列已把判据抽干净（36+ 纯模块引用全在案），剩余体是 dockview/Monaco 接线主体——**不属腐化，不强拆**；后续只随功能演进顺手再抽（发现私有判据即收编，如本刀）。
3. dispatch.ts（925 行，扩展壳）与 protocol.rs 同构镜像对——拆 Rust 巨石时同尺对表（tauriMirror 尺是现成闸）。
4. 域界主人现有消费：isVerilogPath/isSandboxPath/isBindablePath/isBindingTargetValue/isDomainBridgePath（新）——若后续出现"读域 vs 写域 vs 绑定域"三义混淆苗头，考虑给谓词改名分家（现注释已划界）。

## 刀2·desktop.ts 反向边收口——「桥反向装配面」环（2026-11-10 夜）

- **病根（depgraph 136 模块实测）**：全仓真环仅 2 条——desktop↔approvalClient（经 ocBridge）、desktop↔statusDock。成因＝"模块加载即自启"防漏装纪律把 5 颗 dock/ingress 的 import 塞进桥层文件模块尾，桥↔装配面互指。**纪律要留，位置要迁**。
- **刀**：新建 src/app/hostDockBoot.ts（boot 聚合器）承接 5 颗 import+install（纪律注五条随迁 + 三条新纪律：「装配面⛔ 反向 import」即 depgraph 真环 2 颗的病名点名、「改 boot 三处接线钉⛔ 单独改」、「boot 只装装配不碰编辑器」）；desktop.ts 摘尽 4 条反 import+模块尾自启（-2 行净，残留检测零✓）；app/canvas/doc 三窗 main 显式接 installHostDocks()（canvas/doc 原靠组件链间接加载 desktop——boot 不接＝桥不加载＝ideShell 反钉当场红，fail-loud）。
- **主尺**：ideShell.test 新 #117（boot 正钉 + desk 反钉串 + 三 main 接线钉）——117/117，新反钉发射前真环串在场即红过（假绿排查：新钉 1.1s 内全测＝尺聋，本钉发射中✓）。
- **判卷**：depgraph 环 **2→0** 复测✓；tsc 0 错✓；selfClaims 4/4✓（新档两条现值陈述按 #167 纪律登记：claims 误登一处自纠、R37 案在册＝exempts 历史叙事形制）；全量批跑遇 5 红族——**定性=负载临界 flake 非本刀回归**（同一代码 Duration 24.9s↔42.7s 波动、红点跨轮漂移、每颗定向/单跑全绿；extensionHost 256KB 解析 3.7s 贴超时线为最大颗；同族 perfBaseline/snapshotSeams 先例在册）；唯一真红 selfClaims（我的新陈述）已修已入账。

## 挂账收口（2026-11-10 深夜）

1. **Rust 侧 readSource 域界收编——撤销本批欠账，判定"已由并行线落地"**：现读 protocol.rs（在途床 ⛔ 动刀）看到 `is_bridge_readable()` 已是单点主人谓词（注释自证"＝TS 侧 isBindingTargetValue"、真值钉 L8000-8003 含 `.gate` 旧形），且 tauriMirror.test.ts:1012 在册两壳同尺对账钉——对称刀已成，本条从挂账划掉。
2. **制图仪升格**：depgraph/mainmap/edges 三颗从 tmp/ 迁入 scripts/（depgraph 自包含已核，新址复跑环=0 ✓）；tmp/ 十二件按名点面删除，目录归零。路径现读修正：升格目标曾按二手印象写作 "tools/"——盘上现读该目录不存在，仓库脚本惯例正主是 scripts/（verify-by-measurement 又抓一次）。
3. **仍挂账**：main.rs 六域拆分（自检现测：在册文件引用 main.rs 的有 13 颗，⛔ 全是文本消费钉——开工前须逐颗甄别 generate_handler/模块名册类真消费面再定迁移清单，刀程最长，单独立项）；`待 protocol.rs 在途 diff 落定后可议` 之延伸项已由第 1 条销账。

---
*追加制：每刀一节，判卷数据只出自当回合亲手执行。*
