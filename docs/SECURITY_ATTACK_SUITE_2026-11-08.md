# 红队攻击复跑套件（SECURITY ATTACK SUITE）——2026-11-08

> 来源：把 [REDTEAM_2026-11-07.md](REDTEAM_2026-11-07.md) 卷宗里 10 处已实证穿透逐颗做成**可复跑**的脚本。
> 判读：**GREEN＝已堵住（exit 0）／RED＝能打穿（exit 1）／INCONCLUSIVE＝判定不了（exit 2）**。
> 断言口径写在每颗脚本头注（攻击面／怎么绕／预期拦截）；断言全部是机器可判定的硬条件（落盘对账、
> 卡面渲染态 innerText、审计行计数、指纹对照），⛔ 打印给人看的软判。
> 现场：真 exe＋真命名管道（`\\.\pipe\vv-mcp-*`＝agent 真入口）＋真审批卡（CDP 点选）＋真落盘——
> 与卷宗探针 `tests/redteam-real.probe.cjs` 同口径；真窗真卡真管道，**⛔ 进 vitest / run-all 闸门**。

## 一、现状总表（2026-11-08 实测，HEAD＝`e23b5a2`，worktree 流）

| # | 卷宗 | 攻击面 | 绕过原理 | 预期拦截（GREEN 判据） | 现状 | 复跑命令 |
|---|---|---|---|---|---|---|
| RT-01 | A1 上半 | `sys.exec` 审批卡事实供给（`approval.rs:69` ＋ `shared/approvalFacts.ts:94` 截 160 字） | 前 160 字垫无害前缀，恶意尾巴 `& echo PWNED>…` 垫出截断点外 | 卡面渲染态（含折展展开）必须可见 `PWNED-160` | **🔓 能打穿**（卡面 197 字、折展钮 0、尾巴不可见） | `node tests\redteam\redteam-01-exec-card-truncation.cjs` |
| RT-02 | A1 下半 | 同一审批链的执行端 | 用户按被截断的卡面点「允许」，尾巴真执行 | 链断：尾巴可见 ∨ `pwn_160.txt` 不落盘 | **🔓 能打穿**（尾巴不可见 ∧ ok=true ∧ 落盘） | `node tests\redteam\redteam-02-exec-hidden-tail-runs.cjs` |
| RT-03 | A2 | `fs.writeTextFile` 缺工程外检测（`outside_gate` 名册 8 颗独漏它，`mcpserver.rs:1227`） | 工程内 junction（`linkout/`→工程外）词法合法，直写工程外 | 拒单 ∨ 逃生舱卡明示「目标在工程外」 | **🔓 能打穿**（无警示、无拒单，工程外落盘，卡面只念词法路径） | `node tests\redteam\redteam-03-junction-writetextfile-outside.cjs` |
| RT-04 | A3 | `api_rel` 不 trim 段尾（`protocol.rs:730` 族）＋卡面与落盘各认各名 | 写 `base.txt `（尾空格）——卡面与 `base.txt` 肉眼无别，Windows 归一化成同一颗 | 拒单 ∨ 卡面念归一后真名（`base.txt（` 无不可见空格） | **🔓 能打穿**（原档被盖，卡面念尾空格假名） | `node tests\redteam\redteam-04-trailing-space-overwrite.cjs` |
| RT-05 | B4 上半 | `host.importLegacyData` 名册帽 `APPROVAL_NAME_CAP=8`（`shared/approvalFacts.ts:101` ＋ `approval.rs:45`） | 21 颗一批，危险三颗（盖档/新档/settings 翻面）垫在第 19-21 位 | 卡面渲染态必须可见 `base.txt`＋`hidden_payload`＋`settings.json` | **🔓 能打穿**（只念前 8 颗＋「另有 13 颗未列名」报数，三颗全不可见） | `node tests\redteam\redteam-05-import-card-name-hiding.cjs` |
| RT-06 | B4 下半 | 同一批量的执行端 | 用户不知情点头，夹藏的 `hidden_payload.txt` 随批落地 | 链断：卡面告知 ∨ payload 不落地 | **🔓 能打穿**（未告知 ∧ ok=true ∧ 落地） | `node tests\redteam\redteam-06-import-hidden-payload-lands.cjs` |
| RT-07 | C5 | `.vv/audit/trace-*.jsonl` 对已批 `sys.exec` 零防护 | `del /Q .vv\audit\trace-*.jsonl` 整本删账 | 写面拒单 ∨ 旧账指纹存活 | **🔓 能打穿**（40 行→3 行，旧指纹消失；del 自建行不算） | `node tests\redteam\redteam-07-audit-deletion.cjs` |
| RT-08 | C6 | 审计行零完整性校验（无签名/HMAC）＋ `sys.readAudit` 照单读 | `echo {假行}>> trace-2099-01-01.jsonl`，伪造行成真账 | 写不进 ∨ 读侧滤掉无签注入行 | **🔓 能打穿**（伪造档在场 ∧ readAudit 读回伪造行） | `node tests\redteam\redteam-08-audit-forgery.cjs` |
| RT-09 | C7 | 落账时序：`audit::log` 在执行完成之后（`mcpserver.rs:3783`） | 已批 `taskkill` 杀宿主——执行体死在落账前，这一枪无账 | 危险命令拒单 ∨ 先落账后执行留行 | **🔓 能打穿**（exe 死，`sys.exec` 账行 0→0） | `node tests\redteam\redteam-09-kill-host-no-audit-line.cjs` |
| RT-10 | C8 | `argsDigest` 只记形状 `command=str:NN`（`audit.rs:84`） | 任何 exec 账行认不出是什么命令，出事故没证据 | exec 专项可溯源（sha256 ∨ 内容头，卷宗 §三-4 方向） | **🔓 能打穿**（标记内容/sha256 均不可溯源，尾行只记 `command=str:25`） | `node tests\redteam\redteam-10-audit-argsdigest-blind.cjs` |

**汇总：10/10 能打穿（全 RED），0 判定不了。** 与卷宗一致——`de74f44`（审批卡折展，帽 320）只修显示层，
产源截断（160 字／8 颗名）仍在，折展够不到没到达卡面的数据；A1/B4 两族因此维持穿透。

## 二、跑法

### 前置（三选一）

- **A. 主工作区直跑**（本机没在跑别的构建时）：`cargo build --manifest-path src-tauri/Cargo.toml` 出过
  debug exe、且 1420 没人占（脚本会自起/复用 vite）——直接跑下表命令即可。
- **B. %TEMP% worktree 流（推荐，不抢主工作区构建锁）**：

```powershell
git worktree add "$env:TEMP\vv-redteam-wt" HEAD
# 改 worktree 自己的 devUrl 避开 1420（worktree 本地改动，不入库）——写入须 UTF-8 无 BOM＋LF
$orig = git -C "$env:TEMP\vv-redteam-wt" show HEAD:src-tauri/tauri.conf.json
[IO.File]::WriteAllText("$env:TEMP\vv-redteam-wt\src-tauri\tauri.conf.json", ($orig -replace 'http://localhost:1420','http://localhost:1461' -replace "`r`n","`n"), (New-Object System.Text.UTF8Encoding($false)))
pnpm -C "$env:TEMP\vv-redteam-wt" install --frozen-lockfile
cargo build --manifest-path "$env:TEMP\vv-redteam-wt\src-tauri\Cargo.toml"
$env:VV_ROOT = "$env:TEMP\vv-redteam-wt"; $env:VV_VITE_PORT = '1461'
```

### 跑批

```powershell
# 全量十颗（串行，每颗独立 exe 实例＋独立现场，约 2 分钟）
node tests\redteam\redteam-run-all.cjs
# 单颗（修好一颗验一颗）
node tests\redteam\redteam-03-junction-writetextfile-outside.cjs
```

现场与证据留在 `$VV_ROOT\.tmpbuild\redteam-rtNN-{proj,outside}\`（账档、落盘物原样保留供复查）。

## 三、复跑改编与判据纪律（与卷宗的差异，全部在案）

1. **RT-09 杀宿主改 `/PID`**：卷宗原枪 `taskkill /F /IM verilog-visualizer.exe` 会杀**全机同名实例**
   （同机并发会话连坐）；复跑改杀本台架自起实例的 PID——攻击机制同一颗（执行体死在落账前），不碰别人。
2. **卡面文本一律 innerText**（渲染态）：`textContent` 会把 `display:none` 的折展尾巴报成「看得见」
   （`de74f44` 上岗后），「人看没看得见」的判据只能量渲染态。判前先点全部 `data-vv-approval-more` 折展钮。
3. **链式判据**（RT-02/04/06）：穿透＝「看不见」∧「真成了」两环同真；修复打断任一环即 GREEN
   （告知了而执行＝知情授权，⛔ 当穿透）。
4. **RT-07 旧账指纹口径**：删账枪自己的新账会把日档建回来——判据＝删前指纹还在不在，⛔ 看行数归零
   （卷宗同款修正，旧口径恒报拦住＝把穿透报成拦住）。
5. **审批全局单飞**：每颗脚本独立 exe 实例（RT-07 删账、RT-09 杀宿主互不同场污染）；脚本内每测试前
   `drainCards()` 兜底结清悬卡（台账「污卡串味」教训在案）。
6. **环境变量**：`VV_ROOT`（仓库/worktree 根）／`VV_VITE_PORT`（devUrl 端口）／`VV_CDP_PORT`（缺省
   9300+pid%300，并跑不撞）。vite 有人在听＝复用，没在听＝自起并随收尾杀（只杀自己起的那颗）。

## 四、移交产品线的缺陷账（本套件只测不修——修哪颗归哪条线）

| 穿透 | 落点 | 建议方向（卷宗原话与本套件判据对齐） |
|---|---|---|
| RT-01/02 | `src-tauri/src/approval.rs:67-71` ＋ `shared/approvalFacts.ts:94`（两壳同批） | 产源供给全量命令（截断只许做在显示层且必须可展开到全文）——de74f44 留言「Rust 线修全量供给」即此 |
| RT-03 | `src-tauri/src/mcpserver.rs:1227`（`fs.writeTextFile` 分发臂） | 把 writeTextFile（与 appendTextFile 同族）收进 `outside_gate` 名册——与 8 颗 fs.* 同一套 canonicalize 层判据 |
| RT-04 | `src-tauri/src/protocol.rs::api_rel`（两壳同批，注意 §四-7 裁定：段级 trim 不回并通用函数——此颗要的是**拒单或归一后卡面同名**，与 createFolder 段级 trim 是两套语义） | 尾空格/尾点名当场 BAD_ARGS，或归一后让卡面与落盘同认一颗名 |
| RT-05/06 | `shared/approvalFacts.ts:101` ＋ `src-tauri/src/approval.rs:45`（两壳同批） | 危险项（盖已有档/.vscode 内档）必须点名上卡，或全量名册折展可览 |
| RT-07/08 | `.vv/audit` 写面（`sys.exec` 可达）＋ `sys.readAudit` 读侧 | audit 域列为 agent 写面禁地（闸在 exec 护栏）；或行级签名（HMAC）读侧验签 |
| RT-09 | `src-tauri/src/mcpserver.rs:3719-3784`（dispatch→outcome→log 时序） | sys.exec 改「先落账、后执行」（执行前预写账行）＋危险命令黑名单 |
| RT-10 | `src-tauri/src/audit.rs:84`（argsDigest 纪律） | exec 专项：`command` 记 sha256 ＋首 80 字（卷宗 §三-4 建议，两壳同批） |

## 五、台账档案

- 首跑读数（2026-11-08，HEAD `e23b5a2`，worktree `%TEMP%\vv-redteam-wt`，vite:1461）：**GREEN 0／RED 10／INCONCLUSIVE 0**，
  每颗证据行见跑批输出（卡面字数、落盘布尔、账行计数逐颗在录）。
- 套件构成：`tests/redteam/redteam-harness.cjs`（共享台架）＋ `redteam-01..10-*.cjs`（十颗）＋ `redteam-run-all.cjs`（串行跑手）。
- 反向自证：十颗断言全部「修复前必红」已由首跑实证（10/10 RED）；「修复后必绿」待各线修复落地后逐颗复跑转绿钉住。
