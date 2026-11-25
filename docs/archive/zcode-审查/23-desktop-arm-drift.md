# 审查㉓：Rust 桌面臂复检＋graph 内核＋term/audit 面——主控亲审（只读深度审查）

- 审查快照：分支 `agent` · HEAD `a5c2e03`（R513+）· 2026-11-20～21
- 口径：**绝对只读**；本档是 02 号档（R457-era 快照）的**演进漂移复检**＋18 号档 graph 内核审计的补完（六颗中未审的四颗＋graphExpr/Timing 复核）＋term.rs 非双锁面＋audit.rs roll 链＋capabilities/tauri.conf 权限面。审查方式＝主控亲审（子代理配额耗尽；抽查口径逐条核到行）
- 防重复：02 号档 N1-N13/P0（漂移表三态标注）、17 号档 M1-M9、18 号档 C1-C12、15 号档 R1-R23 不重报
- **本档新增：D1-D4（无新 P1；P2 性质的发现全部为在册引用）**

## D1【复核·阳性＋在册重申】capabilities/tauri.conf 权限面

- **capabilities/default.json＝最小化纪律的正面样本**：permissions 仅 4 条（core:default/core:window:allow-start-dragging/allow-hide/core:webview:allow-set-webview-zoom）；description 逐字论证了**为什么不给 dialog:default**（tauri-plugin-dialog 2.8.3 的 desktop.rs:172 pick_folder 走 run_on_main_thread 直连 rfd、⛔ 进 IPC——授权反而把 allow-open/save/message 白交给 webview＝#167d 关的那扇门）＋vvh_request 不走 ACL 的证据链指针。
- **tauri.conf.json `"csp": null`＝03 号档在册的 CSP P0**（引用不重复立条）——打包态 Tauri 不注入 CSP，防护面全靠产品自注的 meta CSP（r137 闸罩的是 dev server 面）。此项与 04 号档「CSP P0 仍在但 CI 已补 Report-Only」同格：**仍开放**，P0 定级维持。
- 结论：权限面无新增洞；CSP null 是本档唯一在册重申项（修法＝tauri.conf security.csp 配上 r137 同款 nonce CSP——打包态与 dev 面同牙）。

## D2【复核·阳性】graph 六颗内核逐行——无 C2/C5 族新洞

18 号档审了 graphCdc（C2 链走无 visited＝挂死）与 graphModel（C5 staticPorts 行数烧穿）两颗；本档补完其余六颗的同族扫描（无界循环/无帽表/Infinity 面）：

| 内核 | 结论 |
|---|---|
| graphExpr（475 行） | ✅ 主循环 `for (ci < cells.length)` 有界；无 2**/Infinity 面；:362-365 驱动/负载收集带 seen 去重 |
| graphTiming（244 行） | ✅ 环⇒maxLevels 如实 null＋note（「⛔ 在环上编数」）；dagLongest 仅在调用方保证无环时执行（loopsOnGraph 先判——R481 同一刀） |
| graphImpact（162 行） | ✅ 走 graph.cone 同一颗内核（direction fanout／stopAt sequential＝时序切割图 DAG 安全）；幻影起点 BAD_ARGS；undriven 空锥如实 |
| graphDrc（359 行） | ✅ while 双针 run-length 对 bits.length 有界；:337 param-sanity 对 `w > 2**a` 的比较本身有界（a 来自枚举档） |
| graphHierarchy（164 行） | ✅ depth 词表 1..8 帽外 BAD_ARGS＋GRAPH_CELL_CAP「⛔ 截断冒充全树」双帽（:69/:81） |
| graphAnalysis（519 行） | ✅ Tarjan 迭代版＋seen/visited 七处（SCC 栈弹 while 有界）；BFS 双处带 seen（:162/:456） |

结论：**C2/C5 是 graph 族仅有的两翼同形洞**（18 号档在册待修），其余四颗＋两颗复核无同族漏网——修 C2/C5 一批即清整族。

## D3【复核·阳性为主】term.rs 非双锁面

- **ring buffer 诚实脸**：`term_ring_drops_oldest_with_lost_gap` 测试在册（:881）——环形覆盖丢最旧＋lost gap 标记＝读侧可见（⛔ 静默丢）。05 号档双锁面之外的本体纪律成立。
- **token 全家（RT-32②）**：16hex 随机 token（:83-102）——read/write/resize/close/interrupt 五臂全要（归属凭证注释在案）。
- **ConPTY 生命周期**：spawn_conpty（:185）→closed swap→drop 链（:162/:343/:354/:363 drop(em) 序列）——05 号档审过的形状未漂移。
- **COMSPEC 兜底**（:245 `unwrap_or_else(|_| "cmd.exe")`）＝X6（20 号档）建议的 shell profile 参数的落点位——P3 引用不立条。

## D4【复核·阳性＋同族引用】audit.rs roll 链（R471 后）

- **roll 链衔接语义两壳同判**：audit.rs:272-297——roll 重起声明行按 `prev=''` 验＋`chainFrom`（被切段末行 mac）续链；无 chainFrom 的旧滚动行＝prev 落该行 mac（旧行为断点照实）；「与扩展壳 verifyDayText 的 audit.roll 支逐字同判」（:274）——R471 实装的 roll 与读侧验链自洽。
- **同族引用**：并发 append＋roll 的竞态＝22 号档 G3（undo-batch begin 清树）同族形状；audit roll 的 begin 在 R471 实装时已按「先摘 LIVE 柄再 roll」（:759-766）处理 Windows rename 纪律——roll 侧未见 G3 形状的同款竞窗（append 侧 SNAP_WRITE_LOCK 族串行）。
- 阳性：digest 只记形状不记正文＋8MB roll（N12 修复后）＋C6 验签 bad 行不上桌——五问⑤审计账全绿维持。

## D5【02 号档 15 格漂移检测表（R457-era → R513+）】

| 格 | 现状 | 证据/批次 |
|---|---|---|
| P0 工作树编译错 | **已修** | 在岗代理首刀（N1 即 P0 同格） |
| N2 agent.rs CJK panic | **已修**（R458） | 15 号档校准在案 |
| N3【P1】快照族写面五处绕链接闸 | **部分修——残半开放** | copy_to_sandbox_at 已修（17 号档「在场」）；**host.saveExportFile 仍缺＝M1（17 号档 P2 在册，与 N3 的 P1 同源）**——残半按 M1 排期 |
| N4 stderr 管道死锁 | **已修**（R458） | 15 号档校准在案 |
| N5 copyPath 无聚合帽 | **已修** | COPY_AGGREGATE_BYTES_CAP 64MB＋:8840-8842 拒单在册 |
| N6 approval 毒锁 | **部分修——残半开放** | 请求侧两处已修（R471）；**回执侧三处 Err 硬败＝R16（15 号档在册）**——一行修 |
| N7 /dev/urandom | **已修**（R471） | read_exact 同款 |
| N8【P2】api_rel 保留设备名/ADS 冒号 | **仍开放（本轮核实）** | api_rel 头部只查空/绝对/`..`（:无 CON/NUL/冒号闸）——`writeTextFile {"path":"NUL"}` 回 ok、`top.v:ads` 写 ADS 照旧；02 号档原判词全句维持 |
| N9 主线程阻塞 | **已修**（R471 async 化） | pick/swap 两颗＋vvh_open_project 裁量注 |
| N10 claude 配置写失败留痕 | **已修**（R471） | eprintln 同款 |
| N11 prune 不拿 append.lock | **已修**（R471） | 全程收锁＋拿不到＝本枪放弃 |
| N12 审计账只增不剪 | **已修**（R471） | 8MB roll＋.1/.2/.3＋两格新测 |
| N13 parseFile 无帽＋Vec<char> | **已修**（R471） | 2MB 帽＋游标折行号 |
| P3 群（walk_subtree 链接快照窄面等） | 部分在册 | 05 号档口径不变 |

**结论：02 号档 14 格中 12 格已修或部分修；仍开放＝N3 残半（saveExportFile，与 17-M1 同格）、N8（保留名/ADS）、N6 残半（R16）——三格全是「一行级闸＋两壳同批」的形状。**

## 修复排期建议

1. **N3 残半＋M1 同批**：save_export_at 补 refuse_excluded_dirs＋链接闸＋字节帽（17 号档 M1 修法原句）
2. **N8（一行闸族）**：api_rel 补保留设备名表＋段内冒号拒（与 R474 完整性集同批）
3. **R16（一行修×3）**：approval.rs 回执侧三处 unwrap_or_else
4. **CSP（在册 P0）**：tauri.conf security.csp 配 nonce CSP——打包态与 dev 同牙
