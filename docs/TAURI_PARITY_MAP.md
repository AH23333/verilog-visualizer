# 桌面壳 ⇄ 扩展壳复刻对照表（#202 战役的查漏底图）

> **⚠ R396 信任模型修正（用户令）**：git log／CHANGELOG／交接档写的"已推进/已落/验毕"**一律⛔ 当真实**——本表唯一标准＝盘上实测，状态带证据级：#202 战役（主控分批 P0）已从 UI 面推进过 R39x（三栏资源管理器/cmdk 面板/tab/底部面板/dockview 会话恢复/跳源码行/diff 卡…）；本表＝从**扩展壳 contributes 全集**（31 命令·6 视图·5 菜单面·4 welcome·2 快捷键·jsonValidation）另一方向的穷举对照，专查主战役漏项。判据＝git grep 现读（2026-10-31 本表落盘时），⛔ 抄任何一侧的名册数。

## 命令 31 颗对照（✅ 桌面已有真身／🟡 面在入口不同形／❌ 缺）

| # | 命令 | 桌面现状 | 缺口与去处 |
|---|------|---------|-----------|
| 1 | compileAndShow | 🟡 Ctrl+F5 在 CanvasApp（画布格内）| 全局 Palette 无"编译并展示"条目（焦点不在画布时打不到）→ W1 |
| 2 | sim.togglePause | ✅B 画布格 | — |
| 3 | sim.stepOnce | 🟡 f7 键在 IdeShell 注释区，控件在画布 | 同 W1 顺带核 |
| 4 | exportSvg | ✅B 画布格 | — |
| 5 | newVerilogFile | 🟡 | 核 UnifiedTree 节头新建钮是否覆盖 .v 型 → W2 验 |
| 6 | newSandboxFile | 🟡 | 同 W2 |
| 7 | newSandboxFolder | ✅A（R404 活证）：资源管理器节头新建夹钮真枪 createFolder 被宿主应答（r402 闸 [5]）——MAP 旧判"查无"系只 grep 命令名没 grep 钮链，教训：命令名⊔功能面 |
| 8 | openExamples | ❌ 查无 | W3：示例画廊（examples.ts 那颗的桌面进路——经 vvh RPC 或走宿主 FS 复制）|
| 9 | refreshTrees | ✅B 刷新钮（r369 节头计数随行实跑部分）（侧栏+节头，R387 在册）| — |
| 10 | revealProjectDir | ❌（revealInOS 全查无）| W3：OS 资源管理器露出——壳有 opener 插件? 现读 ⛔ import opener ⇒ W3 顺带定依赖或自写 `explorer /select,` 经 sys 面⛔——需新 vvh 命令（宿主白名单加一颗，动契约⛔ 顺手）|
| 11 | openDoc | ✅B 统一树点行开格（R390 在册）| — |
| 12-14 | rename/delete/duplicate | ✅A（r369 右键链实跑）ExplorerOps（R387 粘贴语义批）| — |
| 15 | togglePartRole | 🟡B SandboxCanvas 右键有"角色"字样（grep 现读）——是否等价扩展壳那颗，候 W2 深验（本轮未动）|
| 16 | bindParts | ✅B R387 绑定向导/菜单 | — |
| 17 | openModuleAt | ✅B 跳源码行（问题面板批）| — |
| 18 | openModuleItem | 🟡 modules 树在；点行开源码格待核 | W2 验 |
| 19 | openFile | ✅B Ctrl+P cmdk 双模（R383 命令面板批）| — |
| 20 | openBindingConfig | ✅B readAnyText 任意文本读批（R386）| — |
| 21 | materializeBindings | ✅A（R407/W3 整链六步落，§8IK）：protocol.rs materialize_bindings_at 生产本体（步①）＋桌面 vvh 名册 mcp 段 12 颗（步②）＋desktop.ts 桥 deskLocal（步③）＋统一树右键「固化自动绑定」菜单脸（步④）＋r402 闸 [6] 活证（步⑤）＋两壳成对翻对（步⑥，成对射程 7 颗）| — |
| 22 | duplicateFolder | ❌ 查无（duplicateFile 在）| W2 带：复制粘贴语义的目录分支 |
| 23 | importFiles | 🟡 拖拽导入在（drag 落点）| 无系统文件框选取路 → W3 低优（桌面拖拽即正解）|
| 24 | importVerilogFiles | 🟡 同 | 同 |
| 25 | importSandboxFiles | 🟡 同 | 同 |
| 26 | moveTo | ✅B cut-paste＋拖拽（R387）| — |
| 27 | copyPath | ✅B R381 宿主 FS 批（字节复制）| — |
| 28 | revealInOS | ❌ | 并 W3 #10 |
| 29 | auditBindings | 🟡 账在 audit 链；面板无入口 | W3 低优（AI 面板/输出 tab 提一笔即够）|
| 30 | completeBindings | ✅B 画布提示条那颗（"写全配置"）| — |
| 31 | initProject | ✅B R409 桌面整链：Home「初始化 .vv 骨架」入口＋宿主腿（§8IM）| — |

## 非命令面
- **视图 6 颗**：✅ 三栏批全落（code 三节 + 部件库 + 两 hierarchy 以 UnifiedTree＋两节合成——差"模块视图"以树内层呈现否＝W2 核）.
- **welcome 4 条**：✅ Home.tsx 自有形（桌面走首页卡而非节内嵌 welcome——形状不同形算完成）.
- **keybindings 2 颗**：✅ Ctrl+F5/f7 在；桌面自加 Ctrl+B/Ctrl+J/Ctrl+Shift+P/Ctrl+P ✓.
- **jsonValidation 4 条**：❌ 桌面编辑器无 schema 校验/红波浪（`.verilogviz.json`/`.vv/api.json`/grants/project.json 四类）→ **W4**（读 schema 现成本高，先做"保存前校验＋问题面板落一行"的轻量档，schema 文件两壳同档可直吃）.
- **languages/grammars**：✅ 语法高亮自绘在（不依 monaco）。

## 波次（#203 的子账，逐波销）
- **W1 全局编译入口**：Palette 加 compileAndShow 颗（经统一总线派给活动画布格；无画布时置灰说真话）。
- **W2 树操作补齐**：新建文件夹节头钮＋duplicateFolder（目录复制＝宿主 FS 批 copy 递归核）＋"打开示例"面板可裁入 W3；顺带验 5/6/15/18 四项成色。
- **W3 缺脸的在册 RPC**：materializeBindings ✅（R407 整链六步落，§8IK）＋initProject ✅（R409 桌面整链落，§8IM）＋示例画廊＋revealInOS（reveal 需宿主白名单新命令＝动契约，单束另议）。
- **W4 jsonValidation 轻量档**：四颗 schema 的保存前校验＋问题面板落行。

> ⚠ 本表随 #202 各批推进要**跟着重读**（判据＝grep 现读，⛔ 抄上表结论当现状）；每波落账在本表销行＋CHANGELOG 记 R 号。
