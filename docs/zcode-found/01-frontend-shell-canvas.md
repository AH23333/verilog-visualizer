# 审查①：前端壳/画布/文档/组件（只读深度审查）

- 审查快照：分支 `agent` · HEAD `c80c8fa`（R457 审查批之后）
- 口径：绝对只读；全部结论为盘上现读，行号可直接 `grep` 复现
- 旧账核对：`docs/wb-found/01–09` 全读，逐条对当前 HEAD 判「在／已修」；新病逐项下到代码行验证
- **总计 20 条：P0 × 0，P1 × 3，P2 × 17**

## 一、旧账核对（wb-found 在／已修分列）

| 旧账 | 现状 | 证据 |
|---|---|---|
| 报障①「本窗打开」却开新窗 | **已修** | `openWindowDecision.ts` 决策主人 + `IdeShell.tsx:2694-2705` 换根挂钩注册 + `TitleBar.tsx:97-106` root-swapped 重读 |
| 报障② 树行无缩进 | **已修** | `src/app/UnifiedTree.tsx:545` `indent={16}` |
| 报障③⑥ 启动/打开慢 | **大半已修，两条残余在册** | 残余见 P2-13（`main.tsx:29` bootLocale 先等后画；`IdeShell.tsx:1334/1338` 双 IIFE——wb-found 08 §5.D 登记的两条，均未动）。已修面：空闲帧预热 `IdeShell.tsx:2164-2176`、懒树亚像素 RO 断自旋 `UnifiedTree.tsx:62-76`、Monaco 动态载 `IdeShell.tsx:249` |
| 报障④⑤ 四节挤/面板分离 | **已修** | 五视图一档一满幅 `IdeShell.tsx:2793-2840`（key 分档防缓存串台 :2797-2799） |
| 报障⑦ 右键绑定 | **已修** | `ExplorerOps.tsx:392-410` 扩展壳对齐 5 项 + `bindingMenu.ts` |
| 报障⑧ 双编译终端 | **已定性**（K4，非重复） | — |
| 报障⑨ 设置页 | **已修** | 分类分组 `SettingsPanel.tsx:390-395`、写回接线 `SettingsPanel.tsx:234`（bridgeUpdateConfig，R456 收口） |
| wb-found 08 §2 差分 `_真差在册` 漏摘 | **已修**（R457 本批） | — |
| wb-found 09（全部 Rust 侧） | 不在本轮范围 | — |
| 三树同挂自旋（01 号核心技术根因） | **已修** | 同刻只挂一棵（key="tree-u/src/doc"），`useElementSize` 已吃 contentRect 亚像素 `UnifiedTree.tsx:70-73` |

## 二、新病（按严重度排序）

### P1（功能坏）

**1. 终端切会话与在途读包竞态：旧会话的 seq 与输出写进新会话屏幕**
- `src/app/TerminalPanel.tsx:203-222`（drain 循环）× `:337-348`（switchTo→attach）
- 证据：drain 在 `await bridgeTermRead(id, seqRef.current)` 之后只查 `disposed`，不查 `idRef.current !== id`；`attach()`（:101-113）先 `seqRef.current = 0`、换 `decoderRef.current`。切 tab 瞬间在途的旧会话回包会执行 `seqRef.current = r.to`（旧会话的大序号覆盖新会话的 0）并 `term.write(旧数据)` 到当前屏。
- why：文件头注自己立誓防止的「⛔ 两会话共用一块缓冲〔历史必串〕」——切走不丢的账在并发腿上失守。后果＝另一 tab 的流式输出从此从错误偏移读起（丢段/串屏），直到再切一轮 attach 全量回放才自愈。

**2. 一颗目录读失败 → 工程符号索引永久毒化 + 快开清单永远「盘点中」**
- `src/app/quickOpen.ts:84`（`Promise.all(wave.map(listChildren))` 无逐目录 catch）＋ `src/app/projectSymbols.ts:49-57`（`inflight ??= build().then(...)` 失败后不清 inflight）＋ `src/app/IdeShell.tsx:2256-2276`（gotoSymbolInWorkspace 无 catch）＋ `src/app/CommandPalette.tsx:161-167`（loadWorkspaceSymbols 无 catch）
- 证据：走树中任一 `bridgeChildrenOf` 拒单（目录被删的竞态/权限/宿主拒单）＝整条 walk reject。`ensureSymbolIndex` 的 inflight 停在 rejected promise 上不再重建（只有 `invalidateSymbolIndex`——fsChanged——能解）；F12/悬停/补全/Ctrl+T/# 全部复用这条链。
- why：违反「失败要说出口」——用户侧表现是 Ctrl+T/# 无声无息（unhandled rejection），`#` 手势停在「正在盘点工程符号…」永不落定；快开同理 `runQuickWalk`（IdeShell:2139-2158）无 catch，脚注永远「盘点中（已见 n 颗）」。

**3. 「新建电路文档」成功一次后按钮永久禁用（busy 不复位）**
- `src/app/Home.tsx:183-188`
- 证据：`setBusy(true)` 后仅 `catch` 分支 `setBusy(false)`；成功路径（`bridgeNewDoc` → requestIdeOpen）不复位。欢迎格不随开格重挂，`busy` 卡死。
- why：成功一次后左栏 `data-home-new-doc` 与右栏两颗「新建电路文档」全部 disabled，用户无法再建第二份文档（除非关掉欢迎 tab 重开）。对照同文件 `initProject`(:198)/`openExample`(:226)/`revealProjectDir`(:210) 三颗都在 try/catch 外统一复位——唯独这颗漏了。

### P2（质量债）

**4. 编译画布切主题＝整图拆除重建，缩放/平移全丢**
- `src/components/Canvas.tsx:1008`（主 effect deps 含 `applyThemeToPaper`，其身份随 `theme` 变 :268-291）× `:604-607`（teardown 重置 zoomRef/panRef）
- why：主题已另有轻量换肤腿（:294-296 只换类），主 effect 的 deps 把 theme 间接拉进来＝每次 dark/light 切换重跑 elk 全量布局（大电路秒级）并清掉用户视图状态。

**5. 沙盒改「网格大小」＝整画布重建 + 撤销栈清零 + 缩放复位**
- `src/components/SandboxCanvas.tsx:1023`（`pasteClipboard` deps `[spawnCell, gridSize]`）→ `:2438-2441`（大 effect deps 含 pasteClipboard/alignSelection 等 snapVal 派生件）× `:1919`（historyRef 重置单快照）× `:1688`（scale(1)/translate(0,0)）
- why：网格重绘本有轻量腿（:1558-1572 只重刷 gridLayer），但回调身份链把大 effect 拖重跑——改一格设置丢掉整个 undo 历史（80 层）与视图。

**6. CommandPalette 关着也全量排序；每次 IdeShell 渲染两遍 2 万文件 sort**
- `src/app/CommandPalette.tsx:102`（`rankedD`）与 `:191-204`（`unifiedFileD`/`unifiedCmdD`/`unifiedSymbolD`）渲染体直算无 memo；`src/app/IdeShell.tsx:2439`（`paletteCommands` 每渲染重建，无 useMemo）
- why：面板恒挂载（cmdk open=false 不出 DOM 但组件函数照跑）；files 模下同一份 `props.files`（帽 20,000）被 `rankedD` 与 `unifiedFileD` 各排一遍。拖侧栏/底面板（pointermove 级 setState）每帧都触发，大工程下是实打实的渲染税。

**7. 会话布局持久化：卸载时挂起的 300ms 防抖写被丢**
- `src/app/IdeShell.tsx:2669-2681`（cleanup `clearTimeout(timer)` 不补写）
- why：关窗前 300ms 内的最后一次布局变化（关 tab/拖面板）不落 `LAYOUT_KEY`，下次恢复回到旧布局。防抖收尾应 flush 而非 cancel。

**8. 沙盒卸载落盘绕过「绑定剥离」单一真源**
- `src/components/SandboxCanvas.tsx:2430-2433`（cleanup `sandboxStore.save(activeFile.id, JSON.stringify(serializePaper(paper)))` 未过 `stripBoundInlineJson`）
- why：`commit()`（:846-850）与 `handleSave`/`handleOpen` 全走剥离，唯独卸载这一条腿把内嵌部件快照原样回写 store——「改部件定义后旧画布仍用旧快照」的遮蔽翻面家族从这里开一道回潮口。

**9. SandboxCanvas 的 Ctrl+F 没有 paneActive 门控，会抢编辑器快捷键**
- `src/components/SandboxCanvas.tsx:2322-2323`（document keydown 直接 `setPartSearchOpen(true)`）
- why：同族先例 `CanvasApp.tsx:91-99` 明确用 `isCanvasFindKey(..., paneActive)` 挡「本格不在活动时抢别格的枪」；doc 格（SandboxCanvas）与源码格并存时，焦点落在非输入面按 Ctrl+F 弹的是部件搜索而非编辑器查找——两张脸一套键位只挡了一半。

**10. 用户可见的硬编码英文未过 t()**
- `src/components/WaveformPanel.tsx:153`：`Waveform {…'— no named nets'}`——波形面板标题直出英文。
- `src/components/IOPanel.tsx:37` + 两个调用方（`InputPanel.tsx:23`、`SandboxCanvas.tsx:3598`）：段落标题恒 `Inputs`/`Outputs`。
- why：项目纪律「中文原文即键」在两处被测试锚 convenience 压过；英文界面档下这批也不会翻。

**11. 死代码/死导出**
- `src/components/ContextMenu.tsx:220` `ContextMenuInputRow`：全仓（含 tests）零消费。
- `src/app/quickOpen.ts:174` `rankQuickOpenItems`（旧签名兼容面）：生产零调用。
- `src/app/TitleBar.tsx:37` `plain`：注释自认「正主已修（main.rs strip_verbatim），后续刀可摘」——至今未摘。
- `src/components/Canvas.tsx:561` `setFixed`（CanvasHandle 契约成员）：CanvasApp 从不调用。

**12. 复制体多分（回环借口下的第二真源）**
- `why()`（160 截断同一句）在 IdeShell/UnifiedTree/ExplorerOps/BottomPanel/TabMenu/TerminalPanel/Home/StatusBar 至少 8 份；`useElementSize` 两份；`ChatPanel.switchBackend` 与 `AIPanel.AgentStatusRow.switchBackend` 同一颗通道两份实现。
- why：防回环取舍可以理解，但 `why`/`useElementSize` 属纯函数，抽到 `src/lib/` 无回环风险——现状态是「纪律声明」压过了「一颗主人」。

**13. wb-found 08 §5.D 在册两条未动（确认仍存在）**
- `src/app/IdeShell.tsx:1334` 与 `:1338-1342`：两个 IIFE 同参调 `outlineRowsMemo`（有 memo 键兜底，成本是缓存命中，但登记的「合成一次计算」未做）。
- `src/app/main.tsx:29`：`bootLocale().finally(render)` 仍先等语言（≤400ms）再首帧。

**14. ExplorerOps 重命名/新建不拦路径分隔符**
- `src/app/ExplorerOps.tsx:427`（`to = 前缀 + v` 直接拼）与 `:419`
- why：输入 `a/b` 即变跨目录移动/隐式建夹意图，落宿主拒单或意外移动；VS Code 会在 validate 层拦 `/`。有宿主闸兜底所以不算 P1，但错误脸把「用户手滑」翻译成「宿主拒单原文」，归因不诚实。

**15. 杂项计时器/副作用小漏（轻）**
- `src/app/IdeShell.tsx:2143-2151`：`runQuickWalk` 的 150ms `coalesce` 计时器卸载/重走时不清。
- `src/app/AIPanel.tsx:227-232`：abort 回执 `Promise.race` 的 2s 计时不回收。
- `src/app/TerminalPanel.tsx:320-330`：`setTabs` updater 内调 `attach(...)`（副作用进 updater；StrictMode dev 下双跑＝双重放）。

**16. 无障碍轻记录**
- `src/components/SandboxToolbar.tsx`/`CanvasToolbar.tsx`：全部图标钮只有 `title` 无 `aria-label`；`ContextMenu.tsx` 菜单容器无 `role="menu"`。
- 正面样本：`BottomPanel`（role=tablist/tab/tabpanel + 方向键）、`TitleBar`（aria-expanded/haspopup + 键盘链）、`UnifiedTree`（aria-selected + Shift+F10 菜单键）。

**17. 800×600 最小窗布局风险（读样式推导）**
- 欢迎页双列卡溢出：`src/app/ide.css:539` 最小 536px，而最小窗下编辑区仅 ~452px；单列断点 `:540` 按 **viewport** 720px 判，不按容器宽——800px 窗口永不触发，结果横向滚动。
- 底面板输出 tab 动作槽溢出：`ide.css:909-975`（≈450px 的动作件）在 ~452px 编辑区里与三个 tab 同行，`.vv-bp-head` 无 wrap/收缩兜底。

**18. 失败吞噬残余（两处真哑的）**
- `src/app/IdeShell.tsx:1155`：脏差异装饰读盘 `.catch(() => {})`——这一腿无声清不了/画不了装饰。
- `src/app/IdeShell.tsx:434`：跨文件改名采集失败静默——RenameReview 静默不出。

**19. IdeShell `reloadCounts` 双桥读失败静默**
- `src/app/IdeShell.tsx:2017-2018`：树操作后状态栏颗数两桥同时失败时旧数不更新且零提示——同一颗 `reload` 有 `sideErr` 脸，这条腿没有。

**20. TerminalPanel `__vvTermProbe` 卸载不清**
- `src/app/TerminalPanel.tsx:169`：boot effect 赋新闭包，cleanup 不摘（调试面，如实记录）。

## 三、「有意设计勿误修」清单（复核过）

- `CanvasPanel` 渲染期同步 `setSrcOverride`（`IdeShell.tsx:1434-1437`）：必须在渲染期（父 effect 晚一拍）。
- `SourcePanel` 大 effect deps 刻意不含 `path`（:1216-1217）：改名 retarget ⛔ 重挂编辑器——正确。
- `ExplorerOps` 的 `absPath` 写死 `\`（:66）：桌面壳正本 Windows。
- `pasteInto`/`onMove` 的「取消跳颗、失败收集、剪贴板保留」语义——链路完整，未发现新洞。
- `closeGuard` 30s 空闲兜底、`useHostCompile` seqRef 乱序闸、`autoRecompile` 三闸+指纹——竞态防线都实。

## 四、复核方法自述（边界）

- 已逐行深读：scope 全部文件 + `src/components` 全部 22 颗（含 SandboxCanvas 3699 行全读）+ `ide.css` 全量 + 关联纯逻辑。
- 未深读（点验级）：`src/app/commands/*` 注册表正文、workbenchFocus/workbenchContextReport/navHistory 台账模块体、`src/hooks/*`。
- 未做：真机起窗（按任务令 ⛔）、`pnpm test`（避免与在岗代理互扰）、en.ts 孤儿键逐键人工判定（117 个「孤儿」绝大多数是动态键且 settingsSearch.test.ts 名册钉在守）。
