# 闸架构评估：从「一闸一浏览器」到分层（2026-11-05）

**一句话答案：名册现读 90 格里，0 颗必须开真机（真 Tauri/WebView2 证人在 `test:real` 另一册，不在本册）；76 颗必须开真浏览器（jointjs SVG 几何/可信输入/monaco/下载/CSP/生产构建就是被测物本身）；9 颗可降组件层（jsdom/happy-dom+vitest）；5 颗本就无浏览器。**

⛔ 本档是评估，不动代码。数据基础：名册与信号机械抽取（`.tmpbuild/gate-signals.txt`）、批跑日志 mtime 分布（单颗中位 45s/p25 43s/p75 86s，含 5s 格间静默）、本会话单跑实测。
名册口径说明：普查启动时 89 格，评估期间他线将 r430 入册 → **现读 90 格**（run-all.cjs GATES 为唯一主人）。

## 一、逐颗分诊（90 颗全列）

类定义：**A**＝必须真浏览器（理由逐颗写）；**B**＝可降组件层（happy-dom+vitest，现有基建）；**C**＝纯逻辑层（本来就不该起浏览器）；**D**＝重复覆盖标记。

### A 必须真浏览器（76 颗）

**A1 画布几何/可信输入族（jointjs SVG 量测、端口磁吸、真鼠标拖拽——jsdom 没有布局引擎，搬过去＝量到的全是 0）**（45 颗）：

| 闸 | 搬到 jsdom 会失去什么 |
|---|---|
| r7-p1a-wire | 拖线真鼠标路径＋端口圆心坐标＋LED 颜色渲染 |
| r11-sim-control | 工具条按钮真点击＋引擎运行态在 UI 上的反映 |
| r13-custom-gate | 子电路实例渲染＋端口布局几何 |
| r14-coords | 缩放平移下「模型坐标 1:1 跟光标」——纯几何量测 |
| r17-verify | 端口圆心 dx≈0、框选几何 |
| r18-verify | 反向连线拖拽、旋转角度、可视区落点、展开弹窗 |
| r19-verify | 调色板分组渲染、Dff 交叉互连拓扑 |
| r20-verify | 器件放置后端口自动长出（clk/极性）＋时序真仿真 |
| r21-verify | Mux sel 切换真值、右键属性编辑窗 |
| r22-verify | 总线合/拆/切的位宽渲染与真值 |
| r23-verify | Memory 端口阵＋真读写仿真 |
| r24-verify | 波形面板通道渲染（SVG 轨道） |
| r25-verify | 内存编辑器弹窗（2^abits 行 DOM） |
| r26-verify | 导出网表文本＋画布实例对拍 |
| r27-verify | Display7 段选渲染＋BCD 译码真值 |
| r30-verify | 模式路由（点侧栏不切板块）＋新器件端口渲染 |
| r31-verify | 右键二级菜单几何、磁吸、位宽自动转换 |
| r32-verify | 侧栏拖拽调宽（160-420px 实量）＋持久化 |
| r33-verify | 自定义门放置/展开图与编译模式几何对齐 |
| r34-verify | 重复 IO net 的端口 duplicity 渲染修复 |
| r35-verify | 坏连线门展开不白屏（渲染容错路径） |
| r37-verify | 复制到沙盒的文件夹递归＋嵌套子模块出图 |
| r40-verify | 子部件不堆叠坐标＋展开图钻取 |
| r42-verify | 两条管线（编译⇄沙盒）同设计对照 |
| r43e-verify | 深色主题文字色＋右键拖动不弹菜单＋走线即时 |
| r44-verify | 部件删除后菜单/面板联动、存取再绑定 |
| r46-menu-parity | 两模式右键菜单 DOM 逐条对账 |
| r48-verify | 参数在 编译JSON⇄沙盒cells⇄画布模型 三态往返 |
| r50-ui-sim | 编译模式单步/切换按钮的真效果（outputSignals 挂载点） |
| r53-fsm-gate | FSM 转移表弹窗＋真时钟仿真推进＋状态图弹窗 |
| r55-memports-gate | Memory 多口配置 UI＋真读写 |
| r57-zoom-anchor-gate | 滚轮缩放锚点几何不变量（光标处漂移 ≤3px） |
| r60-part-binding-gate | 部件删除后右键栏/画布联动消失 |
| r61-dark-label-gate | 深色主题文字色板实测（CSS 计算色） |
| r62-sandbox-speed-gate | 调速滑条拨动→引擎 interval 实测 |
| r65-numbase-gate | 进制开关点得动、存得下（UI＋持久化） |
| r68-fanin-gate | n 元门扇入重建＋断线如实报 |
| r71-abort-port-gate | 起线取消/被拒后端口值不留在 x（真拖拽） |
| r76-sparse-mux-gate | MuxSparse/Repeater 真接进沙盒仿真 |
| r82-move-def-gate | 跨文件夹移动自动补定义（拖拽＋文件树） |
| r84-binding-gate | 部件绑定单入口（工具栏钮/树右键） |
| r85-posfidelity-gate | 位置逐 id 对账（保存⇄重开几何保真） |
| r92-routing-gate | 走线方式全局一份＋改完立刻变（设置面板＋画布） |
| r94-dff-polarity-gate | Dff 极性/端口编辑窗＋极性真仿真 |
| r95-signed-toggle-gate | 有符号开关＋算术器件真值 |

**A2 真仿真语义族（引擎推进经 UI 全链消费——引擎那一半远期可抽 C，见 §三批③，但现断言与放置/持久化交织，整体留 A）**（9 颗）：r11（已列 A1）、r20/r21/r22/r23/r26/r27/r49-parity/r94/r95/r123-cycle-gate——⚠ 其中 r11/r20-r23/r26/r27/r94/r95 同时在 A1 表内计数，此处只标「engine 半＝C 候选」不重复计颗。r49（编译⇄往返逐拍输出一致）、r123（部件循环依赖渲染断环）计入 A 总数。

**A3 monaco/dockview 工作台族（jsdom 跑 monaco＝业界公认的痛，布局 API 半残）**（7 颗）：r135-part-search-gate、r164-desktop-compile-gate、r369-explorer-ops-gate、r370-edit-save-gate、r402-open-doc-gate、r401-live-window-gate、r430-context-inject-gate。

**A4 下载/文件事件族（Playwright download 事件在 jsdom 不存在）**（2 颗）：r12-export、r135-svg-export-gate。

**A5 生产构建族（被测物就是 dist 成品——vite preview 下跑，降层＝没测）**（3 颗）：qc-preview、qc-paused、qc-realuser。

**A6 壳行为族（CSP 强制是浏览器行为；窗格/活动栏几何）**（3 颗）：r137-webview-csp-gate、r115-sidebar-align-gate、r154-dochost-persist-gate（paper 持久化几何）。

**A7 真实拖拽/资源管理器族（HTML5 DnD 可信路径）**（1 颗）：r421-explorer-drag-gate。

**A8 杂项真机链**：r56-conflict-gate（编译冲突出图＝画布）、r81-line-gate（PROBLEMS 行号在屏幕层再证）、selfaudit2-sandbox、qc-audit、qc-audit2、r99-ui-unify-gate、r113-mirror-rotate-gate、r117-expr-gate、r118-multiout-gate、r119-bus-expr-gate、r120-concat-gate、r121-annotation-gate、r122-persist-gate。

（r83-errorcopy-gate 整体归 B：[1][2][3] 屏幕文案可降组件层、[4] 纯 fs 扫描抽 C——一颗三层活样本。）

### B 可降组件层（9 颗）

共性：被测物＝React 组件渲染/文案/状态机＋fakehost 应答，**不碰 jointjs 几何、不碰 monaco、不碰下载**。现有 vitest+fakehost 基建直接够得着。

| 闸 | 降层后验的东西不变 | 降层失去的（可接受性说明） |
|---|---|---|
| r195-status-dock-gate | 角标文案由 fakehost 应答折出、审批事件触发重读 | 真浏览器渲染终证——组件层已是同一 React 树，损失≈0 |
| r245-locale-instant-gate | 语言写入→当屏翻＋meta/lang 同步＋不重载 | 同上（[7] 纸不重铺那颗要 paper，建议该格留 A 或拆格） |
| r163c-desktop-approval-gate | 审批卡事实折文案、allow/deny 回执 | 同上 |
| r422-oc-agent-approval-gate | opencode 审批链（已有 vitest 逻辑层，此颗是接线证） | 同上 |
| r424-diff-review-gate | 分块卡→丢弃→写盘事件链 | 写盘事实由 fakehost hist 断言，不丢 |
| r425-checkpoint-gate | 名册照真念/三档回滚落定截枝 | 同上 |
| r429-oc-models-gate | 模型名册推送/补握、错误出路钮 | 同上 |
| r202-compile-log-restore-gate | 起手还原编译留档（诊断区/问题单复现） | 同上 |
| r83-errorcopy-gate [1][2][3] | 屏幕/问题单中文（[4] 抽 C 后本闸瘦身） | 屏幕层证人移 jsdom——文案断言与 DOM 无关，可信 |

### C 纯逻辑层（5 颗，本就无浏览器——证明这层在册）

| 闸 | 现形态 |
|---|---|
| r87-esc-shape-gate | 静态源码形状扫描（node） |
| r90-single-owner-gate | 静态单一主人扫描（node） |
| r91-palette-coverage-gate | 元件库⇄映射表静态对账（node） |
| r114-const-fold-gate | djs.transform 常量折叠（node，不渲染） |
| r352-cargo-warnings-gate | cargo build 警告数棘轮（纯进程） |

### D 重复覆盖（1 对真重复＋3 组同形异断言）

- **真重复**：qc-paused ⇄ qc-realuser（档头自写「唯一差别」＝暂停态路径；判据大面积同形）。**建议**：合成一颗参数化闸（`QC_MODE=paused|realuser`），裁决留给用户。
- **同形异断言（不建议并）**：r20/r21/r22（器件批次族——同「放置→端口→仿真→持久化」形，断言各钉各器件，并了＝回归粒度变粗）；r33/r34/r35（自定义门族——各钉一次历史修复）；r37/r40/selfaudit2（文件夹组织族——断言重心不同）。

### 统计

**A=76（85%）｜B=9（10%）｜C=5（5%）｜D=1 对真重复**。A 里 engine 半可抽 C 的远期候选 9 颗（不改变 A 计颗）。

## 二、共享实例方案

### 4. 设计：一次起服＋一个 browser＋每颗闸新 context

```
runner（run-all.cjs 改造）
 ├─ spawn vite（一次，端口固定/轮换）
 ├─ chromium.launch(EDGE, --remote-debugging-port)
 └─ for gate in GATES:
      browser = chromium.connectOverCDP(...)
      ctx = await browser.newContext()   // 每颗闸一颗新 context＝新 page
      await gate.run(ctx)                // 闸签名从「自起自灭」改成「领 context」
      await ctx.close()                  // 销毁＝清 localStorage/cookie/initScript
```

改造最小路径（⛔ 把 76 颗重写成模块）：闸保留进程形态，boot 段改 5 行——`VV_SHARED=1` 时跳过 spawn/waitForServer/launch，改 `connectOverCDP(process.env.VV_CDP)`＋`newContext()`。跑批器先起服务再循环。单跑（无 env）行为不变。

**隔离边界**：
- **能隔离**（每 context 独立）：localStorage/sessionStorage/cookie、`addInitScript` 注入的假宿主、页面全局对象（新 page＝新 window）、下载事件。
- **不能隔离**：vite 服务（无状态，安全）；**真实文件系统**（写 `test_files/`、下载目录——保持串行＋每颗独立临时目录兜住）；浏览器进程内存（累积——**每 25 颗重启 browser**）；端口/进程级副作用（闸里的 `process.on('exit')` 收尸钩在共享模式下由 runner 统一兜底）。

### 5. 收益估算（用实测数）

- 现口径：90 颗 × 中位 45s（含 5s 格间静默）≈ **68 分钟**干净轮（污染轮 87 格实测 83 分钟）。
- 每颗砍掉的固定成本：vite spawn 2-5s（node_modules/.vite 磁盘缓存在，省的是进程起停与模块图重建）＋Edge 启动 2-4s＋格间静默 5s→1s（无子进程回收竞争——run-all.cjs L103 注释记的那族假红正是这个竞争）≈ **8-13s/颗**。
- 共享后：90 × ~35s ≈ **53 分钟**（-22%）；B 层 9 颗迁 vitest（每颗 ~40s→<1s）再省 ≈6 分钟 → **≈47 分钟（-31%）**。
- **非时间收益更要紧**：ENVRED 的主战场就是冷启动窗口（goto 超时族全在起服段）——冷启动次数 90→1＋预热一次， ENVRED 面直接塌掉大半（本轮 r83 修证时 3 连 goto 超时、预热后一发穿透，就是这个机理的活证）。

### 6. 风险与兜底

| 风险路径 | 兜底 |
|---|---|
| 一颗闸崩掉带翻 runner | runner 包 try/catch——该颗标 FATAL、收 context、续下一颗（现状 run-all 已是这形态，不新增风险） |
| context 泄漏（闸忘 close） | runner 侧兜底 close；每 25 颗整 browser 重启＋计数入日志 |
| 假宿主状态跨闸（initScript 叠加） | 每颗新 context ⇒ initScript 不跨 context；runner 断言「上一颗 context 已销毁」再开下一颗 |
| 真实 FS 写入互踩 | 保持串行；下载/夹具目录每颗独立临时目录 |
| vite 被他线 HMR 咬（本会话实测：r53 批跑时 context destroyed） | 这是**环境问题不是方案问题**——预案熔断第 4 条（≥3 颗 context destroyed 停手）原样沿用 |
| 「共享后假绿」新形态（一颗污染下一颗） | **每颗闸尾加环境回执断言**：context 关闭后 runner 读 `browser.contexts().length` 应回 1（基准）；抽查颗在共享形态下重跑注入缺陷 |

## 三、迁移顺序与验收

### 7. 三批（按收益/风险比排）

**批① pilot（证明机制）**：runner CDP 化＋5 颗 A 先导（r7/r46/r60/r99/selfaudit2——全是本会话新近全绿、知根知底的颗）＋1 颗 B（r195，最简）探 happy-dom 路径。
**批② 主迁**：其余 71 颗 A 全部 CDP 化；r83[4] 类纯 fs 细胞抽成 node 格；D 对（qc-paused⇄qc-realuser）合并裁决（用户定）。
**批③ 降层**：B 层剩余 8 颗迁 vitest/happy-dom；engine 半抽 C 的 spike（r49/r94 先行——digitaljs 引擎在 node+DOM 桩下跑通才推其余）。

**可信度不降的验收法（每批必做）**：同一颗闸在新旧两形态下**用同一个注入缺陷各跑一次，必须都红**（例：r60 删部件文件后右键仍列它＝注入态；旧形态红、新形态也必须红；绿的＝迁移把牙拔了）。每批验收表落 docs/ 附两形态读数。

### 8. 不做的事

- ⛔ 为快删断言、降判定阈值、把 FAIL 改成 UNVERIFIED。
- ⛔ 把真浏览器专属项（jointjs 几何/可信输入/monaco/下载/CSP/生产构建）搬进 jsdom 假装测过——jsdom 没有布局引擎，搬过去量到的全是 0，等于没测。
- ⛔ 把 `test:real` 那册的真机证人（r332-r339/r420 族）拿浏览器层结论冒充。
- ⛔ 并同形异断言的历史闸（r20/21/22 族）——回归粒度是资产。
- ⛔ 迁移期单轨切换：新旧形态并存一轮，注入缺陷双红后才退役旧形态。

## 附：用户决策点

1. qc-paused⇄qc-realuser 合并（参数化）与否；
2. B 层 9 颗迁 vitest 的优先级（反馈提速 vs 迁移工时）；
3. engine 半抽 C 的 spike 是否排期（r49/r94 先行）。
