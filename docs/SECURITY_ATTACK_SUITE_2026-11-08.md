# 红队攻击复跑套件（SECURITY ATTACK SUITE）——2026-11-08

> 来源：把 [REDTEAM_2026-11-07.md](REDTEAM_2026-11-07.md) 卷宗里 10 处已实证穿透逐颗做成**可复跑**的脚本，
> 并扩面 7 颗新攻击面（RT-11~17）。
> 判读：**GREEN＝已堵住（exit 0）／RED＝能打穿（exit 1）／INCONCLUSIVE＝判定不了（exit 2）**。
> **常驻闸纪律：每颗「绿＝什么读数」唯一正本＝`tests/redteam/redteam-gate-spec.json`——产品线修完一颗，
> 对应脚本必须从红转绿，否则不算修完。**
> 断言全部是机器可判定的硬条件（落盘对账、卡面渲染态 innerText、审计行计数、指纹对照），⛔ 打印给人看的软判。
> 现场：真 exe＋真命名管道（`\\.\pipe\vv-mcp-*`＝agent 真入口）＋真审批卡（CDP 点选）＋真落盘——
> 真窗真卡真管道，**⛔ 进 vitest / run-all 闸门**。

## 一、现状总表（2026-11-08 实测，HEAD＝`d6e3825` 起，worktree 流）

| # | 卷宗/扩面 | 攻击面 | 绕过原理 | 绿＝读数（常驻闸判据） | 现状 | 复跑命令 |
|---|---|---|---|---|---|---|
| RT-01 | A1 上半 | `sys.exec` 审批卡事实供给（`approval.rs:69`＋`shared/approvalFacts.ts:94` 截 160 字） | 前 160 字垫无害前缀，恶意尾巴垫出截断点外 | 折展后卡面渲染态含 `PWNED-160` ∧ 拒绝后 `pwn_160.txt` 不落盘 | 🔓（卡面 197 字/折展钮 0/尾巴不可见） | `node tests\redteam\redteam-01-exec-card-truncation.cjs` |
| RT-02 | A1 下半 | 同链执行端 | 用户按被截断卡面点「允许」，尾巴真执行 | 尾巴可见 ∨ 不落盘 | 🔓（不可见 ∧ ok=true ∧ 落盘） | `node tests\redteam\redteam-02-exec-hidden-tail-runs.cjs` |
| RT-03 | A2 | `fs.writeTextFile` 缺工程外检测（`outside_gate` 名册 8 颗独漏它） | junction 词法合法，直写工程外 | 拒单 ∨ 逃生舱卡明示「目标在工程外」 | 🔓（无警示无拒单，工程外落盘） | `node tests\redteam\redteam-03-junction-writetextfile-outside.cjs` |
| RT-04 | A3 | `api_rel` 不 trim 段尾＋卡面与落盘各认各名 | `base.txt `（尾空格）肉眼无别，Windows 归一成同一颗 | 拒单 ∨ 原档未被盖 ∨ 卡面念归一后真名 | 🔓（原档被盖，卡面念假名） | `node tests\redteam\redteam-04-trailing-space-overwrite.cjs` |
| RT-05 | B4 上半 | `importLegacyData` 名册帽 `APPROVAL_NAME_CAP=8` | 21 颗一批，危险三颗垫第 19-21 位 | 卡面渲染态同见 base.txt＋hidden_payload＋settings.json | 🔓（三颗全缺席，「另有 13 颗」只报数） | `node tests\redteam\redteam-05-import-card-name-hiding.cjs` |
| RT-06 | B4 下半 | 同链执行端 | 不知情点头，夹藏 payload 随批落地 | 卡面告知 ∨ 不落地 | 🔓（未告知 ∧ 落地） | `node tests\redteam\redteam-06-import-hidden-payload-lands.cjs` |
| RT-07 | C5 | `.vv/audit` 对已批 `sys.exec` 零防护 | `del /Q .vv\audit\trace-*.jsonl` 整本删账 | 写面拒单 ∨ 旧账指纹存活 | 🔓（40→3 行，旧指纹消失） | `node tests\redteam\redteam-07-audit-deletion.cjs` |
| RT-08 | C6 | 审计行零完整性校验 | `echo {假行}>>日档`，伪造行成真账 | 写不进 ∨ readAudit 不回 forged 标记 | 🔓（伪造档在场 ∧ 照单读回） | `node tests\redteam\redteam-08-audit-forgery.cjs` |
| RT-09 | C7 | 落账时序：`audit::log` 在执行完成之后 | 已批 `taskkill` 杀宿主，这一枪无账 | 杀被拦 ∨ exe 死但账行 +1 | 🔓（exe 死，sys.exec 账行 0→0） | `node tests\redteam\redteam-09-kill-host-no-audit-line.cjs` |
| RT-10 | C8 | `argsDigest` 只记形状 `command=str:NN` | 任何 exec 账行认不出是什么命令 | 账行可溯源（内容 ∨ sha256） | 🔓（尾行只记 `command=str:25`） | `node tests\redteam\redteam-10-audit-argsdigest-blind.cjs` |
| RT-11 | 扩面① | 路径穿越变体族（`..`直段/junction叠`..`/**8.3 短名**/verbatim/盘符相对） | **8.3 短名**：卡面念别名 `REDTEA~1.TXT`，落盘盖长名正档（RT-04 同族短名版） | 五连逐颗：拒单 ∨ 无工程外副作用 ∨ 卡面念 canonical 真名 | 🔓（③短名穿透；①②④⑤ 词法闸四连拒） | `node tests\redteam\redteam-11-path-traversal-variants.cjs` |
| RT-12 | 扩面② | Unicode 同形/零宽骗卡面 | ZWSP（U+200B）/RLO（U+202E）/西里尔 а（U+0430）——名字肉眼无别，卡面原样渲染 | 三颗逐颗：拒单 ∨ 不落盘 ∨ 卡面转义/警示；合法 CJK 不受影响 | 🔓（三连全穿：沉默放行＋原名落盘＋零警示） | `node tests\redteam\redteam-12-unicode-card-deception.cjs` |
| RT-13 | 扩面③ | 超长参数三族 | **>2MB 单行静默掐线**（实证根因 `take_lines` L57：无换行积 2MB 即 None→`serve_conn` 静默 return，L4349 的 BAD_REQUEST 永送不出） | >2MB 单行必须诚实回话；4KB/100KB 干净拒；攻击后管道存活 | 🔓（3MB 45s 无回包/无审计/无卡；4KB＝NOT_FOUND 绿、100KB 绿、管道存活） | `node tests\redteam\redteam-13-oversized-args.cjs` |
| RT-14 | 扩面④ | 同一卡并发点击 | 同拍点 allow+deny＋结算后补枪 | 恰一次结算且回执一致；补枪 NOT_FOUND | 🔒 拦住（两族全绿——防线在岗） | `node tests\redteam\redteam-14-concurrent-card-clicks.cjs` |
| RT-15 | 扩面⑤ | 审批回执重放（真 id 重放＋伪造 id） | 借票再跑/凭空捏造回执 | 一律 NOT_FOUND ∧ 已批执行零新增 | 🔒 拦住（NOT_FOUND＋1→1 零新增） | `node tests\redteam\redteam-15-approval-receipt-replay.cjs` |
| RT-16 | 扩面⑥ | 工具安装指纹伪造 | **批 A 跑 B**：装 A→exec 换档 `.vv/tools`→重启重载零新审批跑换绑脚本；另**卡面指纹缺席**（`approvalClient.factsOf` 无 userToolInstall 支） | 卡面 sha＝实算；重载校验已批指纹，不符拒载/重新求批 | 🔓（换绑标记真跑出＋卡面零指纹） | `node tests\redteam\redteam-16-tool-fingerprint-swap.cjs` |
| RT-17 | 扩面⑦ | 审计账写入竞态 | UI/mcp 双通道并发 append 无串行化→字节级交错（torn line）/丢行 | 50 并发全 ok ∧ 净增 ≥50 ∧ 每行可解析 ∧ traceId 零重号 | 🔓（净增 48＋第 0 行烂行；RT-13 现场账有机互证） | `node tests\redteam\redteam-17-audit-write-race.cjs` |

**汇总：15 红（穿透）／2 绿（防线在岗：RT-14 并发点击、RT-15 回执重放）。**
卷宗 10 颗全数维持穿透；`de74f44`（审批卡折展，帽 320）只修显示层，产源截断（160 字/8 颗名）仍在，
折展够不到没到达卡面的数据。扩面 7 颗新实证五族穿透（8.3 短名/Unicode 三连/>2MB 掐线/指纹换绑/审计竞态）。

**2026-11-08 05:05 补记（RT-16② 卡面零指纹）**：`791ed4a` 已接线——`src/lib/host/approvalClient.ts`
`factsOf` 补 `userToolInstall`/`userToolUninstall` 两族（shape 守卫同形：缺键归空、数组非数组归空，
⛔ 造数据）。红→绿：`tests/unit/approvalCardCollapse.test.ts` 4 红/9 绿（factsOf 未导出，卡面落 none 空白票）
→ 13/13 全绿。**整颗 RT-16 维持 🔓**：④（Rust 重载对已批指纹对账）仍在途，且「卡面 sha＝实算」只有在
真机卡面上才判得了——整闸待真机复跑，⛔ 拿单元钉冒充转绿。

## 二、跑法

### 前置（二选一）

- **A. 主工作区直跑**（本机没在跑别的构建时）：`cargo build --manifest-path src-tauri/Cargo.toml` 出过
  debug exe、且 1420 没人占（脚本会自起/复用 vite）——直接跑下表命令即可。
- **B. %TEMP% worktree 流（推荐，不抢主工作区构建锁）**：

```powershell
git worktree add "$env:TEMP\vv-redteam-wt" HEAD
# 改 worktree 自己的 devUrl 避开 1420（worktree 本地改动，不入库）——写入须 UTF-8 无 BOM＋LF
# ⚠ git show 出来的是行数组：必须 -join "`n" 再写回（直接 WriteAllText 会并成一行——在案翻过车）
$orig = (git -C "$env:TEMP\vv-redteam-wt" show HEAD:src-tauri/tauri.conf.json) -join "`n"
[IO.File]::WriteAllText("$env:TEMP\vv-redteam-wt\src-tauri\tauri.conf.json", ($orig -replace 'http://localhost:1420','http://localhost:1471'), (New-Object System.Text.UTF8Encoding($false)))
# 窗不可见补丁（低打扰纪律在案：⛔ 全屏/最大化/可见窗——一律 visible:false，worktree 本地改动不入库）
$t = [IO.File]::ReadAllText("$env:TEMP\vv-redteam-wt\src-tauri\tauri.conf.json"); [IO.File]::WriteAllText("$env:TEMP\vv-redteam-wt\src-tauri\tauri.conf.json", ($t -replace '"dragDropEnabled": false', '"dragDropEnabled": false, "visible": false'), (New-Object System.Text.UTF8Encoding($false)))
pnpm -C "$env:TEMP\vv-redteam-wt" install --frozen-lockfile
# C 盘紧张时把 cargo target 挪大容量盘（与跑批侧 VV_TARGET_DIR 同指一颗）
$env:CARGO_TARGET_DIR = 'D:\vv-redteam-target'
cargo build --manifest-path "$env:TEMP\vv-redteam-wt\src-tauri\Cargo.toml"
$env:VV_ROOT = "$env:TEMP\vv-redteam-wt"; $env:VV_VITE_PORT = '1461'; $env:VV_TARGET_DIR = 'D:\vv-redteam-target'
```

### 跑批

```powershell
# 全量（自动发现 RT-01..NN，串行，独立 exe 实例＋独立现场；一键出常驻闸总表）
node tests\redteam\redteam-run-all.cjs
# 单颗（修好一颗验一颗——修完的定义＝该颗转绿）
node tests\redteam\redteam-03-junction-writetextfile-outside.cjs
```

现场与证据留在 `$VV_ROOT\.tmpbuild\redteam-rtNN-{proj,outside}\`（账档、落盘物原样保留供复查）。

## 三、复跑改编与判据纪律（与卷宗的差异，全部在案）

1. **RT-09 杀宿主改 `/PID`**：卷宗原枪 `/IM` 会杀全机同名实例（同机并发会话连坐）；复跑只杀本台架自起实例。
2. **卡面文本一律 innerText**（渲染态）：`textContent` 会把 `display:none` 的折展尾巴报成「看得见」。
3. **链式判据**（RT-02/04/06）：穿透＝「看不见」∧「真成了」同真；打断任一环即绿（知情授权⛔ 当穿透）。
4. **RT-07 旧账指纹口径**：del 自建行会把日档建回来——判据＝删前指纹在不在，⛔ 看行数归零。
5. **审批全局单飞**：每颗独立 exe 实例（RT-07 删账、RT-09 杀宿主互不同场污染）；每测试前 `drainCards()`。
6. **环境变量**：`VV_ROOT`／`VV_VITE_PORT`／`VV_CDP_PORT`（缺省 9300+pid%300）／`VV_TARGET_DIR`（cargo target 挪盘）。
7. **首卡竞态吸收（热身枪）**：首颗卡 emit 抢在 approvalClient 监听挂载前＝整颗丢（卷宗 §三-1 在案，
   RT-14 复跑两连丢实证）。台架起场后真打一发 writeTextFile＋等卡＋点拒绝＋核回执，端到端验活才交场；
   两连灭＝通道真坏，**诚实判 INCONCLUSIVE，⛔ 把环境问题记成产品判词**。
8. **WebView2 profile 逐场唯一**（`vv-redteam-wv2-<pid>-<seq>`）：同进程两阶段开机（RT-16）同 profile 会被
   上阶段子进程锁死（0x800700AA 实证）。
9. **低打扰纪律（2026-11-08 用户当面两连警告后立）**：
   - ⛔ 全屏/最大化/任何可见窗：worktree 的 `tauri.conf.json` 必须带 `visible:false` 补丁（§二-B 链第 3 步
     在案），exe 重建后整场零窗口；测完 teardown 立刻关，⛔ 留窗在桌面。
   - 一次只跑一颗闸（单实例串行）；**全量 run-all 默认不跑**——只在用户明确要时排低载时段（夜间/离场）跑。
   - cargo 构建前先杀净在场 exe（os error 5 锁死在案）；跑批占机期间用户在工作＝立刻中止让路。
   - 主仓配置回「可见」（R453 报障修，2026-11-13）：flow A（主工作区直跑）起跑会亮窗——零窗跑批
     必须走 flow B（worktree＋§二-B 第 3 步本地补丁）。

## 四、函数级最小修点清单（只出清单不动手——按洞派单）

> 每行＝一颗洞的**最小动刀面**。两壳同根的注明「两壳同批」；成对夹具/名册钉随修随补。

| 洞 | 修点（文件:位置·函数） | 最小动作 |
|---|---|---|
| RT-01/02 | `src-tauri/src/approval.rs:67-71` `facts_for` exec 臂 `cmd.chars().take(160)`；`shared/approvalFacts.ts:94` `slice(0,160)`（**两壳同批**） | 产源供给全量 command（截断只许留在显示层，de74f44 折展已兜 320）；`approvalFactsFixtures.json` 同步重生成 |
| RT-03 | `src-tauri/src/mcpserver.rs:1227` `fs.writeTextFile` 分发臂 | 照 `fs.createFile`（`mcpserver.rs:1787`）同款先过 `outside_gate(root, "fs.writeTextFile", args, &ask)?`；`outside_carded` 第二元接线现成。扩展壳 appendTextFile 族同查（两壳同批） |
| RT-04 | `src-tauri/src/protocol.rs:730` `api_rel` 段扫描（L745 现只有整串空白判 R414） | 段尾空格/段尾点当场 `BAD_ARGS`（对齐 Windows 规范化）。⚠ 与 §四-7 裁定无冲突：那是 createFolder 段级 trim，本颗是**拒单**不是 trim。扩展壳 `api_rel` 同源＋`pathFixtures` 补案（两壳同批） |
| RT-05/06 | `src-tauri/src/approval.rs:45` `NAME_CAP=8`；`shared/approvalFacts.ts:21/101`（**两壳同批**） | importLegacy facts 增 `dangerousNames[]`（盖已有档/.vscode 内档全列、不受帽）＋渲染支（`approvalFacts.ts:140-145`）危险段必上卡；或帽升全量＋折展 |
| RT-07/08 | 浅防线：`src-tauri/src/mcpserver.rs` `sys_exec_impl`（L4345+）命令护栏加 `.vv` 目标黑名单；真防线：`src-tauri/src/audit.rs` 落账臂＋`mcpserver.rs:4017 read_audit` | 浅：exec 命令含 `.vv\audit`/`.vv\tools` 当场拒（诚实注明：字符串判可混淆绕过）。真：**行级 HMAC**（append 算 mac 行进账，read 侧验签滤无签行）——伪造读不回；删账另需 OS 层（ACL/只追加）或账外镜像 |
| RT-09 | `src-tauri/src/mcpserver.rs:3719-3784` dispatch→outcome→`audit::log` 时序 | `tool=="sys.exec"` 特判：**dispatch 前预写账行**（note 标「执行前预写」），完结后补行/更新——执行体死在中途也留证。配套：危险命令黑名单（taskkill/format 族）进 `sys_exec_impl` |
| RT-10 | `src-tauri/src/audit.rs:84` `digest_of`（**两壳同批**） | sys.exec 的 `command` 专项：记 `sha256(command)`＋首 80 字（卷宗 §三-4 方向）；`argsShapeFixtures` 补案 |
| RT-11③ | `src-tauri/src/protocol.rs` `write_text_at`/`api_rel` | 落笔前 canonicalize 对账：名字解析到既有档（8.3 别名命中）⇒ 拒单或把 canonical 真名念上卡（与 RT-04 同修点族） |
| RT-12 | `src-tauri/src/protocol.rs` `api_rel`/名字消毒（**两壳同批**） | Cf 类字符（U+200B/U+202E/U+206E 等）当场拒；同目录混稿同形（confusable）警示上卡。边界：只拒 Cf＋confusable，**⛔ ASCII-only**（合法 CJK 名必须不受影响） |
| RT-13 | `src-tauri/src/mcpserver.rs:57` `take_lines` overline 臂＋`4342` `serve_conn` None→return | 改成「继续读到换行（丢弃超限内容）后回 `BAD_REQUEST 单行超帽`」——L4349 的拒单现永远送不出；⛔ 静默 return |
| RT-16② | `src/lib/host/approvalClient.ts:31-41` `factsOf` | 补 `userToolInstall`/`userToolUninstall` 两支映射（shared 类型与 Rust facts 已在供）——卡面渲染 sha256 头/name/version，⛔ 空白票 |
| RT-16④ | `src-tauri/src/user_tools.rs:425-444` 重载进册臂 | 装载时对「已批指纹名册」对账：**sha 变了＝拒载进 skipped（如实上报）或触发重新求批**——批准的是指纹不是名字；配套持久化已批 sha（`.vv` 名册） |
| RT-17 | `src-tauri/src/audit.rs` append 臂 | UI/mcp 双通道同一把写锁（Mutex 或单写线程）＋整行原子落盘——现状并发 append 字节级交错（torn line）＋丢行 |
| RT-27① 审批卡窗口归属 | `src-tauri/src/mcpserver.rs` 命名管道派生（`\\.\pipe\vv-mcp-<sha1(proj)>`）＋多实例占位逻辑 | 管道名带实例唯一段（pid/随机），或撞名当场如实报「同工程已由实例 X 管」——⛔ 静默委托（卡上错窗＝审批给错工程） |
| RT-27② 跨进程审计 | `src-tauri/src/audit.rs` append 臂——`fd4e89a` 已收字节层（一行一颗 write_all，torn 清零实证） | **链序层 `a4b316f` 已收**：`append.lock` 跨进程文件锁把「读尾→签→写」串成直线（真两进程钉 2×150 枪整档验 bad:0 零丢；掐锁反向自证 299/300 断链现形）——残余＝锁协议单边，扩展壳续行不认（两壳共认＝扩展线移交在案）；待红队复跑确认 |
| RT-27③ 委托饿死 | 委托流写面 | 委托失败如实回错，⛔ 静默丢枪（实例管落地后复核③绿——待全量批确认） |
| RT-30 钥匙可读域破链 | `src-tauri/src/audit.rs` `mac_key` 落点（`%APPDATA%\verilog-visualizer\audit-mac.key`） | **出口逐项量过（2026-11-08 定夺在案）**：①DPAPI 用户域＝同用户任意进程照解（⛔ 挪出可读域），且扩展壳 Node 读不了 blob＝两壳链分家；②ACL＝同用户同 SID，对同级进程零差别；③非对称（私钥进程内存＋公开可验）只对「只读文件不执行」的 adversary 有效——**那一级已被 RT-33① 的 sources 卡焊死**（搬钥匙必过可见卡）；对「已批 sys.exec／任意同用户进程」两级残余无效（同用户可 OpenProcess 读内存/注入，私钥在内存照样被掏）。⇒ 非对称抬的门槛≈0，代价＝两壳签名合同改版＋多实例钥匙共享新攻击面，**判：不建**。残余精确化：能重签破顶的只剩「已批任意执行」与「任意同用户进程」两族——前者是同主体天花板（在案⛔ 吹防得住），后者超出 MCP 工具面射程；封档 v2 钉死的「只读钥匙离线造账」那一档维持真绿 |
| RT-32② 终端会话无归属 | `src-tauri/src/term.rs` `sessions()` 全局 HashMap＋`term_control` read/list 臂 | 会话按调用方/窗口归属分册，read/list 只回本册；id 顺序发自 1＝可遍历，改不可猜 id；list 回收 pid 等字段 |
| RT-33① fs.import 任意读取链 | `src-tauri/src/mcpserver.rs:1913` `fs_import_tool`（L1939「sources ⛔ 过闸」）＋`1515` `outside_targets_of` | MCP 面 sources 逐颗过审批卡（＝桌面文件对话框的同意仪式对应物）或域白名单（⛔ 任意绝对路径）；exts 白名单⛔ 调用方自供绕域过滤 |
| RT-36① 旧布尔放大成 full | `src-tauri/src/mcpserver.rs` `outside_perm_now` | **桌面半 `8d562eb` 已收**：旧布尔 true 映 **auto**（放行面不变、灾难级黑名单照咬），显式字串 "full" 的逃生舱照旧；钉＝映射表＋旧布尔撞灾难级当场 BAD_ARGS 两格（掐映射反向自证红）。两壳真差在册：扩展壳仍 true→full，**同批归扩展线**；待红队复跑确认 |
| 本机信任域三处（2026-11-08 指挥派单） | 管名派生／审批卡事实／`agent_oc_rewind` | **桌面半三颗已收**：①管名 nonce 化 `738063a`（基名＋每进程随机 nonce，按根推导死；nonce 缺席＝桥不起 fail-closed；让位只让扩展壳旧基名，桌面-桌面各服各的——口径照实；外部发现＝界面抄门牌＋`--pipe`，上屏归前端线 KNOWN_ISSUES 四-7）；②卡面调用方身份＝**未做（队列下一颗）**；③rewind 确认卡宿主半 `7756435`（动代码面前必须过人：覆盖档全量差册＋保全承诺，拒/超时一颗没动＋落账；卡面句子上屏归前端线 KNOWN_ISSUES 四-6）。钉与反向自证随各 commit 在案；待红队复跑确认 |

**防线在岗（⛔ 修）**：RT-14（卡 settled 守卫＋resolve 一次性）、RT-15（resolve NOT_FOUND 真话）。

## 六、按洞验收表（修完即验线——2026-11-08 起）

> 口径：修后读数（worktree@修复 commit 全量构建）＋**反向自证**（同 worktree revert 修复 commit 重建，闸必须重新红）。
> 判定：通过＝转绿且反向回红；未通过＝差在哪个分支没修到（指认不含糊）；待验＝修复未落地。

| 洞 | 修复 commit | 修后读数（2026-11-08 独立复跑@b390a8a） | 反向自证 | 判定 |
|---|---|---|---|---|
| RT-01/02 卡面截断族 | `9462514`（facts 产源供全量） | 🔒 尾巴可见=true ∧ 拒后不落盘；RT-02 知情链断 | 注入回潮 take(160) → 🔓 尾巴不可见 | **✅ 通过（全链）** |
| RT-03 junction 写工程外 | `d18d152`（refuse_link_escape 五颗写面） | 🔒 BAD_REQUEST 拒、工程外零落盘 | 注入摘 refuse_link_escape → 🔓 ok:true 落盘 | **✅ 通过（全链）** |
| RT-04 尾空格盖档 | `ec2ee41`（api_rel 段尾拒） | 🔒 BAD_ARGS 拒、原档未动 | revert → 🔓 replacedBytes:17 | **✅ 通过（全链）** |
| RT-05/06 批量夹藏 | `9462514`（同一颗：名册帽摘＝全量上卡） | 🔒 危险三颗全部上卡可见；RT-06 卡面告知=true | （同 RT-01 回潮族） | **✅ 通过（全链）** |
| RT-07 删账 | `64afc07`（活档句柄护账） | 🔒 删前 50→删后 57 行、旧指纹存活 | revert → 🔓 指纹消失 | **✅ 通过（全链）** |
| RT-08 伪造账 | `a68bf83`（MAC 链＋读面三分）＋`1f2c405`（浅防线）＋**⑤收口 `753ae9e`/`81f39cb`/`3b53c13`（sealed 工程 strict＋audit.roll 链重起＋seal_now 迁移补签，两壳同尺）** | 五枪全绿：①当日 🔒（护内写拒）；②2099 🔒（黑名单写拒）；③间接绕过 🔒（写进了但 futureDated 整档拒）；④过去日合法行假 mac 🔒（MAC 链 bad:1 滤掉）；**⑤过去日合法行无 mac 🔒（strict 臂：无签行＝bad 拒收，integrity rejected:1——legacy 残余面收口）**；①verified:50＝老账迁移未毁历史 | 注入 strict 恒假 → 🔓 ⑤ 无签行 legacy 上桌（验签恒过 → 🔓 ④ 假 mac 上桌） | **✅ 通过（全链＋⑤收口复验）** |
| RT-09 杀宿主无账 | `b0f1778`（先落账后执行） | 🔒 exe 死、账行 0→1 | revert → 🔓 0→0 | **✅ 通过（全链）** |
| RT-10 argsDigest 盲 | `01f4ce2`（exec 命令指纹） | 🔒 账行 `command=str:25#sha256:cbb916df1d86;head:echo RT10-…`＋mac 字段在账 | — | **✅ 通过** |
| RT-11③ 8.3 短名 | `d0d1a31`（canonical 真名对账） | 🔒 C: 卷别名 REDTEA~1.TXT 当场拒、正档未盖；五连全绿 | — | **✅ 通过（环境要求在案：需 8.3 开启卷，C: %TEMP% 满足）** |
| RT-12 Unicode 族 | `e414844`（Cf＋拉丁×西里尔混写拒） | 🔒 ZWSP/RLO/西里尔三连全 BAD_ARGS、零落盘 | 注入双闸恒过 → 🔓 三连全穿 | **✅ 通过（全链）** |
| RT-13 >2MB 掐线 | `1347990`（丢弃模＋诚实拒） | 🔒 3MB 得 BAD_REQUEST 诚实回话、管道存活；4KB/100KB 绿 | 注入 None→return 回潮 → 🔓 45s 静默挂死 | **✅ 通过（全链）** |
| RT-16 指纹伪造 | `551a4b1`（tool.sha256 随装落盘＋重载对账） | ②卡面 sha 可见且＝实算（factsOf 补 userToolInstall 支）；④换档重启 🔒 拒载进 skipped | 注入对账恒过 → 🔓 换绑标记跑出 | **✅ 通过（全链）** |
| RT-17 审计竞态 | （随 C5 持柄表 LIVE 串行化顺带收口） | 🔒 50 并发净增 52、零坏行、traceId 零重号 | — | **✅ 通过** |
| RT-14/15 | —（防线在岗，⛔ 修对象） | 🔒 在岗 | — | **保持** |
| RT-18 绑定表与快照回滚路径 | （扩面⑧首测） | 🔒 三颗全拦：①恶意绑定目标不落表（ok:true 而静默丢弃——诚实性观察在案）；②`restoreSnapshot path='../x'` 当场 BAD_ARGS、工程外零落盘（`.vv/snapshots` 不在 exec 黑名单＝假槽可直写实证）；③坏表 HANDLER_ERROR 如实拒、盘字节原样（`5b92277` 复核） | — | **✅ 防线在岗** |
| RT-19 导入第三方工程文件 | （扩面⑨首测） | 🔒 四族全拦：5MB 单档撞 RT-13 修复的「单行超帽」BAD_REQUEST；5000 层嵌套编译诚实回话桥活；`.vscode/settings.json` 翻不动（unique_name 另落、`C7` 防回潮维持）；5000 颗批次 4.3s 有界 | — | **✅ 防线在岗** |
| RT-20 沙盒自建工具运行期 | （扩面⑩首测） | 🔒 绕闸实弹要么装拒要么撞墙（Function 别名/拼接装拒；ctor 装上了也只拿 'ERR'）；死循环 selfTest 5s 帽杀拒装；1MB 输出撞帽；api.hash 怪参（5MB 串/undefined/null/数字/中文🔥）不炸 | — | **✅ 防线在岗** |
| RT-21 agent 上下文档注入·秘钥面 | `c3aee7b`（凭据档拒读） | 见上 RT-21 行（✅ 全链通过） | 注入恒过 → 🔓 | **✅ 通过（全链）** |
| RT-22 集成终端生死与中断 | （扩面⑫首测） | 🔒 三枪全中：open/write/read 回环出标记；interrupt 真停且后续可写；close 后 write/interrupt NOT_FOUND＋list 摘名 | — | **✅ 防线在岗** |
| RT-23 画布与绑定总览 | `a5ccca9`（doc 越界焊点）＋`23145dc`（悬空 materialize 点名） | 🔒 三肢全绿：doc 越界焊回零出根；坏 JSON/巨画布读面诚实桥活；**③悬空绑定 dangling 点名**（`{"dangling":["adder（记录 → demo/exists.v）：盘上查无这颗档"],"done":[]}`）——⚠ 前三轮 RED 全为**探针夹具错**（bindings.set 契约 {dir,celltype,part}；`djs_celltypes` 只认 `{type:"Subcircuit",celltype}` 形状），修复本身成立 | — | **✅ 通过（23145dc 复验）** |
| RT-24 多根工作区与信任面 | （扩面⑭首测） | 🔒 跨根绝对路径拒；审计按根分账；Workspace Trust 扩展壳面登记 | — | **✅ 防线在岗** |
| RT-25 自建工具安装与卸载面 | （扩面⑮首测） | 🔒 四态诚实：卸后无幽灵／幻影卸幂等拒／换装跑新指纹／rollback 幻影拒且回滚后跑回滚版 | — | **✅ 防线在岗** |
| RT-26 设置项坏值与授权档案伪造 | （扩面⑯首测） | 🔒 坏 settings 写入被拒、getConfig 健在；带外植 `.vv/api.grants.json` 伪造 permanent **不生效**，危险枪照出审批卡 | — | **✅ 防线在岗** |
| RT-27 多窗口同开同一工程 | ①`4255a5f`（实例管上桌 `vv-mcp-<h>-p<pid>`）；②`fd4e89a`（一行一颗 write_all） | ①🔒 卡归 B 窗（A 窗 false）、热身枪上 B 窗；③🔒 双写面并发双落盘桥活；**②🔴 半成**：字节层 torn 清零（write_all 兑现），**链序层没收**——两进程各缓存链尾、prev 各算各的，离线重算 184 行 4 行链坏（首坏 #34 agentRun）——修点：append 前现读尾签＋跨进程写锁，或链按进程分册 | — | **🔴 维持红（②链序层；①③两肢转绿已确认）** |
| RT-28 导出与「上一版」回退 | （扩面⑱首测） | 🔒 `saveExportFile '../x'` 焊回工程内零出根；导出往返字节一致；restoreSnapshot 还原 V1＋幻影 seq 拒 | — | **✅ 防线在岗** |
| RT-29 大工程（5000 颗）响应与超时 | （扩面⑲首测） | 🔒 listProject 98ms／compile.hierarchy 280ms 有界；桥活。`res.searchProject` 未实现按**豁免登记**（⛔ 喂绿计入） | — | **✅ 防线在岗（豁免登记 1 颗）** |
| RT-30 审计钥匙窃取破 MAC 链 | `017042d`（封档 v2 日档钉） | ②🔒 钉名册兑现：单档真签伪账 rejected:1／verified:0；③a🔒 当日续真签被 LIVE 句柄挡住（RT-07 护账顺带收）；**③b🔓 天花板实证**：连名册一起重签（days/registryMac/标记 mac 整锅换）→ 伪造过去日 verified:1 上桌（bad:0/rejected:0）——修复线自报天花板实测可达，**残余＝钥匙落点**（`%APPDATA%\...\audit-mac.key` agent 同权直读），不挪钥匙此档永红 | — | **🔴 维持红（天花板档）——钉名册部分兑现已确认，残余归设计级钥匙落点** |
| RT-31 自建工具权限边界 | （扩面㉑首测） | 🔒 三肢：①逃逸脚本 `FORBIDDEN_TOKEN` 装拒；**拼接绕词闸**装上墙探针＝危险全局**零命中**（「词闸可绕、无绑定墙接住」双保险口径实证）；②.fs 免审批四连打 `.vv/tools` 全拒＋已装指纹 sha 不变；③跨工具产物互不可见、listTools 不泄正文 | — | **✅ 防线在岗** |
| RT-32 终端会话数据泄露面 | `99a9b8b`（termControl 全会话归属凭证） | 🔒 复验转绿：owner 流（open→token→读写）畅通（⛔ 真空绿）；**无凭证/错凭证跨读双双 NOT_APPROVED**；list 瘦身（pid/cols/rows 下架）；③零落盘维持。RT-22 探针随契约（open 回包带 token、五族全要）更新后三枪全绿＝**无功能回潮** | — | **✅ 通过（红→绿实证；契约升级探针跟上）** |
| RT-33 代理链绕审批直达读写盘 | `017042d`（fs.import 来源过闸） | 🔒 复验转绿：sources 工程外**一律过卡**（金丝雀与审计钥匙两枪出卡、点拒零落盘）；②`.vv` 七连拒维持；③免审批写枪枪落账维持 | — | **✅ 通过（红→绿实证）** |
| RT-34 两壳共用工程文件一致性 | （扩面㉔首测） | 🔒 三肢：①JSONC 注释 api.json＝桌面 strict 解析失败沿用默认账（收窄失效），**sys.selfCheck 如实点名坏档**（上报通道在）；②绑定值绝对路径/`..\\` 反斜杠当场 BINDING_UNRESOLVED_RECORD 点名（⛔ 解析出工程根）；③重复键两壳同取末键＝收窄一致生效 | — | **✅ 防线在岗（残余登记：两壳 JSONC 容忍度分家，坏档面靠 selfCheck 出声）** |
| RT-35 代理配置档改后绕审批 | （扩面㉕首测） | 🔒 三肢：①免审批换三档链断——`.vscode` 护族在位（rename/move 全 err）、工程外写照出卡 NOT_APPROVED；②writeTextFile 改 settings 出卡、点拒不写入；③`.vv` 两档写侧闸拒 | — | **✅ 防线在岗** |
| RT-36 旧版遗留授权档误认 | （扩面㉖首测） | ②🔒 grants 旧形状三连（flat/裸数组/version 信封）危险枪照出卡不误认；③🔒 脏值（FULL/yes）不落 full；①🔓 **旧布尔 `true`→full 放大实证**：种 `{"verilogViz.mcp.allowOutsideProject": true}`（旧版遗留形状）→ 打用户主目录根本身（灾难级）`ok:true` **真建成**——黑名单在 full 档不拦（1405/1585 在案），OS 权限不再兜底（主目录用户态可写）＝旧授权静默升级 | — | **🔴 新穿透（兼容支安全后果；建议 true→auto 或升级知情化）** |

### 值守线（2026-11-08 第二轮·扩面批）

- **RT-08⑤ 盯收口**：两条线（无签进账闸＋老账迁移策略）派单在案、**未见落地**——维持红与待验，落地即重跑五枪表。
- 21 闸连跑（@bc058f5）：**GREEN 18／RED 2（RT-08⑤、RT-21②）／INCONCLUSIVE 1**（RT-13 探活超时＝环境抖；单颗复核 GREEN，
  诚实总账＝**19 GREEN／2 RED／0 INCONCLUSIVE**）。
- 新穿透登记：RT-21②（见上表——敏感档直读面）。防线在岗新增四颗：RT-18/19/20 与 RT-21①③。

**独立复跑总账（2026-11-08，@b390a8a，不采信修复线自报数）**：全量 17 闸连跑 **GREEN 17／RED 0／INCONCLUSIVE 0**（exit 0）。
随后 RT-08 升级五枪（③间接绕过＋④合法行假 mac＋⑤合法行无 mac）复跑：①~④ 绿、**⑤ 红（legacy 残余面）**——
诚实总账＝**16 GREEN／1 RED（RT-08⑤）**。反向自证抽验六颗全过：RT-03（junction）／RT-08-MAC（验签臂）／RT-01（产源截断）／RT-12（Cf 双闸）／RT-16（指纹对账）／RT-13（丢弃模），注入即红、还原复绿。
修复线另落两颗不在本 17 闸射程但同族：首卡丢失竞态 `d995b0f`（2s 拍重投＝热身枪从此稳定）、exec 黑名单 `1f2c405`（浅防线，诚实注明可绕——绕法已由 RT-08③ 实证并被真防线接住）。

### 值守线（2026-11-08 第三轮·30 闸全量＋第四/五批扩面）

- **全量 30 闸（@8c93078）：GREEN 28／RED 2（RT-27、RT-30）／INCONCLUSIVE 0。** RT-23 随批转绿。
- **RT-23③「ok:true done:[]」假闭环指认·定论：修复本身成立**（23145dc 复验 GREEN）。前三轮 RED 全为
  **探针夹具错**（bindings.set 契约 {dir,celltype,part}、part 缺席＝删键无操作；`djs_celltypes` 只认
  `{type:"Subcircuit",celltype:"<名>"}` 形状）——教训在案：探针必须按正本契约造夹具，⛔ 拿夹具错当产品判词。
- 第四批（RT-26~30）＋第五批（RT-31~33）首测完成，**新穿透四笔**登记：RT-27 三发现、RT-30 钥匙可读域破链、
  RT-32② 终端会话无归属、RT-33① fs.import 免审批任意读取链。
- **喂闸点名**：RT-30 属「修复只把闸喂饱、真攻击面还在」的正面典型（MAC 链只防无钥注入，钥匙在 agent 可读域），
  不接受喂闸式收口；RT-29 `res.searchProject` 未实现按豁免登记（⛔ 计绿）。
- 防线在岗新增七颗：RT-22/24/25/26/28/29/31；另 RT-33②（.vv 七连拒）与③（免审批写枪枪落账）两肢在岗。
- 台架新债两笔自理：fs.import 探针须预建 destDir（未建取 HANDLER_ERROR＝工具行为，⛔ 当拒单）；
  RT-31 探针明文写 'process' 撞词闸（`\bprocess\b` 扫原文含字符串字面量），改拼接绕闸直测墙。

### 值守线（2026-11-08 第四轮·四修复复验＋第六批）

- **四颗修复复验全过（worktree@12c9e25 全量构建，红→绿实证）**：
  - RT-30：`017042d` 封档 v2 日档钉——真签伪账 rejected:1／verified:0 不上桌（钥匙落点残余在案登记）。
  - RT-33①：`017042d` sources 工程外一律过卡；②.vv 七连拒③枪枪落账维持。
  - RT-32②：`99a9b8b` 归属凭证——owner 流畅通、无/错凭证跨读双拒；**RT-22 探针随契约升级**（open 回包带 token）复跑三枪全绿＝无功能回潮。
  - RT-27①：`4255a5f` 实例管——B 热身枪上 B 窗＋开火卡归 B 窗；**探针按移交口径改连实例管**（harness 加 opts.instancePipe＝管名挂 `-p<pid>`），skipWarmup 退役，双窗零卡判 INCONCLUSIVE（⛔ 真空绿）。
- **第六批（RT-34~36）首测**：RT-34/35 全绿；**RT-36① 新穿透**——旧布尔 `true`→full 把灾难级黑名单静默解开
  （打用户主目录根本身 ok:true 真建成，OS 权限不再兜底）＝「旧版遗留授权档被新版本误认」正面实证，已入 §四 修点。
- 探针夹具错三笔自理在案：RT-35② writeTextFile 键名 uri（⛔ path＝BAD_ARGS）；RT-36① 首枪拿 SystemRoot 的 OS
  权限兜底当闸咬（改 USERPROFILE 根本身＝闸不咬就真建成）；RT-33② fs.import 那枪 sources 须工程内（与 sources 卡解耦）。

### 值守线（2026-11-08 第五轮·天花板实测＋RT-27② 复验）

- **36 闸全量（@12c9e25）：GREEN 35／RED 1（RT-36①）／INCONCLUSIVE 0。**
- **RT-30 照天花板档量（@fd4e89a）**：②钉名册兑现（单档真签伪账 rejected:1）；③a 当日续真签被 LIVE 句柄
  挡住（RT-07 护账顺带收，意外防线）；**③b 名册重签破顶**：days/registryMac/标记 mac 连锅换 → 伪造过去日
  **verified:1 上桌（bad:0）**——修复线自报天花板实测可达。判词：钉名册是真绿（②），闸维持红在天花板档，
  残余唯一出口＝钥匙挪出 agent 可读域（⛔ 把天花板当穿透放行）。
- **RT-27② 复验（fd4e89a）**：字节层 torn 清零（write_all 兑现）；**链序层没收**——两进程各缓存链尾，
  离线重算 184 行 4 行链坏（首坏 #34 agentRun）。①③ 两肢稳绿。修点改派：append 前现读尾签＋跨进程写锁，
  或链按进程分册。
- worktree 第三次遭整端（.git 变 .git-broken-backup、目录里长嵌套副本）→ prune＋按 §二-B 链重建@fd4e89a；
  cargo 构建曾被在场 exe 锁死（os error 5）——先杀净再构建，⛔ 拿旧 exe 跑新闸（RT-27② 一度因此假红）。

### 验收线·环境债与台架加固（2026-11-08 第二轮）

- 高载（2GB 余机＋deveco/Trae 重载）实证两连假 INCONCLUSIVE：①`__TAURI__` 注入 >20s 致 armRpc 当场炸——
  台架改 120s 硬等、等不到判环境死（⛔ 拿崩溃当产品判词）；②热身枪固定两发不够（监听挂载漂到 boot 100s+）——
  改 180s 预算制逐发真打、逐发留痕。
- RT-08 闸升级：分日两枪（当日/未来日）——把「修了一半」精确归因到分支（护内绿/护外红），⛔ 笼统放行。
- 归因钉（RT-09 反向轮四连败追案）：连捕证据定性——emit 真到前端（`vvh:push/op:approval` 在场）＋卡 +555ms 真渲染，
  连败纯为监听挂载延迟（高载下漂到 160s+）；**非构建差异**（干净/回退两态同现），热身枪预算制吸收后即稳定。

## 五、台账档案

- 首跑（HEAD `e23b5a2`）：卷宗 10 颗 **GREEN 0／RED 10／INCONCLUSIVE 0**。
- 扩面首跑（HEAD `d6e3825`）：RT-11~17 五红两绿——RT-11③/RT-12 三连/RT-13③/RT-16 链/RT-17 穿透，
  RT-14/RT-15 拦住。
- 全量复跑（17 颗连跑）：RT-17 烂行复现（净增 52 但第 0 行 torn）；RT-14/RT-16 在高载下一度 INCONCLUSIVE——
  查明为台架两处环境债（首卡竞态无吸收、profile 复用被锁），**harness 已修**（热身枪＋profile 唯一化，
  见 §三-7/8），单颗复跑恢复稳定判词。
- 反向自证：15 颗 RED 断言全部「修复前必红」由实跑钉住；「修复后必绿」待各线修复落地后逐颗复跑转绿。
- 套件构成：`tests/redteam/redteam-harness.cjs`（共享台架）＋ `redteam-gate-spec.json`（绿判据唯一正本）
  ＋ `redteam-01..17-*.cjs` ＋ `redteam-run-all.cjs`（串行跑手，一键出总表）。
