# 审查⑰：UI 逐行级深审——稳定壳文件（只读深度审查）

- 审查快照：分支 `agent` · HEAD `cc665bd`（R513+）· 2026-11-20
- 口径：**绝对只读**；本档是 [13-shell-vscode-parity.md](./13-shell-vscode-parity.md)（维度级对标）的**下一层**——V1-V15 已报的不重报，本档做 13 号档没做的**逐行/状态机/竞态/IME/i18n/CSS 令牌级**审查；快照后（ee5e6df→cc665bd）通用壳 UI 文件零改动——改动全在 AI 链（已由 15 号档深挖＋R507-R513 修复），故本档价值重心＝稳定壳文件的行级审计
- 方法：IdeShell.tsx 3122 行全读＋11 件壳组件＋quickInput/keybindings 依赖面；机械核查落钉（i18n 覆盖 298 键比对、isComposing 全仓 grep、z-index 层谱、ARIA dist 实读）
- 防重复：13 号档 V1-V15 已报（chord/菜单广度/工具条 aria/重命名分隔符等）不复报；14/15 号档 AI 链条目归 14/15 档
- **本版更新：R516 销账注记（2026-11-20）**——在岗代理已把本档 **U1-U6 六条 P2 全部施工销账**（P2 清零；R516 一批一提交 `e073cd3`，变异三批十六摘全红全还原净；施工档＝wb-found 63 号）：①六条 P2 各收账留批号；②「最脆一环」段注记（window 级监听两臂已戴判官）；③排期建议 1-3 勾销。余 P3 × 8（U7-U14）在册
- **本版更新②：R531 销账注记（2026-11-21）**——在岗代理已把本档 **U7/U10/U12/U13 四条 P3 施工销账**（R531 一批一提交 `c60484d`，变异四刀全红全还原净；施工档＝wb-found 78 号）：U7/U13 收进新 Esc 在场台账（keyboardGuards——与 overlayStack 路由账语义分离），U10 收编 Mod+F/H 全局形（B80 旧负钉改口），U12 命中清单 listbox 化。**余 P3 × 4（U8/U9/U11/U14）在册**
- **本版更新③：R532 销账注记（2026-11-21）——本档闭卷**——在岗代理已把余下 **U8/U9/U11/U14 四条 P3 施工销账**（R532 一批一提交 `75bb68c`，变异七刀全红全还原净；施工档＝wb-found 79 号）：U8 换根布局三臂（保写＋守卫＋回放；status 腿补 statusReadSeq 序号守卫），U9 键帽平台化（commandAcceleratorLabel——palette 同面孔），U11 new-doc 补根层失效链（dirs=['']——刷新钮同款通道），U14 hover 令牌化（var(--ide-list-hover)）。**P3 全清：14 条全销，16 号档闭卷**
- **总计 14 条：P2 × 6（U1-U6，R516 全销），P3 × 8（U7/U10/U12/U13 R531 销，U8/U9/U11/U14 R532 销——P3 全销，本档闭卷）**；另阳性备案 6 组

## 总评（两段）

**质量最高的一块＝UnifiedTree/ExplorerOps 的缓存失效链＋quickInput 服务层**：懒树「缓存 ref＋epoch 计数＋目录前缀失效＋deleted 目录父层回拉」是全仓最严的异步纪律区（hunt-M3/M4/M12 的台账修正都在这层落地），加上 quickInput 的 trapTab/焦点归还/三模互斥——这两处的「诚实脸＋世代闸＋卸载守卫」三件套可当范本；状态栏/底面板簇（problemsView 单源折法＋双源窄化）次之。

**最脆的一环＝IdeShell.tsx 本体，具体是 SourcePanel 的 effect 网**：3122 行单体里「刻意省略 deps」的 effect 有四处（`[body]`、`[diffOpen]`、`[]`、`[api]`），其中 `[body]` 那颗（:855-1238）为「改名 retarget 不重挂」而把 path 排除，代价是整张 effect 网闭包里冻结了旧 `path`/旧 `readDisk`——依赖省略＋闭包冻结＋「标题主人只有一格」的多写手约定叠在一颗 900 行 effect 里，是下一次回归最可能炸的位置。结构性第二脆点：window 级 keydown 监听已有**六路并存**（注册表全局、SourcePanel 存盘、B79 粘贴、禅双 Esc、TitleBar Alt 访问键、MRU/通知中心），模态占线闸只在注册表那一路有——「谁在模态层之上」目前靠坐标巧合而不是一张浮层栈账（U7/U13 同根）。**R516 注记**：六路中两路（SourcePanel 存盘、B79 粘贴）的宽匹配已各戴判官（U6 修饰键全等＋U3 widget 让路），「浮层栈账」的根（U7/U13）已由 R531 Esc 在场台账（keyboardGuards）销账。

## P2（6 颗）

### U1【P2·IME/事件完备性】全壳零 `isComposing` 闸——中文输入法「回车确认候选」提前触发提交/选中/发枪/关层 ✅（R516 销）

**✅ R516 销账**：新册 `src/app/keyboardGuards.ts` `imeComposing` 判官（isComposing===true 或 keyCode 229 双判；React 19 类型不透传 isComposing ⇒ React 事件传 `e.nativeEvent`）六锚全接线——QuickInputLayer 三拍（panel Esc/input Enter/pick onKey 含方向键整颗短路）＋SearchView 三拍＋BottomPanel＋ContextMenu＋SandboxToolbar；尺＝tests/unit/uiEdgeGuards.test.ts（行为级＋接线钉 matchAll 计数＋反钉「isComposing 判只在判官册」）。

- 证据：全仓 grep `isComposing|keyCode 229`＝**0 命中**。锚点：`quickInput/QuickInputLayer.tsx:101`（InputView Enter→submit——**重命名/新建文件/夹的主通道**）、:182-183（PickView Enter＝选中/Esc＝整框取消）、`SearchView.tsx:199/:241/:250`（Enter 发枪/重跑）、`BottomPanel.tsx:301-303`（输出查找 Enter 步进）、`ContextMenu.tsx:189-195`（内联输入 Enter 提交）、`SandboxToolbar.tsx:137`（自定义门名保存）。
- 机制：Chromium 下 IME 组合态敲回车，keydown `key==='Enter'` 且 `isComposing===true` 照常派发；各 handler 只判 `e.key`——「确认候选」同时被当成「提交」，且受控 input 的 value 此刻还是拼音串（compositionend 晚于 keydown）。
- 触发（按伤害排序）：① 重命名对话框**用拼音串当新文件名落盘**；② 搜索框以拼音发枪；③ 快选拼音过滤中回车**误选第 0 项跳转**；④ 组合态 Esc 被当「取消整个快选」。
- 参照：VS Code quick input/搜索框全部以 `event.isComposing`（＋keyCode 229）短路 IME 组合键。修法：六锚统一挂 `if (e.isComposing || e.keyCode === 229) return;`。

### U2【P2·状态机】非桌面壳 `statusKnown` 死锁——Dockview 永不挂载，编辑区永久空白零错误脸 ✅（R516 销）

**✅ R516 销账**：双臂——①轮询 effect 非桌面早退支补 `setStatusKnown(true)`（reload 无壳臂同款放行枪）；②4 秒 kill 计时器到点补 `if (!getVsCodeApiOrNull()) reload()`（「4 秒后回静态树」头注承诺的另一半）。

- 证据：`IdeShell.tsx:3019`（`{statusKnown && <DockviewReact/>}`）的闸只被 `reload()` 拨（:2105 无壳放行、:2113-2114 桥回包）；轮询入口 :2164-2173 在 `!isDesktopShell()` 时**早退**；桌面壳桥垫片 4s kill 计时器后再无人调 reload。
- 触发：扩展宿主 webview（无 `__TAURI__`）打开 app 壳→活动栏/侧栏渲染但编辑区永远空白；或桌面壳桥垫片冷启动 >4s（杀毒扫盘）→同死局。
- 参照：VS Code workbench 骨架先立＋编辑器区空态。修法：无壳 runtime 放行枪补一条（或轮询早退改为「非桌面也拨 statusKnown」）。

### U3【P2·事件/竞态】B79 粘贴接管不排除 Monaco 小部件输入框——查找框里 Ctrl+V 把文本插进代码正文 ✅（R516 销）

**✅ R516 销账**：`monacoWidgetInput` 判官（INPUT 或非 inputarea 的 TEXTAREA——审查稿的 `.monaco-find-widget`/`.rename-container` 类名在 Monaco 0.57 实测不存在，改用 tagName＋inputarea 判）在 preventDefault 前让路；主输入面 textarea.inputarea 不让。尺＝U3 顺序钉（让路在拦下之前）。

- 证据：`IdeShell.tsx:965-984`——capture keydown 只判 `ctrl/meta + v + !altKey` **无 target 过滤**；命中即 preventDefault＋executeEdits 落编辑器选区。Monaco find widget/替换框/F2 内联改名框全在 host 捕获段内。
- 触发：复制信号名→Ctrl+F→Ctrl+V 粘搜索词→**文本被插进代码缓冲区**（压了 undo stop，下次 Ctrl+S 落盘带脏）。参照：VS Code widget 输入框是独立 focus scope。修法：handler 加 target.closest('.monaco-find-widget, .rename-container') 排除。

### U4【P2·意图不符】AI 面板窄窗收拢没有变窄沿判定——窄窗内每次 resize 都再关一次 ✅（R516 销）

**✅ R516 销账**：lastW 沿判定（`w < 1080 && lastW >= 1080` 才关——只在宽→窄跨越那一刻收一次）；起窗已窄＝收拢一次（与 onReady >= 1080 补开两臂不冲突）；改窄后回宽 ⛔ 自动补开（原「手动重开」语义保留）。

- 证据：`IdeShell.tsx:1757-1763`——`collapse()` 只判 `innerWidth < 1080`，**无前帧宽度比对**；同段注释自认「收拢只在变窄那一刻关一次」——实现与注释相反。触发：窄窗手动展开 AI 面板→拖窗沿 1px/Ctrl±缩放/开 DevTools（都发 resize）→面板被再次吞掉。修法：记前帧宽，仅跨阈沿触发。

### U5【P2·焦点/落位】编辑锚 null 兜底把编辑 tab 落进 AI 坞组 ✅（R516 销）

**✅ R516 销账**：新落位参数主人 `editorPanelPosition()`——anchor 在场＝锚定；anchor 空但 AI 坞在场＝`referencePanel: AI_PANEL_ID, direction: 'left'` 建左新组（⛔ 落 320px 定宽组吞编辑 tab）；真零面板＝null。canvas/doc/source/welcome/keybindings 五开格点全走 `...(pos ?? {})`（anchor 判官 editorAnchorPanel 原签名不动——:1770 钉未打穿）。

- 证据：`IdeShell.tsx:2603-2613`——`editorAnchorPanel` 全空（只剩 AI 坞）返回 null→`openSource/openCanvas/openDoc` 的 addPanel 不带 position（:2669）→dockview 把新格落进唯一现存组＝AI 的 320px 列。
- 触发：宽窗→手动关掉全部编辑 tab→AI 面板点「在源码格打开」→源码格挤进 AI 坞同组同 tab 条（anchor 头注自己点名的病在 fallback 分支回潮）。参照：VS Code 辅助视图与编辑器组永远异组。修法：null 兜底改为强制 position 到编辑区组（或建新组）。

### U6【P2·事件完备性】Ctrl+S 存盘 handler 缺 altKey 闸——AltGr 布局用户打字即触发保存 ✅（R516 销）

**✅ R516 销账**：`if (e.altKey || e.shiftKey) return;`（s 判之后、INPUT 让路之前）——四修饰键与注册表对齐（Windows AltGr 报 ctrl+alt；无 Ctrl+Shift+S 占位）。

- 证据：`IdeShell.tsx:841`——只验 `ctrlKey||metaKey`＋key==='s'，**shift/alt 放行**；同文件 B79 粘贴臂 :967 却写了 `|| e.altKey` 挡枪（两臂不一致）；注册表那路 resolveKeybinding 四修饰键全等——只有这颗 window 级存盘宽匹配。
- 机制：Windows AltGr 在 Chromium 上报 ctrlKey+altKey；AltGr+S＝吞字符＋意外保存。触发：欧洲布局用户打字。修法：四修饰键全等（与注册表那路对齐）。

## P3（8 颗）

**U7【P3·禅模式】双 Esc 手势把被别的浮层消费掉的 Esc 也计票** ✅（R531 销）——zen onKey 加 `if (!escUnclaimed() || cycleIndex() >= 0) return;`（window capture 先于一切消费者执行、defaultPrevented 判不到「将被谁吃」——只能判先验在场：keyboardGuards 新 Esc 台账 escUnclaimed＋MRU 循环 cycleIndex 双让路）。

**U8【P3·持久化】同窗换根把旧根布局档覆写成「只剩欢迎格」＋新根已存布局从不回放** ✅（R532 销）——三臂全 ref 形（reload/applyRootSwap 是 [] 闭包）：①保写——applyRootSwap 关格潮前同步 `localStorage.setItem(layoutKeyFor(statusRootRef.current), JSON.stringify(a.toJSON()))` 冲账落旧键（statusRootRef＝status?.projectRoot 渲染期镜像，⛔ 焊死首渲染 null）；②守卫——rootSwapGuard ref 布防＋write() 顶部 `if (rootSwapGuard.current) return;`（防抖尾巴/pagehide/效应重订首写全拦）；③回放——replayRootSwapLayout(root) 住 status 读数腿（守卫不在场 return；在场即揭＋getItem layoutKeyFor(root)→onReady 同形校验→fromJSON；根 falsy＝只揭不回放）；status 腿补 statusReadSeq 序号守卫（旧根 in-flight 读数回包 ⛔ 竞写新根回放——listSeq 同款纪律）。参照：VS Code 切工作区按区回放。

**U9【P3·i18n/平台】空编辑区引导层键帽写死 Ctrl 系** ✅（R532 销）——commands/index.ts 新 `commandAcceleratorLabel(id, platform = currentPlatform())`（readUserKeymap 覆盖赢默认＋formatAccelerator 按平台——palette 同一幅面孔）；四键帽改调 workbench.paletteFiles/paletteCommands/editor.gotoLine/workbench.reopenClosedEditor（mac ⌘/⇧⌘ 形，用户改键同映；keybindings.ts:70-78 的 currentPlatform/formatAccelerator 至此入用）。

**U10【P3·键位】Ctrl+F/Ctrl+H 在 Monaco 之外是死键** ✅（R531 销）——definitions 收编 editor.find（Mod+F）/editor.replace（Mod+H，mac Mod+Alt+F）全局形；workbenchFocus 新 focus 臂＋focusActiveEditor() 回焦先决步（焦点在 Monaco 内时 standalone 键位命中即 stopPropagation〔standaloneServices.js 实读〕＝全局表收不到、零双触发；焦点在外＝回焦＋runActionInFocus 开内建框，动作 id 实读 findModel.js:49/57）；B80 旧负钉（editorFindReplace 册「壳层 ⛔ 吞 Ctrl+F/H」）前提被实锤推翻、随刀改口。

**U11【P3·状态机】「新建文档」不走失效链** ✅（R532 销）——new-doc 分支改 `run(bridgeNewDoc(v), undefined, [''])`（newDoc 恒落工程根 ⇒ 根层失效提示——刷新钮同款通道）；web/扩展壳（无 watcher）新建文档即时入树 ⛔ 手刷新。参照：VS Code 新建即时入树。

**U12【P3·键盘可达】搜索命中行全是 button＝200 帽即 200 个 Tab 停靠点** ✅（R531 销）——命中清单 listbox 化（role=listbox/option＋roving tabindex：整张清单恒一个 Tab 停靠点）＋↑↓/Enter/Space/F4 导航（stepHitCursor 纯算子环绕步进）＋aria-activedescendant＋scrollIntoView＋点击同路记 cursor。

**U13【P3·浮层栈】window 级 Esc 监听互不互斥——关最上层连带关底层** ✅（R531 销）——keyboardGuards 新 Esc 在场台账（claimEsc/releaseEsc/escBelongsTo/escUnclaimed——最后报到者＝最顶层，存在性账与 overlayStack「焦点在册才出手」的路由账语义分离、⛔ 混用）；七消费者接线：StatusBell/SettingsWorkbench/QuickInputLayer（ActiveView 报到＋三模 Esc 点守卫）/ContextMenu（useId 每菜单各报各的）/approvalClient（挂卡报到＋settle.ok/失败脸 dismiss 两处退场销账）/CheckpointDialog 守卫；CommandPalette 只报到（cmdk 自带收框 ⛔ 双监听；Radix modal 挡外点＝模态序保证 palette 恒最后报到）。

**U14【P3·CSS/暗亮两档】空编辑区引导层 hover 用硬编码白 alpha** ✅（R532 销）——ide.css:374 改 `background: var(--ide-list-hover);`（对齐全文件 30+ 处 hover 惯例——token 档暗亮两题同解，亮色主题 hover 复可见）。

## 已核对齐面（阳性备案，防重复报）

- **树 ARIA**：react-arborist 4.0.1 dist 实读（row-container.js）——UnifiedTree 自定义渲染器不是行渲染器，role="treeitem"/aria-level/aria-selected/aria-expanded/tabIndex 全由库补齐（13 号档 V14-2 只报工具条，树侧语义链是通的）。
- **i18n**：13 文件 298 个 t() 键与 en.ts 机械比对 **0 缺**；壳层无裸中文 JSX 串。
- **世代闸纪律**：清单双口 listSeq（IdeShell:2108）、BottomPanel refreshSeq、StatusProblems seq、SourcePanel chkSeq、SearchView seq、quickRunId——「后发作废先发」六处齐全；alive ref StrictMode 复位手法（:2095-2096）正确。
- **换根序列**：applyRootSwap 关格→补 welcome→清剪贴板/搜索/索引/MRU/model→resetForRootSwap 次序与注释逐条相符（U8 写侧覆写已由 R532 三臂销——保写＋守卫＋回放）。
- **quickInput 焦点链**：trapTab 圈焦＋useFocusReturn 首渲染记账归还——对话框开合焦点不落虚空。
- **CSS**：z-index 层谱 300→950→1000→2000→2100→3000→40000 自洽无倒挂；overflow 抽查五处全带 ellipsis＋min-width 0。

## 修复排期建议

1. ~~**U1（P2·IME）**：六锚统一挂 isComposing 短路（中文第一产品的主输入路径；重命名是写盘动作）~~ ✅（R516 `e073cd3`）
2. ~~**U3/U6（P2·键监听两臂）**：粘贴接管加 target 排除＋存盘四修饰键全等（同一批——都是 window 级监听的宽匹配）~~ ✅（R516 `e073cd3`）
3. ~~**U2/U4/U5（P2·状态机三件）**：statusKnown 放行枪补一条·AI 收拢变窄沿判定·编辑锚 null 兜底强制落位~~ ✅（R516 `e073cd3`——三件同批）
4. ~~**U7/U13（浮层栈账）**：与 15 号档 F19 的 escRouteFor 同源——浮层栈账建好后三颗同收~~ ✅（R531 `c60484d`——Esc 在场台账方案落地；F19 的 escRouteFor 路由账另立，两账语义分离）
5. **P3 其余**：~~U10 editor.find 全局形~~（R531 `c60484d`）·~~U12 listbox~~（R531 `c60484d`）·~~U8 换根布局回放~~（R532 `75bb68c`）·~~U9 键帽平台化~~（R532 `75bb68c`）·~~U11 new-doc 失效链~~（R532 `75bb68c`）·~~U14 令牌化~~（R532 `75bb68c`）——P3 全清，本档闭卷
