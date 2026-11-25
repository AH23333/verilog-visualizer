# 85 · R538 施工——编译 worker 链批：E7-E8-E9（zcode-found 19 号档批二）

> 施工第五十六刀（wb-found 85 号档）· 2026-11-22。
> 轮令＝zcode-found 19 号档「编译 worker 链批」三颗 P3（E7 topModule 注入面／
> E8 catch 路双日志／E9 worker 装载失败假超时）——同一副编译 worker 管线
> （verilog.ts 拼装＋verilogWorkerClient 客户机＋useHostCompile 收口），天然同批。
> 代码批一提交（`700874f`，5 文件 +132/−4——两源码文件＋客户机＋两测试翼），
> 变异三刀全红全还原净。
> **19 号档 worker 管线三案销账**——P3 剩 6（E3-E6/E11/E12）；总评「最脆一环」
> 两颗脸（E10/E9）至此全闭合。
> 插曲：本批施工期并行 LR 滚动审查第四轮（`9a8b188`）落库（纯散文——19 号档
> E1 销账行＋24 号档，与本批三案零文件冲突）。

---

## 0. 一页结论

| 问 | 答 |
|---|---|
| R538 修了什么？ | **E7**（注入面·topModule 裸拼）：verilog.ts:254 `hierarchy -top ${topModule}` 无转义——topModule 是 `compile.topModule` 设置自由文本（来源链 compileClosure.ts:236←bridgeCompile.ts:30→useHostCompile.ts:92），一个换行即可注入任意后续 yosys 脚本行（wasm MEMFS 内无宿主逃逸，但 yosys `exec` 能在脚本层跑）；本文件 :124-125 白名单纪律明写「⛔ 把设置里的自由文本拼进命令行/脚本」，parseYosysOptions 只护住 yosysOptions 一维——**topModule 恰是漏点**。修＝`buildCompileInputs` 入口 `TOP_MODULE_IDENT`（`^[A-Za-z_][A-Za-z0-9_$]*$`）标识符校验（main/worker 两路同一颗主人——脚本拼装只有这一个家）；越形＝YosysCompileError 如实拒（报错带原文＋「已拒绝」话术，⛔ 静默改写/截断——「看起来在跑」比拒绝更危险），先于 initYosys（yosys 根本没被拉起）。合法模块名恒过（标识符就是 Verilog 语法本身）——正常设置零误伤。**E8**（双日志·catch 路无闸）：成功路有 `if (!compileWorkerAvailable())` 闸防结尾整倒（useHostCompile.ts:174），catch 路无闸——worker 路 onLogLine 已逐行流过，失败时 err.yosysLog 同一份全量再 append＝日志上两遍。修＝catch 上屏同闸（`compileWorkerAvailable() ? message : log`——worker 路只补 message，主线程兜底路整倒照旧）；`appendOutput(log)` 保持无闸（流式只进本地面板，宿主 Output 通道两路都拿全量——worker 路失败时宿主侧唯一的全量来源）。**E9**（假超时·装载失败混挂死脸）：客户机只挂 onmessage（verilogWorkerClient.ts:118-133），worker 对象 error 事件（脚本 404/importScripts 炸/worker 内未捕获异常）无人接 ⇒ 静默到 CO-H1 120s 咬出 CompileTimeout——hint「超大工程可调大」误导归因，构建/部署残缺的唯一表现是一颗 120s 假超时。修＝WorkerLike 补 `onerror` 面＋`WorkerLoadError` 专用型（hint 指真归因——装载失败≠挂死，⛔ 复用 CompileTimeout 分脸）＋spawnWorker 接线（在飞＝钟退场＋inFlight 清空＋terminate＋专用型拒——与真杀同一条清理路；闲置残响＝清僵尸，⛔ 下一拍 post 给死 worker 假挂死）＋compileVerilogViaWorker 显式原样上传臂 |
| 提交 | `700874f`（代码批，5 文件 +132/−4：src/lib/verilog.ts〔TOP_MODULE_IDENT＋buildCompileInputs 入口守卫＋WorkerLoadError 导入与上传臂〕＋src/lib/verilogWorkerClient.ts〔WorkerLike 补 onerror＋WorkerLoadError 类＋spawnWorker onerror 接线〕＋src/canvas/useHostCompile.ts〔catch 上屏闸〕＋tests/unit/compileWorker.test.ts〔⑦ E9 行为四案＋⑧ E8 源码钉三案＋FakeWorker 补 onerror/fireError〕＋tests/unit/verilogRuntime.test.ts〔E7 行为两案〕） |
| 尺怎么落的？ | vitest 九新案：E7（行为两案：越形 `top\nexec rm -rf /` ＝YosysCompileError 拒＋报错带原文＋「已拒绝」话术＋factory 未调〔注入面在拼装处收口——yosys 根本没被拉起〕；合法 `top_1$` 恒过〔⛔ 把正常设置误伤成拒绝〕）；E9（行为四案：装载失败＝WorkerLoadError 立刻拒且 ⛔ CompileTimeout 假脸＋terminate 真叫＋inFlight 清空／装载失败后下一枪重开新 worker＋新枪真回执能完成／闲置残响＝清僵尸＋下一枪重开新 worker／compileVerilog worker 路装载失败原样上传）；E8（源码钉三案：catch 闸形钉〔与成功路同口径〕／appendOutput 无闸钉〔宿主通道两路全量〕／两颗闸成对计数钉〔成功路＋catch 路恰 2 颗——摘任意一颗＝双日志回归〕） |
| 变异验证？ | **三刀全红全还原净**：M1（真摘 buildCompileInputs 守卫）→E7 行为红（注入编译「成功」——`bad instanceof YosysCompileError` 假）；M2（catch 闸还原旧形无闸整倒）→E8 闸钉＋计数钉双红；M3（真摘 spawnWorker onerror 接线）→E9 四案挂到测试超时红（15.5s——假超时病理正身复现：error 事件无人接＝干等到钟）——单刀单跑、还原后复绿。纪律注：M1 首刀曾用恒假条件（`&& false`）被驳回重刀——「恒假条件＝无效刀不算数，须真摘行为臂」 |
| 终验？ | cargo **487/0/1**（平——本批零 Rust 改动）＋vitest **275 册 3196/3196**（3187 基线 → **+9 案**）＋`pnpm build` 0＋ext build 0＋api:doc 0——五闸全绿，一次过（无 R537 的类型皮插曲——本批不动 sidecar 导出面） |

## 1. 落刀分面

| 条目 | 病理 | 修法 | 尺＋变异 |
|---|---|---|---|
| E7 | `hierarchy -top ${topModule}` 裸拼（:253-254）——设置自由文本换行注入任意 yosys 脚本行；parseYosysOptions 白名单只护 yosysOptions 一维 | buildCompileInputs 入口 TOP_MODULE_IDENT 校验（两路同一主人）；越形 YosysCompileError 如实拒（带原文）；先于 initYosys | verilogRuntime 行为两案；MUT M1 |
| E8 | catch 路无条件整倒 err.yosysLog——worker 路已 onLogLine 逐行流过＝同一份日志上屏两遍；成功路有闸 catch 路没有 | catch 上屏同闸（worker 路只补 message）；appendOutput(log) 保持无闸（宿主通道两路全量） | compileWorker ⑧ 三钉；MUT M2 |
| E9 | 客户机只挂 onmessage——worker error 事件（404/装载错/未捕获异常）无人接 ⇒ 120s 看门狗冒充「编译超时」，hint 误导归因 | WorkerLike 补 onerror＋WorkerLoadError 专用型＋spawnWorker 接线（与真杀同一条清理路；闲置残响清僵尸）；viaWorker 显式上传臂 | compileWorker ⑦ 四案；MUT M3 |

## 2. 设计权衡（本批特有）

- **E7 拒而不净**：备选「净化/截断后照跑」（parseYosysOptions 的 rejected 丢弃并回报
  是先例）——对 topModule 不成立：只有一颗值，静默改写＝「看起来在跑」而顶层与用户
  所指相悖，比拒绝更危险。拒绝话术带原文，用户看得见自己设置里写了什么。
- **E8 只闸本地不闸宿主**：流式（onLogLine）只进本地面板；宿主 Output 通道
  （appendOutput）成功/失败各只发一枪全量——worker 路失败时它就是宿主侧唯一的全量
  来源，若跟着一起闸＝宿主侧丢失败日志。所以闸只落在 setYosysLog（与成功路 :174
  同一颗口径），appendOutput 保持无闸。
- **E9 专用型不复用 CompileTimeout**：装载失败（根本没起来）与挂死（起来了没回执）
  是两种病，分脸才能让 hint 说实话（「资源 404/网络断」vs「超大工程调大 timeoutMs」）。
  复用＝把 19 号档点破的「误导归因」换个马甲继续穿。
- **E9 闲置残响也清僵尸**：done 结算后 worker 自发 error（崩溃）且无在飞——不清的话
  spawnWorker 下一拍把消息 post 给死 worker，又回到「干等 120s」的假挂死。清＝把
  「未可知状态的 worker ⛔ 复用」既有纪律补到 error 事件这一族。
- **FakeWorker 跟着真面走**：WorkerLike 补 onerror 是接口演化——测试假件同步补
  （onerror＝null 初始＋fireError 事件面），假件与真 Worker 的公共面保持「同工位
  协议面」承诺。

## 3. 残余与边界（诚实账）

- **19 号档 P3 剩 6**：E3（坏档脸分叉）/E4（原语表撞名）/E5（读面无帽）/E6（无
  partCache）为双引擎对账族，E11（fs 丢事件面）/E12（搜索无失效腿）为 fs 链族——
  可各成一批（E11+E12＝「fs 事件链批」；E3-E6＝「闭包镜像批」）。
- **E7 的 wasm 边界在案**：注入面在 wasm MEMFS 内无宿主逃逸（19 号档原注）——本批
  收的是脚本层完整性（exec 可跑 shell 的那颗最重），不是逃逸面声明。
- **E9 的真机核对承既有挂起线**：vitest 假件驱动的是同一条客户机协议面；真机 404
  场景（构建残缺）无本机复现路径——与 R2/R23 同注记（AGENT_PRODUCT_GAP）。
- **E8 的「假件红」只有源码钉级**：useHostCompile 是 hook，node 无 jsdom——行为级
  红不可达，钉的是闸形与成对计数（r518compileChain 同款纪律：源码钉＋纯函数行为
  各有真跑）。变异 M2 双红即红见证。
- loomy-found F1/F2/F9 系另一战线审查分诊在案，⛔ 盲改；15 号档处方 R9/重复标注
  R10/设计注 R18、18 号 C6-C12 待续批。

## 4. 读数

| 闸 | 读数 | 对基线 |
|---|---|---|
| cargo | **487/0/1** | 平（本批零 Rust 改动） |
| vitest | **275 册 3196/3196** | 3187 基线 → **+9 案**（E7×2＋E9×4＋E8×3） |
| web tsc（pnpm build） | 0 | 平（一次过） |
| extension build | 0 | 平 |
| api:doc | 0（1 passed） | 平 |
