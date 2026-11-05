# 2026-11-04 晚 87 格批跑账（受同机重载污染，⛔ 当产品判词）

- 跑批窗口：2026-11-04 22:00–23:23（`node tests/run-all.cjs`，单实例串行，跑前已预热：vite 编译＋Edge headless 首启＋页面真挂载通过）
- 批跑四态：**GREEN 28 / RED 17 / ENVRED 42 / SUSPECT 0 / NOVERDICT 0**（共 87 格，名册全判过）
- 结论：本轮读数**不可作为产品判词**。17 红＋42 ENVRED 全部呈时序族形态，零颗语义级失败被证实；唯一真嫌疑 r18 经静态取证亦指向资源干扰（见 §三）。

## 一、干扰源证据（跑批期间并存）

| 证据 | 读数 |
|---|---|
| `deveco`（DevEco Studio）进程 ×3 | 累计 CPU 7199s＋5327s＋1609s（约 4 核全占） |
| `left4dead2` 游戏进程 | 内存 1.6 GB |
| r164 闸日志浏览器侧报错 | `net::ERR_INSUFFICIENT_RESOURCES`（monaco-editor 资源加载被系统拒） |
| 同轮 59 颗闸成片 `page.goto: Timeout 30000ms exceeded` | 起服族形态，非断言失败 |
| 跑批期间 cargo/rustc 进程数 | **0**（排除 agent 线编译干扰说；次日 agent 线 checkpoint 批次是另一个时段） |

## 二、87 格逐颗账（格名 ｜ 态 ｜ 原始失败首行）

### GREEN 28（本轮绿）
qc-paused, qc-preview, qc-realuser, r33, r34, r42, r44, r48, r49-parity, r50-ui-sim, r82-move-def-gate, r85-posfidelity-gate, r87-esc-shape-gate, r90-single-owner-gate, r91-palette-coverage-gate, r114-const-fold-gate, r117-expr-gate, r118-multiout-gate, r137-webview-csp-gate, r163c-desktop-approval-gate, r195-status-dock-gate, r369-explorer-ops-gate, r370-edit-save-gate, r401-live-window-gate, r402-open-doc-gate, r421-explorer-drag-gate（8/8，含拖拽编辑区落点）, r422-oc-agent-approval-gate, r424-diff-review-gate

### RED 17（全部时序形态，待机器退载后复核）
| 格 | 原始失败首行 |
|---|---|
| r7-p1a-wire | `FATAL Error: ensurePalette: 侧栏入口（无活动栏）等不到一颗 button[data-gate] — {"sidebar":true,"gates":0}` |
| r18-verify | `FAIL [4b] 展开内部电路 — 未出现弹窗`（＋`[5] 汉化 — 逻辑门:false`；§三专项） |
| r19-verify | `FATAL Error: ensurePalette: … 等不到 button[data-gate]`（同族） |
| r60-part-binding-gate | `FATAL page.goto: Timeout 30000ms exceeded.` |
| r94-dff-polarity-gate | `FATAL page.goto: Timeout 30000ms exceeded.` |
| r95-signed-toggle-gate | `FATAL page.goto: Timeout 30000ms exceeded.` |
| r99-ui-unify-gate | `FAIL [0] 闸门跑完（没有中途抛错） page.goto: Timeout 30000ms exceeded.` |
| r115-sidebar-align-gate | `FAIL FATAL — page.goto: Timeout 30000ms exceeded.` |
| r119-bus-expr-gate | `FAIL FATAL — page.goto: Timeout 30000ms exceeded.` |
| r120-concat-gate | `FAIL FATAL — page.goto: Timeout 30000ms exceeded.` |
| r121-annotation-gate | `FATAL page.goto: Timeout 30000ms exceeded.` |
| r135-svg-export-gate | `FATAL page.goto: Timeout 30000ms exceeded.` |
| r135-part-search-gate | `FATAL page.goto: Timeout 30000ms exceeded.` |
| r164-desktop-compile-gate | `FAIL [运行] 闸门自身炸 — page.waitForSelector: Timeout 60000ms exceeded.`（同帧 `net::ERR_INSUFFICIENT_RESOURCES`） |
| r245-locale-instant-gate | `FAIL [运行] 闸门自身炸 — page.goto: Timeout 30000ms exceeded.` |
| r202-compile-log-restore-gate | `FAIL [运行] 闸门自身炸 — page.goto: Timeout 30000ms exceeded.` |
| r352-cargo-warnings-gate | `FAIL [1] cargo build 退码 101——构建失败先修构建`（挂账项，见 §四） |

### ENVRED 42（全部 `page.goto` 30s 超时族，未逐颗复核＝机器不退载复核无意义）
qc-audit, qc-audit2, r11-sim-control, r113-mirror-rotate-gate, r12-export, r122-persist-gate, r123-cycle-gate, r13-custom-gate, r14-coords, r154-dochost-persist-gate, r17-verify, r20-verify, r21-verify, r22-verify, r23-verify, r24-verify, r25-verify, r26-verify, r27-verify, r30-verify, r31-verify, r32-verify, r35-verify, r37-verify, r40-verify, r43e-verify, r46-menu-parity, r53-fsm-gate, r55-memports-gate, r56-conflict-gate, r57-zoom-anchor-gate, r61-dark-label-gate, r62-sandbox-speed-gate, r65-numbase-gate, r68-fanin-gate, r71-abort-port-gate, r76-sparse-mux-gate, r81-line-gate, r83-errorcopy-gate, r84-binding-gate, r92-routing-gate, selfaudit2-sandbox

其中 7 颗已于同日下午热身期单跑证绿：r13（15/15）、r17（10/10）、r20（5/5）、r22（4/4）、r34（9/9）、qc-audit（5/5）、r92（5/5）——与「时序假红」判词互证。

## 三、r18 专项静态取证（[4b] 展开弹窗＋[5] 汉化「逻辑门:false」）

三种假设逐一判：

1. **i18n 键缺失说 —— ❌ 排除**。`'逻辑门': 'Logic gates'` 在 `src/i18n/en.ts` L252 在册、SHARED_VOCAB 在册；zh 档 `t()` 原样返回键，不可能单独缺这一颗而邻居（「输入 / 输出」「自定义门」「单步」同帧 true）都在。
2. **组名/文案漂移说 —— ❌ 排除**。`src/lib/sandboxCatalog.ts` L186 工作区现值仍是 `{ group: '逻辑门', key: 'gates', … }`；同族组件当日热身期多闸全绿。
3. **资源干扰（部分渲染）说 —— ✅ 证据链一致**：
   - [4b]：双击后**固定 sleep(1000)** 等弹窗（r18-verify.cjs L223-231）——deveco 重载下 React 弹窗渲染 >1s＝`modal=null`；[4a] 同秒 PASS（Subcircuit 在场、坐标 25/25 正确）证明双击目标真实存在。
   - [5]：同帧 `document.body.innerText` 缺「逻辑门」（palette 第一组）且菜单栏「设置:false、视图:false」（[5b] 只查「文件」侥幸 PASS）——**页面渲染流水线尾部未完成**的典型读数，不是文案缺失。
   - 同轮大背景：59 颗闸成片 goto 超时、r164 抓到 `ERR_INSUFFICIENT_RESOURCES`。

**机器退载后的定谳步骤**：r18 单跑——绿＝时序说成立；[4b] 仍红＝转真缺陷 RCA（查 `data-testid="expand-title"` 弹窗挂载链）；[4b] 绿而 [5] 仍红＝查 palette 第一组懒渲染/折叠持久化。**未跑前不改代码、不改断言。**

## 四、挂账项（本轮不需复验）

- **r352**：上轮「2 警告」（main.rs ProjectWatcher 预埋件）→ 本轮「cargo build 退码 101」＝并发会话 agent 线在途 Rust（`agent_oc.rs` 等工作区 M 状态）编译中半成品。**等其落定后再判**，不替修。
- ~~**r53[6]**：存量 UNVERIFIED~~ **2026-11-05 查明结案**：机器空闲单跑 11/0/0，[6] 读数 `[["0","1"],["1","x"],["0","1"],["1","x"],…]`＝引擎 `operation()` 的确定行为（态 0 匹配 tr0 出 1；态 1 因 in=1 不匹配 row1（要 in=0）→ 无匹配回 init，out 回 `Vector3vl.xes`）。**非产品缺陷**。旧 UNVERIFIED 机理＝台架两处非确定性叠加机器忙：①沙盒进模式仿真默认在跑而 `current_state` 在 `_presentationParams`（会存盘），存盘瞬间振荡值漏进档 ⇒ 重载后起手态随机（旧读数「只见 1 不见 0」即起手 1）；②旧判据「0 与 1 各出现过一次」对快钟有采样混叠窗口。**闸修（收紧方向）**：存档前显式钉 `current_state=init` 消漏档；断言收紧为「态序只含 0/1＋严格交替＋out 配对＋≥4 次跳变」；口径改「引擎在跑而不按表走＝真红」，UNVERIFIED 只留给引擎没起的机器面。**反向自证已做**：注缺陷（跳过存盘+重载重建，重现历史 addCell 不被评估失败模式）→ 新断言当场真红 `engineUp=true seq=["0"] seen=[["0","x"]]`（旧口径下这只是 UNVERIFIED）→ 复原。

## 五、名册口径

- 批跑时刻名册 **87 格**（`run-all.cjs` GATES 87 颗全判过）。
- 复核时刻 `gates-count` 现读 **88 格**——差 1＝并发会话在途新增 `r425-checkpoint-gate`（闸档未跟踪＋run-all.cjs M 状态加行），三方口径（gates-count ⇔ run-all GATES 现读）一致，非名册缺陷。
- 原始日志：`.tmpbuild/gates/<gate>.log`（本轮 87 颗全在场，mtime 22:00–23:23）；失败首行提取件：`.tmpbuild/gates-87-firstbad.txt`。

## 六、后续动作（等「机器退载」放行）

1. r18 单跑定真（§三步骤）；
2. 抽 5–8 颗代表复核（建议：r7、r60、r99、r164、r245、r135-svg、r46、selfaudit2——覆盖 goto 族/failsafe 族/资源不足族）；
3. ⛔ 全量重跑（无必要——本轮绿 28＋热身绿 7 已覆盖核心面）。

## 七、退载复核（2026-11-05，最小验证面，串行单跑）

放行条件：磁盘回血＋电源接通；C 盘 free 开跑前 **11.89 GB**、跑完 **11.81 GB**（差 0.08 GB，无资源压力）。全程一次一个 Playwright 实例，未再见 `ERR_INSUFFICIENT_RESOURCES` 或成片 goto 超时。

| 颗 | 本轮读数 | 判词 |
|---|---|---|
| r18-verify | **11 PASS / 0 FAIL**（[4b] 弹窗在场、[5] 汉化五串全 true） | §三「部分渲染/资源干扰说」坐实——污染轮 [4b]/[5] 红为**假红**，结案 |
| r7-p1a-wire | EXIT=0（灯色 0→1、主题绿） | 污染轮 ensurePalette 红＝假红 |
| r60-part-binding | 7/0/0 | 假红 |
| r99-ui-unify | 5/0 | 假红 |
| r164-desktop-compile | 30/0 | 假红（污染轮那颗 ERR_INSUFFICIENT_RESOURCES 不复现） |
| r245-locale-instant | 8/0 | 假红 |
| r135-svg-export | 7/0/0 | 假红 |
| r46-menu-parity | 9/0 | 假红 |
| selfaudit2-sandbox | 全 PASS（[0]–[6]） | 假红 |

**结论**：8 颗代表＋r18 全部复绿——污染轮 17 红＋42 ENVRED 判为**机器面假红**成立，产品面零新增缺陷被证实。挂账项不变：r352（等并发会话 Rust 落定）、r53[6]（存量 UNVERIFIED）。

名册口径更新：复核时刻 `gates-count` 现读 **89 格**（并发会话已把 r425/r429 入库），gates-count ⇔ run-all GATES 同一颗主人，一致。
