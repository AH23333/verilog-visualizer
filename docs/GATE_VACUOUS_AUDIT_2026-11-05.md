# 89 颗闸「假绿」静态普查（2026-11-05）

射程＝`tests/run-all.cjs` GATES 现读 89 颗＋共享底座（`_ui.cjs`/`_gateVerdict.cjs`）。纯静态：零浏览器、零跑闸。
方法＝**6 张模式网全覆盖 tests/**（每网命中均人工核读原文）＋三颗 Explore 逐颗深读佐证＋候选点主上下文复核。

## 结论先行

**89 颗里只挖出 1 颗残留低风险项（r83[4] 零文件扫描缘），高危三类（恒真/吞异常/恒 0 退码）名册内零命中。**
这批闸在「批次⑧恒 0 收口」（r17 先例注释族 r18-r22）、`_gateVerdict` banner↔逐行互核、skip→UNVERIFIED→SUSPECT 三层上已有系统性防御——普查读到的正是这种防御的形状。

## 一、五类判据逐类结论

| 类 | 判据 | 网/核读 | 结论 |
|---|---|---|---|
| 1 恒真断言 | `expect(true)`/`ok(true)`/`(true?ok:bad)`/同表达式自比 | 网：`expect\(true\)` 等四形 | **tests/ 零命中** |
| 2 吞异常 | `catch{}`/`catch(e){}` | 网：100 命中全核 | 名册内空 catch **全部是资源清理**（browser.close/server.kill/fetch 重试循环/端口收尸）；断言级吞异常零命中 |
| 3 永不到达/缺席即通过 | `if(x) ok()` 无 else、`toHaveLength(0)`/`count()===0` | 网＋深读 | `toHaveLength(0)` 全在 vitest 单测（射程外，且均有积极形态上下文）；**1 颗残留命中**＝r83[4]（见 §三） |
| 4 超时掩盖 | waitFor* 无 timeout、`.catch(()=>{})` 吞超时 | 网：waitForSelector 35 处全带 timeout；waitForFunction 60 处仅 r164 L389/L391 无显式 timeout；吞超时网 60 命中核 15 处 | 吞超时族**全是「机会性等待＋独立断言兜底」**（§二）；r164 两处无显式 timeout 走 Playwright 默认 30s＋超时抛错上抛——不空，记风格不齐 |
| 5 口径错位 | 恒 `process.exit(0)`、fail 计数漏加 | 网：process.exit 150 命中全核 | 名册 89 颗**全部条件退码**（`fail>0?1:0` 族）；恒 0 的全在名册外探针档（qc-gate 等，gateRosterGap 有豁免账）；fail 计数漏加未见 |

## 二、吞超时族核读记录（15 处全列——模式成立才放行）

形态：`waitFor*.catch(()=>{})` **只当机会性等待**，其后必有独立读数喂断言——断言不依赖那次等待的成败。

| 点位 | 兜底断言 |
|---|---|
| r195-status-dock L61 | L62-64 `badge()` 独立回读→b1 判 ok/bad |
| r195 L92/L105/L135（page2/pageF/pageOk） | L93-95 等 `rootTxt` 独立回读→bad 兜底 |
| r195 L112/L148/L167/L183/L203/L220/L239 | 各自后续 textContent 回读喂断言 |
| r195 L342/345/347（[17]） | L348-353 updCalls 前后比＋$eval 回读三判 |
| r195 L373/376/378（[18]） | L379-384 err18/g18/errRows 独立回读 |
| r245-locale-instant L46/67/70/93/109/132/134 | panelText/localeReadout/$eval 独立回读喂每格 if/bad |
| r154-dochost-persist L87/108 | L89-95/L110-117 `reopened`/`fresh` 独立回读 |
| r163c L68 | L69-75 `t1` 回读判 ok/bad |
| r164 L596（[10]） | L597-602 docErr/shDoc/homeLinkExit 独立回读 |
| r137-webview-csp L116-117 | `mounted` 旗在 L178（`(H.mounted?ok:bad)`）与 L262 hasTeeth 两处被断言 |
| r117-expr L174（closeWave） | 净场性质，[8] 真断言在 L178+ 独立 |
| r118/r119/r120 clearCanvas L37 角点点击吞 | Ctrl+A/Delete 是承重动作，后续 cell 计数断言兜住 |
| r135-svg-export L164（`dlP.catch`） | 档头注释自证：防 unhandled rejection 打死闸进程；`await dlP` 超时仍抛→FATAL |
| r421-explorer-drag L170 | rename 点击吞，后续 renamePath 落盘回读断言兜住 |

## 三、命中登记表（1 颗，P-low）

| 闸 | 行 | 类 | 为什么它可能永远绿 | 收紧方式 | 注入验证法 |
|---|---|---|---|---|---|
| r83-errorcopy-gate [4] | [r83-errorcopy-gate.cjs](file:///d:/Visual%20Studio%20Code/Something/verilog-visualizer/tests/r83-errorcopy-gate.cjs#L165-L178) L165-178 | 3 缺席即通过 | `walkSrc('src')` 若返回 0 颗文件（src/ 改名/挪走）→ `joined=''` → 禁句零命中 → `ok('…绝迹')` 照绿，详情串里「扫过 0 颗」只打印不断言 | **已修（df7f019）**：`scopeOk = presentFiles.length >= 50` 进断言，射程塌＝红 | **已验**：注缺陷（指空目录）→`FAIL [4] …扫过 0 颗…⛔ 射程不足 50 颗`（exit 1）→还原→复绿 5/0（中途 3 发 ENVRED goto 超时＝deveco×3 回场冷编译，预热 1583 后穿） |

⛔ 这颗闸主体**已验**（变异验证史在用户口径里）——本条是残留角度，非重复登记。

## 四、已验/防御层登记（不再重复施工）

- **已变异/注入验证**：r83-errorcopy-gate（用户口径已验）；r53-fsm-gate[6]（2026-11-05 本会话注入→真红→复原）；r421[7]（批次⑫-A 反向自证）。
- **恒 0 退码歼灭史**：批次⑧收口注释钉在 r18/r19/r20/r21/r22/r99 档头（"旧版恒 process.exit(0)"），现读全条件退码。
- **判据底座**：[_gateVerdict.cjs](file:///d:/Visual%20Studio%20Code/Something/verilog-visualizer/tests/_gateVerdict.cjs) banner↔逐行互核打架即 SUSPECT、UNVERIFIED>0 即 SUSPECT（「跳过⛔ 是通过」）、名册欠跑判红；19 颗闸的 `skip()` 定义逐颗核过——**全打 UNVERIFIED 行**（无一颗静默跳过）。
- **共享夹具**：[_ui.cjs](file:///d:/Visual%20Studio%20Code/Something/verilog-visualizer/tests/_ui.cjs) `clickGate` 点不到抛错（L222）、`sandboxPref` 环境不符响亮抛（L413-417）、`setSandboxPref` 回读 `landed:false` 强制调用方作废（L433-437）、`backToSandbox` 失败回 false 由调用方判。
- **反假绿内建**：r61-dark-label `minText` 闸（"没文字所以全绿"被 L80 硬拦）；r154[5] 反向臂（换空盘证 [4] 读的是磁盘）；r49-parity `vacuous` 自判（无变化不通过）。

## 五、覆盖口径（诚实声明）

- **模式网覆盖**：89/89（六张网扫的是整个 tests/，含名册全量）。
- **语义级核读**：本表 §二 15 处候选点＋B 块五颗（r57/r61/r62/r71/r83）＋底座两颗，逐行读原文；其余颗由三颗 Explore 深读佐证＋模式网零命中。
- **残留风险**：纯语义型恒真（如断言条件恰恒为真但无模式特征）无法用模式网排除——本轮三层证据（网/深读/抽核）除 r83[4] 外零发现，判这批闸的假绿风险为低。
- Explore 代理输出形态局限（片段摘要代替判词表）已计入——所有入表结论均以主上下文核读为准。

## 六、后续建议（不执行，只登记）

1. ~~r83[4] 补颗数硬断言~~ **已修已验（df7f019，三步验证齐）**。
2. r164 L389/L391 补显式 timeout（风格对齐，非缺陷）。
