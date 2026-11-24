# 89 格全量批跑预案（2026-11-05 拟）

**⛔ 本预案只落纸不执行——等「开跑」口令。拟定时另两条线在编译，跑全量必被污染。**

名册主人＝`run-all.cjs` GATES 现读（拟定时 89 格；开跑时以现读为准，⛔ 用旧 87/88 名单）。

## 〇、开跑前置闸（全部满足才起第一颗）

1. 用户明示「开跑」。
2. `git status`：他线无在途 `src-tauri/*.rs`、`src/**` M 态（cargo/rustc 活跃＝r352 与编译类必污染；HMR 全量重载＝成片 context destroyed，2026-11-05 r53 批跑实测踩过一次）。
3. `Get-PSDrive C` free ≥ 10 GB（记入批跑账头）。
4. 同机无重载源：`Get-Process` 查 deveco*/游戏/cargo/rustc（污染轮真凶清单）。
5. 预热一轮：起 vite＋Edge headless 首启＋页面真挂载通过，再关（恢复轮教训：冷启动把 r13/r17 打成 goto 超时）。

## 一、分批

- **6 批 × ≈15 颗**，按 run-all 名册顺序切；全程串行、一次一个 Playwright 实例。
- 格间静默 5s（run-all 现口径）；**批间静默 60s**，批尾记一次 C 盘 free＋grep 批日志 `ERR_INSUFFICIENT_RESOURCES`。
- 重件分散：r164、r352、agent 线（r163c/r422/r424/r425/r429）分入不同批，⛔ 三颗重件连跑。

## 二、必须单跑复核的颗（批跑绿也要单跑留档）

| 颗 | 理由 |
|---|---|
| r352-cargo-warnings | 起 `cargo build`——与他线 Rust 编译互斥；他线在途则**跳过挂账**（口径不变，不替他线判） |
| r164-desktop-compile | monaco ≈6MB 资源族＋60s waitForSelector，污染轮资源不足首爆颗 |
| r163c / r422 / r424 / r425 / r429 | agent/桌面线：CDP 口＋sidecar 占用，彼此互斥 |
| r401 / r402 | 开窗行为类，可能干扰后续颗的窗口焦点 |

单跑口径：`node tests/<颗>.cjs` 逐颗、一次一个、颗间 5s。

## 三、四态判定口径（与污染轮账一致）

- **GREEN**：exit 0 且 0 fail 0 unverified。
- **RED**：断言失败且诊断指向产品语义（如 r53 新口径「引擎在跑而不按表走」）。
- **ENVRED**：起服超时 / `page.goto` 30s 超时族 / `ERR_INSUFFICIENT_RESOURCES` / `Execution context was destroyed`（他线 HMR）/ FATAL——⛔ 不算绿，逐颗单跑重判。
- **SUSPECT**：批跑红而单跑复绿，或两次单跑读数不一致——两笔原始读数都入账，不判绿。
- **NOVERDICT**：闸自身守卫路径（如 r18「paper 20s 没起来打 UNVERIFIED 后干净收尾」）——不作数，如实报。

## 四、熔断条件（任一命中 → 立即停手回报，⛔ 硬跑剩余批次）

1. 一批内连续 ≥5 颗起服族 ENVRED（goto 30s 超时 / FATAL 服务未起来）。
2. 批日志出现一颗 `net::ERR_INSUFFICIENT_RESOURCES`。
3. C 盘 free < 6 GB。
4. 单批内 ≥3 颗 `Execution context was destroyed`（＝他线正在改 src，HMR 在咬）。
5. 同机再现重载源（编译/游戏/全局钩子）——污染轮与死机轮的双重教训。

熔断后处置：停 spawn、保留已跑批日志、按 §五 落账并回报，等指令。

## 五、跑后动作

1. 逐颗四态表落 `docs/GATE_RUN_<日期>.md`（RED/ENVRED 附原始失败首行——提取件口径同 `.tmpbuild/gates-87-firstbad.txt`）。
2. ENVRED 逐颗单跑重判（一次一个实例）；SUSPECT 不折绿。
3. 与干净基线对照：污染轮账 §七 复绿名单＋本轮 §四结案项（r53[6] 已结案、r352 维持挂账），逐颗写「真红/假红/存量挂账」。
4. 名册对账：`gates-count` ⇔ run-all 现读 ⇔ `_cellsBaseline.json` 三处同值；漂移颗逐颗点名（新增＝谁入库）。

## 六、资源预算（按实测外推）

- 单颗 30–90s（重件 ≈3min）＋格间 5s＋批间 60s → 全程 ≈1–1.5 小时。
- 磁盘：9 颗实测耗 0.08 GB → 89 颗外推 <1 GB（前提：他线不并发编译）。
- 峰值内存：单实例串行（污染轮「中间开几十个 headless 实例啃空间」的形态从机制上排除）。
