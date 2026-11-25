# 审查⑦：DocApp 全深读 + R457 画布推送链行为推演（只读深度审查）

- 审查快照：分支 `agent` · HEAD `ca3d3d1`（盘上现读）
- 口径：绝对只读、零构建零测试；DocApp.tsx 351 行全文逐行、CanvasApp.tsx 推送面 + canvasCommands.ts 全文 + SandboxCanvas 推送/保存/卸载面逐行；宿主两侧（src-tauri + extension）发送端/认领端**全量 grep 钉名册**。行号可直接 grep 复现。
- 定位：本报告是审查④ **B-2**（「R457 画布推送协议的接线层零行为证人」）的行为层补刀——B-2 判的是「没有行为测试」，本轮用**读码画时序**回答「如果现在接线/未来接线，链路每一步会发生什么」。
- **总计 12 条：P0 × 0，P1 × 0，P2 × 9，P3 × 3**。⛔ 复报 `01-frontend-shell-canvas.md` 已列的 20 条（P1×3 + P2×17）；与 01-P2-7 / 01-P2-8 同族不同面的两条已明确划界（见 08/09 条目内的「与旧账划界」）。

## 一、推送链时序图（文字版，读码画线）

### 1. 现状（R457 已落，HEAD ca3d3d1）：**链路两端悬空**

```
发送端（宿主）                        接收臂（webview）                        执行体                              回执上行
────────────────                    ──────────────────────────────         ──────────────────────────         ─────────────────────────────
【不存在】                          CanvasApp.tsx:328-368                    CanvasApp runCanvasPush:252        postCanvasAck（两格各一份拷贝）
  · src-tauri 全量 grep             window.addEventListener('message')       ├ simToggle/simSpeed/simWave/       CanvasApp.tsx:47 / SandboxCanvas.tsx:69
    canvasCmd/canvasAck/            ├ parseCanvasPush(d)                     │  simInputs → 同步 setState          try { getVsCodeApiOrNull()
    "cmd:" 带 cmd 的 emit：零       │   ├ null → 旧臂 switch:344             ├ simStep → canvasRef.current?      ()?.postMessage(reply) } catch {}
  · extension.ts:221-223 只发       │   │  (compile/sim.action/export.       │  .stepOnce()（?. 空引用静默）      ├ VS Code 壳：宿主 onDidReceiveMessage
    旧包（op:'sim'+action、         │   │   format/configChanged）           ├ export* → doExport*() 异步         只认 vvh:'req'（extension.ts:595，
    op:'export'+format、           │   └ 命中 → runCanvasPush(p)            │  then(reportExport)                customEditors.ts:226 同）⇒ res 信封
    compilePanel.ts:127 旧         │     └ ok=runCanvasPush(p)              │  ack 在落定**之前**发              被 if 挡掉 ⇒ 静默丢弃
    compile push，无 cmd           │       ├ false ⇒（带 id 时）           └ return true/false                  └ 桌面壳：垫片 invoke('vvh_request')
  · mcpserver.rs 工具名册无        │         canvasPushReply(ok:false)                                          → protocol.rs route():167 vvh='res'
    sim.*/export.*/expr.*          │       └ true ⇒ ok:true                                                    → Route::Other:145 ⇒ eprintln
                                   SandboxCanvas.tsx:2905-2916（监听 deps []）                                  「丢下不认识的信封」＝黑洞+日志噪音
                                   ├ parse null ⇒ 忽略（无旧臂，:2908 刻意）
                                   └ 命中 → canvasPushRef.current(p):2886-2904
                                       └ 同上形状，ok:false 仅 exportJson 无 activeFile 一支
```

结论：**前端执行臂两处都在岗、协议纯函数 + 18 格单测在岗（tests/unit/canvasCommands.test.ts），但整个仓库没有任何一处发出带 `cmd` 的包，也没有任何一处认领 `canvasAck`**。R457 接的是「电路板」，电源线两根都还没焊。canvasCommands.ts:19 文件头注释「宿主按 `op==='canvasAck'`（并兼容 `vvh∈{'res','push'}`）＋ `id` 认领」是**假声明**——两壳都不认领，桌面壳还把 res 信封当未知信封记日志。

### 2. 未来接线后的推演（MCP sim.*/export.*/expr.* 若按注释形状发）

```
MCP 工具 sim.pause(id:'m1')
  └ 桌面壳 app.emit('vvh-message', {vvh:'push',op:'sim',cmd:'simToggle',id:'m1'})
      └ Tauri emit＝全局广播 → app.html / index.html / doc.html 三个垫片各转一发本地 window message
          （index.html/doc.html 各自独立 Tauri 窗口 ⇒ 各自处理，互不串台 ✓）
          └ ★ app.html（IdeShell 主窗）：dockview 双格同窗——CanvasPanel(CanvasApp) + DocPanel(DocApp→SandboxCanvas)
              两条监听挂在**同一个 window** 上，无 target/pane 字段、无 paneActive 门
              ⇒ 双命中：编译画布 simPaused 翻转 **且** 沙盒 doc 画布 handlePlayPause() 跑起沙盒仿真
              ⇒ 双 ack（同 id 'm1' 两发）→ 各自落黑洞/丢弃
      └ VS Code 壳：pushToActiveCanvas 只发 activeCanvas 登记的那**一个** webview（定向）⇒ 不串台 ✓
```

## 二、逐失败形状推演表（B-2 关注面逐个过）

| # | 失败形状 | 触发条件 | 后果 | 有无守卫 | 判定 |
|---|---|---|---|---|---|
| 1 | 监听器选项/泄漏 | — | — | 三处监听（CanvasApp:366 / SandboxCanvas:2914 / DocApp:255）cleanup 全对称 remove；SandboxCanvas deps [] 用 ref 转发闭包（:2881-2885 注释自证）；CanvasApp deps 含 runCanvasPush 闭包链闭合，重挂窗口同步序列不丢消息 | **无缺陷** |
| 2 | 回执发错通道 | 带 id 的包被执行 | VS Code 壳：res 被 `msg.vvh !== 'req'` 挡掉丢弃；桌面壳：route→Other 黑洞 + 每发一句日志噪音（真机取证分不出哪条才是坏消息） | 无（两壳认领臂零存在） | **P2-05** |
| 3 | 旧包兼容分支破坏面 | 旧包 op:'compile'/'sim'+action/'export'+format/'configChanged' | parse 恒 null（cmd 缺失/枚举外）→ CanvasApp 落旧臂照常工作；SandboxCanvas 无旧臂静默忽略（历史行为） | 18 格单测钉住 5 种旧形状 null（canvasCommands.test.ts:50-65） | **无缺陷**（兼容纪律成立） |
| 4 | 未知 cmd（版本错位/拼写漂移） | 宿主发 `cmd` 不在 CANVAS_COMMANDS 枚举、带 id | parse null → 旧臂 op 不匹配 → **事不干、id 丢弃、无回执** → MCP 端只能等超时。「诚实拒单 ⛔ 静默让宿主等超时」的誓言（CanvasApp:251 / SandboxCanvas:2883 注释）只保到「cmd 在枚举内」这一段 | 无 | **P2-04** |
| 5 | 重复 id | 宿主同 id 发两发 | 前端不查重：执行两次（正当）+ 回执两发（同 id）。宿主侧未来若用 map<id,resolver> 认领，第二发双 resolve/告警 | 前端无需（执行两次＝宿主发了两次）；风险在宿主认领端设计 | 记入 P2-01 的认领端设计需求 |
| 6 | 乱序回执 | — | postMessage 同通道 FIFO + runCanvasPush 全同步执行 ⇒ 回执发出序＝处理序，无乱序面 | 结构性成立 | **无缺陷** |
| 7 | ok 语义谎报 | 画布无电路/无仿真实例/导出失败或取消 | 见第三节 P2-03 逐行 | 仅 SandboxCanvas exportJson 一支诚实（:2898-2900） | **P2-03** |
| 8 | 双画布格串台（同窗） | IdeShell 主窗同开 canvas 格 + doc 格 + 宿主发带 cmd 包 | 双执行 + 双 ack（§一.2 星标行）；协议无格甄别字段、监听无 paneActive 门（对照同文件 Ctrl+F 有 `isCanvasFindKey(..., paneActive)` 门——CanvasApp:94） | 无 | **P2-02** |
| 9 | 无宿主通道静默 | 浏览器闸门/无头环境 | postCanvasAck try-catch 静默跳过（协议注释 :22 明说设计如此） | 有（设计意图，⛔ 抛异常） | **非缺陷** |

## 三、推送链发现（P2-01 ~ P2-07）

### P2-01｜R457 推送链是断头路：两壳零发送端 + 零认领端，协议文件头的宿主行为声明是假的

- **发送端名册（全量 grep 钉死）**：
  - src-tauri：`{vvh:'push'}` 的 emit 只有 `configChanged`/`bindingsChanged`（protocol.rs:740-747 push_desktop_op）、`fsChanged`（main.rs:649/751）、`agent`/`agentModels`（agent.rs/agent_oc.rs）、`approval`（approval.rs）、`ideOpen`（mcpserver.rs:1481）。`canvasCmd`/`sim`+cmd/`export`+cmd/`expr`+cmd/`canvasAck`：**零**。
  - extension：extension.ts:221-223 三颗标题栏命令只发**旧包**（`op:'sim',action:…` / `op:'export',format:'svg'`，无 cmd 字段）；compilePanel.ts:127 发旧 compile push。带 cmd 的新包：**零**。
  - mcpserver.rs 工具名册（tools/list 输入）无 sim.* / export.* / expr.*。
- **认领端名册**：extension.ts:595 与 customEditors.ts:226 的 onDidReceiveMessage 都 `if (msg.vvh !== 'req' || …) return;` ⇒ `vvh:'res'` 的 canvasAck 进门即丢；protocol.rs:166-175 route() 对 `vvh:'res'` 落 `Route::Other` ⇒ :145 eprintln 黑洞。无 pending map、无超时器、无 id 配对——canvasCommands.ts:17-20 注释描述的「宿主按 `op==='canvasAck'`（并兼容 `vvh∈{'res','push'}`）＋ `id` 认领」**在两壳任何一行都不存在**。
- why：B-2 的「零行为证人」根因在此——链路无法到达，测试自然无从长起。风险有两层：(a) 后续接线的人按文件头注释假设宿主已会认领，ack 写完即黑洞，MCP 全部等超时；(b) 桌面壳每发一发带 id 指令，宿主日志就多一句「丢下不认识的信封: vvh="res"」——protocol.rs 把 Route::Other 当真机取证的坏消息判据，这个噪音让取证失去分辨力。

### P2-02｜桌面壳主窗双格串台：协议无格甄别字段、监听无 paneActive 门——接线即双执行 + 双 ack

- `src/app/IdeShell.tsx:1434-1441`（CanvasPanel=`<CanvasApp key={src} paneActive/>` 整颗进壳）× `:1463`（DocPanel=`<DocApp/>` 整颗进壳）：dockview 单实例面板双格共存是常规操作（compile.compileAndShow 的 ideOpen 开 canvas 格 + 打开 .djs 开 doc 格）。
- 通路：app.html 垫片与 index/doc.html 同款（`tauri.event.listen('vvh-message')` → `window.dispatchEvent(new MessageEvent('message', …))`）⇒ Rust `emit` 全局广播一发，同窗两条 parseCanvasPush 监听（CanvasApp.tsx:335 + SandboxCanvas.tsx:2907）**同时命中**。
- 触发后果（推演）：`cmd:'simToggle'` → 编译画布 simPaused 翻转 **且** 沙盒 handlePlayPause() 让 doc 画布的仿真开跑/暂停；`cmd:'exportSvg'` → 两格各导出各的（双落盘/双下载）；带 id 时双 ack 同 id。
- VS Code 壳不串：webview iframe 窗口上下文独立 + pushToActiveCanvas 定向单发（activeCanvas.ts:19-21）。
- why：消息形状里没有「打给哪格」的字段（协议层 `ParsedCanvasPush` 无 target），监听侧也没有 paneActive 类门控——同窗内编译画布的 Ctrl+F 有 `paneActive` 门（CanvasApp.tsx:94），推送链没有。现状零发送端所以不发作，但这是 B-2 关注面上**协议层结构性欠的一格**：等 MCP 工具一接线，桌面壳双格布局下每发必串。

### P2-03｜执行器 ok 语义谎报族：`true` 的意思是「已分派」，不是「已达成」——五处静默早退被播报成功

- **CanvasApp.tsx:255**（编译画布 simStep）：`canvasRef.current?.stepOnce(); return true;` —— `?.` 空引用（画布未渲染/无电路）时静默没执行，仍 `return true`。
- **SandboxCanvas.tsx:2888-2890**（沙盒 simToggle/simStep/simReset）：`handlePlayPause():2505` / `handleStep():2492` / `handleReset` 内 `if (!circuit) return;`（circuitRef null＝画布未就绪）静默早退，执行体一律 `return true`。
- **导出三族两格**（CanvasApp.tsx:263-265 → doExport*:236-247；SandboxCanvas.tsx:2896-2900）：ack 同步发出（`return true`），而 `exportSVG/exportCircuitJSON/exportNetlistVerilog` 的真实下落（savedAs / notSaved:'noCircuit'|'cancelled'|failed）在 `.then(reportExport)` 里异步落定——**成败永远不回填 ack**。SandboxCanvas handleExportSvg:2516 的 `if (!paperRef.current) return;` 也是静默早退仍 true。
- 全链唯一的诚实守卫是 SandboxCanvas exportJson（:2898-2900 `if (activeFile) …; return false;`）。
- why：canvasCommands.ts:9 说「带 `id` 时回一发 `canvasAck` 回执」，:20 说「`ok` 说指令有没有执行」——「执行」被实现成了「分派了 handler」。未来 MCP export.svg 拿到 `ok:true`，而用户看到的是「画布尚未就绪，没有可导出的图形」toast；MCP sim.step 拿到 `ok:true`，而画布上根本没有电路。协议注释没写清这层语义，执行器也没有按「能否真实达成」守卫——两种修法（异步回执/同步预检）都可行，但现状连语义都没对齐。

### P2-04｜未知 cmd 无回执：白名单枚举是前端单方面写的稳定表，cmd 漂移时静默让宿主等超时

- `parseCanvasPush`（canvasCommands.ts:85）：`cmd` 不在 `CANVAS_COMMANDS` 枚举 ⇒ 整包 null ⇒ CanvasApp 落旧臂（op:'sim' 且 action 不匹配 ⇒ 无事发生）、SandboxCanvas 直接忽略 ⇒ **带 id 时连 `ok:false` 都拿不到**。
- 对照：`cmd` 在枚举内但本组件不支持（如编译画布收 `simReset`/`exprGenerate`）→ runCanvasPush switch 缺省 `return false` → 回 `ok:false`「unsupported on compile canvas」——这一段是诚实的（CanvasApp.tsx:250-251 注释自证）。
- why：「诚实拒单 ⛔ 静默让宿主等超时」的誓言只覆盖了枚举内那半。宿主侧 MCP 工具集与 webview 前端包存在版本错位（新宿主发新 cmd、旧 webview 不认识）或拼写漂移时，每发必超时且无任何 face。协议层对「认识的 cmd」与「不认识的 cmd」给出两种完全相反的失败形状，后者恰是跨版本兼容最需要回执的那段。

### P2-05｜ack 上行在桌面壳落黑洞 + 每发一句日志噪音

- protocol.rs:166-175 `route()`：`vvh:'res'` → `Route::Other` → :145 `eprintln!("[vv-host] 丢下不认识的信封: vvh=res")`。canvasCommands.ts:59 注释「`'push'` 也按同一形状认」同样无着落（route 只认 req/doc/push 三种，认了 push 也只当 Handshake 空转 :148）。
- why：与 P2-01 同根但独立可修——即使暂时不接发送端，route() 至少应把 `vvh:'res'` 收成「认得的词、暂无认领处」的静默桶，别让它以「未知信封」的身份污染真机取证日志（protocol.rs 对 Route::Other 的定位就是「这不该出现，出现了要查」）。

### P2-06｜扩展壳 doc 格三颗命令静默无效 + activeCanvas 登记不随焦点归还

- extension.ts:221-223（`verilogViz.sim.togglePause` / `sim.stepOnce` / `exportSvg`）→ pushToActiveCanvas → 若 active canvas 是 **doc** 编辑器（customEditors.ts:237 `setActiveCanvas(webview, 'doc')`），包进 SandboxCanvas 的 parseCanvasPush → 旧包（op:'sim'+action / op:'export'+format，无 cmd）恒 null → :2908 静默忽略。用户在 .djs 编辑器上点标题栏「仿真暂停/单步/导出 SVG」＝**点了没反应，无任何 face**（「没人听就静默落空」activeCanvas.ts:18 注释自认）。
- activeCanvas.ts:14-16 `clearActiveCanvas` 只在 `current?.webview === webview` 时清：开编译面板 A → 开 doc 编辑器 B（登记被 B 顶掉）→ 关 B ⇒ current=undefined，**A 还开着但命令面从此静默**，直到再开任一画布面。守卫防了「旧面板 dispose 抹掉新登记」（extension.ts:580 有 `=== panel` 守卫），没防「关掉后来的把最早登记者的枪留下空膛」。
- why：登记语义是「最后登记者」而非「焦点所在者」（没有 onDidChangeViewState 补登记——全仓 grep 零命中）；两条装载线各自 dispose 时只做清除不做归还。这与本项目登记的「点了没反应」族同宗：命令面存在、执行臂存在、中间的定向登记断半截。

### P2-07｜doc 格推送 exportJson 导出的是装载时快照，不是当前画布——同族三条导出两条 live 一条陈旧

- SandboxCanvas.tsx:2899 `if (activeFile) { handleExportDjs(activeFile); return true; }` → handleExportDjs:2848-2878 读 `cur.graphJson`——doc 模式 activeFile 是伪 SandboxFile（:164-167 `graphJson: doc.initialJson`），而 commit **⛔ 回写伪档**（:93 注释自证「commit ⛔ 回写 React 状态」）⇒ 导出内容停在 init/revert 装载那一刻。
- 同族对照：exportSvg 用 `paperRef.current`（live ✓ :2516-2521）、exportNetlist 用 `paperRef.current`（live ✓ :2555-2558）。三条导出两条读实时画布、一条读装载快照。
- why：用户手点画布右键「导出 JSON」（:1522 同一 handler）与未来推送 `cmd:'exportJson'` 都踩这一格：画布改过、也自动保存过（磁盘已是新版），导出的却是最初打开的那份——「程序知道（磁盘/撤销栈都是新的）、用户拿到的是旧的」。推送链把这条陈旧出口又暴露给了 MCP 面（`ok:true` 且产物陈旧）。

## 四、DocApp.tsx 全深读发现（P2-08 ~ P2-09、P3-01）

### P2-08｜DocApp.tsx:253 `bindingsWritten` 分支不可达：控制流死码 + autoHits 死账 + 注释漂移

- 控制流事实：onMessage 内 `:179 if (d.vvh === 'doc') { …各 op 分支… :230 return; }` —— **:230 是无条件 return**；`:253 if (d.vvh === 'doc' && d.op === 'bindingsWritten') { clearAutoHits(); }` 位于该块之外 ⇒ 能走到 :253 的消息必然 `vvh !== 'doc'`，条件恒 false。**clearAutoHits 永不执行**。
- 死账：`gateSystem.autoHits`（gateSystem.ts:73）只进不出——resolvePartRef:200 写入、clearAutoHits 死分支不清、`getAutoHitList`（:75）**全仓零消费**（src+tests grep 钉死）。
- 注释漂移：DocApp.tsx:128 与 :252 注释说「提示条数据源即 autoHits，清账即隐」——现读审计条数据源是 `doc.initialBindings`（SandboxCanvas.tsx:3481-3484 注释自证 M6 根修：「宿主落表→bindingsChanged 重读→这个 state 变→本帧重算＝条立灭」）⇒ 「写全配置成功后条自灭」的脸由 bindingsChanged→setDoc 链**替代补偿**（两壳都发 bindingsChanged：protocol.rs:743 / dispatch.ts:120），所以用户可见后果轻；但 R146 原设计的 bindingsWritten 清账线已是死码，若有人按 :252 注释回滚 M6（改回吃 autoHits），审计条将永挂。
- why：死分支本体 + 误导后人的双份过期注释 + 全仓零消费的死导出（getAutoHitList），是 01-P2-11「死代码/死导出」族在 R146/R457 面上的新实例。

### P2-09｜DocApp.tsx:159 卸载 `clearTimeout` 不 flush：关 doc 格前 300ms 内的最后一次编辑丢失

- 链条：SandboxCanvas commit（:819-853，引擎 change 即时调用）→ `docRef.current.onCommit(剥离后串)`（:846-847）→ DocApp handleCommit（:152-158）**300ms debounce** → `bridge()?.postMessage({vvh:'doc',op:'edit',…})`。卸载 cleanup（:159）`clearTimeout(debounceRef.current)` —— **cancel 而非 flush**。
- 触发：用户画完最后一笔、300ms 内关掉 doc 格（dockview 关面板 / 切 tab 触发卸载）→ 最后一发 edit 被掐 ⇒ 磁盘上那份 .djs 停在上一次成功写入 ⇒ 重开丢最后一笔。
- 与旧账划界（⛔ 复报检查）：01-P2-7 是 IdeShell **布局**防抖同形（cancel 不 flush）；01-P2-8 是 SandboxCanvas 卸载 `sandboxStore.save` **未过剥离**——那条在 doc 模式下是 no-op（sandboxStore.save:229 `if (!files[id]) return;`，伪档 id='doc' 不在 store），所以 doc 模式的丢编辑面**只有本条**，与两条旧账不重叠。
- why：R289 注释（DocApp.tsx:138-139）为退回网立的前提——「doc 模式的编辑本来就 300ms 自动落盘，所以 ⛔ 存在『还没保存的东西会被吞』」——恰恰被这条 cleanup 打破：防抖收尾应 flush 而非 cancel（与 01-P2-7 的修法同判）。

### P3-01｜DocApp.tsx:148 `onRestored` 的 bridgeOpenDoc 无 catch

- `onRestored: () => bridgeOpenDoc(docNameRef.current)` 返回的 Promise 无人接——restoreSnapshot 成功但重开失败（宿主拒单/文档刚被外部删掉）⇒ unhandled rejection，用户卡在旧画布上无脸。同文件 :81 那发 bridgeOpenDoc 有 `.catch(setOpenErr)`（R167a 修过「点了没反应」），这一发是同族漏网。

### P3-02｜handleReset 的 pendingResetJson 是未剥离快照：重置瞬间部件实现一次性回退

- SandboxCanvas.tsx:2496-2501：`pendingResetJsonRef.current = JSON.stringify(serializePaper(paperRef.current))` → resetNonce bump → 大 effect 重跑（:2438 deps 含 resetNonce）按这份**未过 stripBoundInlineJson** 的快照重建。会话内若改过部件定义（savePartFile/部件文件编辑），重置后内嵌快照遮蔽部件真源——直到下一次装载才回到真源。commit 落盘时剥离（:847）✓ 所以不落盘、不进 01-P2-8 的面；沙盒模式卸载 save 触发器倒是共用这条链（01-P2-8 的触发面之一，引用不复报）。
- doc 模式下推送 `simReset`（未来）与用户手点重置同路：reset 语义应是「重载」，实际把「此刻 paper 序列化」固化重灌——控制型指令产生了内容型后果。

### P3-03｜makePartSource 的 bound 数组可重复 push 同一文件（冗余，无行为差）

- DocApp.tsx:41-47：多个 celltype 绑同一 partName 时 `bound.push(pseudo(sib))` 重复入列（:42-44 的 continue 不查 bound 已含）；resolvePartRef 按数组序稳定取先 ⇒ 行为正确，仅冗余。登记为噪音，随顺手刀清。

## 五、「有意设计勿误修」清单（本轮复核过，⛔ 当缺陷修）

- **revert 分支 setDoc 不带 initialBindings**（DocApp.tsx:211-214）：SandboxCanvas.tsx:180-181 有守卫（`doc.initialBindings ? … : prev.partBindings`＝undefined 保留旧表），M6 收敛正确，绑定表不会因 revert 清空。
- **init 时 getAllBindings 异步补表**（DocApp.tsx:221-228）：「⛔ await——init 的其余状态先走」刻意为之；晚到的表走 M6 通道（SandboxCanvas.tsx:178-183，deps 含 doc?.initialBindings）生效，无竞态。
- **openDoc 400ms 双通道竞态**（DocApp.tsx:76-84 × 宿主 ready→init）：两路 init 内容同盘幂等，SandboxCanvas deps 按 initialJson 字符串判重不重载。
- **postCanvasAck 无通道静默**（两格 ：47-49 / :69-71）：协议文件头 :22 明说设计如此（浏览器闸门/无头环境 ⛔ 抛异常）。
- **SandboxCanvas 推送监听 deps []**（:2905-2916）：ref 转发「本次渲染最新闭包」，注释自证防重复注册/防过期状态——形状正确。
- **旧臂兼容纪律**（canvasCommands.ts:24-27 + 18 格单测钉死）：「parse 返回 null＝不归新层接管，⛔ 不是把旧包拦下丢弃」成立。
- **三张错误脸分工**（saveErr/saveRefused/bindFail + bindNote 互斥渲染 :327）：策略拒/写失败/绑定失败/落点提示各说各的事，无混脸。
- **useSnapshots.beforeRestore 先于退回枪**（useSnapshots.ts:64）：R295 竞态闸在位。

## 六、方法自述（边界）

- 已逐行深读：DocApp.tsx 全文、canvasCommands.ts 全文、CanvasApp.tsx 推送面（:40-120、:225-400）、SandboxCanvas.tsx 推送/执行器/commit/卸载/doc 模式面（:60-75、:140-215、:815-870、:2400-2570、:2840-2960、:3450-3500）、useSnapshots.ts 全文、sandboxStore.ts 全文、settingsStore 不涉及写面未读、桌面壳垫片（index.html/doc.html/app.html 内联脚本）、protocol.rs 路由与文档通道段、extension 侧 activeCanvas/customEditors/dispatch 推送面。
- 全量 grep 钉名册：`canvasPush|parseCanvasPush|canvasPushReply|canvasAck|canvasCmd|ideOpen|vvh|bindingsWritten|autoHits|postCanvasAck|runCanvasPush` 各自 src / src-tauri / extension / tests 四面过一遍。
- 推演受限处（如实登记）：doc 模式画布右键菜单的可达性未逐路验证（P2-07 的用户手点路径）；VS Code 真机 postMessage 对 disposed webview 的行为未测（activeCanvas 登记缺陷的实际表现以读码为准）；推送 simSpeed 是否牵动 01-P2-5 的重建面未深挖（与用户拖滑条同路，非推送特有）。
- 未做：真机起窗、跑任何构建/测试（绝对只读口径）。
