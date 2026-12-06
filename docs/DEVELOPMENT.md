# 开发与测试 / Development

> 贡献者指南：环境、脚本、闸门体系、提交与账本规范。
> Contributor guide: environment, scripts, the gate system, commit & ledger conventions.

---

## 中文

### 环境与脚本

```bash
pnpm install
pnpm app            # ← 桌面壳：官方 `tauri dev`（Vite 起前端，再把 dist/ 装进我们自己的窗口；工程目录＝当前目录）
pnpm app:vscode     # ← 扩展壳：pnpm build + 编扩展 + 基座官方 code.bat（官方 flag --extensionDevelopmentPath 直载仓库里的扩展）
                    #   两条都是 npm script（npm 官方组合机制），⛔ 自写 .mjs 包装；基座那次性的 npm ci/electron/compile 由 code.bat 的 preLaunch 自理
                    #   基座放在别处就设一颗 VV_STUDIO_HOME（指到装着 vscode\scripts\code.bat 的那颗目录；没设＝默认 D:\vv-studio）——⛔ 要改仓库里的文件（R260／#92）
pnpm app:build      # 桌面壳安装包。R232／#165 起这条自己先踩测试再打包：
                    #   pnpm ext:build && pnpm test && cargo test --manifest-path src-tauri/Cargo.toml && tauri build
                    #   （R375 起整条真跑通＝MSI 9.84 MiB＋NSIS 8.77 MiB 双包产出；冷编译 release 是十几分钟量级，测试腿另加两三分钟）
pnpm dev            # Vite dev server → http://127.0.0.1:1420（只认 IPv4；浏览器预览，⛔ 宿主能力）
pnpm build          # tsc && vite build（base:'./'）—— 提交前必过；两颗壳与跑 dist 的闸门都读它
pnpm -C extension check   # VS Code 壳：tsc + esbuild（产 extension/dist/extension.cjs）
pnpm test           # vitest lib 层单测 + 壳的无头判据（tests/unit/**）
pnpm ext:package    # 出 .vsix（vsce 已装为 devDependency；`code --install-extension <vsix>` 即装即用）。R232／#165 起同批发版腿：
                    #   pnpm -C extension typecheck && pnpm test && pnpm build && pnpm -C extension webview:sync && pnpm -C extension package
                    #   —— 前半那条 typecheck 是新加的：vsix 里那颗 extension.cjs 由 esbuild 打包，⛔ 过 tsc＝类型错也照发
                    #   要临时跳测试直接跑内层官方命令（`pnpm -C extension package`／`pnpm tauri build`），⛔ 为此再改 script
pnpm studio:brand   # ⚠ 只服务已废止的 fork 路线（§4#10）：把品牌合进 Code - OSS 基座并装成它的**内置扩展**
```

> **交付形态＝一份 `dist/` 两颗壳**（2026-10-21 三次定形，准绳＝`PRODUCT_FORM_AND_HANDOFF.md`）：
> **桌面壳**（`src-tauri/`，Tauri）与**扩展壳**（`extension/`，挂进任意一份 VS Code／我们的基座）。
> 两壳共用同一条 `vvh` 线协议，Rust 端是 TS 端的手写镜像 ⇒ 常驻漂移闸 `tests/unit/tauriMirror.test.ts` 逐字对账（对多少门由那颗档自己数，⛔ 在开发文档里抄一份颗数——R239 登记：这句原本写死「十对」，早已过期）。
> ⚠ 本节此前写的是 2026-10-13 那次定形："交付形态＝自带 Code - OSS 源码分支出独立二进制"＋"Tauri 那条线已于 R138 整条删除"
> ＋"⛔ 两条宿主并排维护"——**三句与今天的仓相反**（`src-tauri/` 在仓里且是今天的桌面壳，`studio/` 那份 fork 已废止、留着但⛔ 再基于它开发）。
> `pnpm dev` 仍是**开发用入口**（⛔ 交付物）。前端⛔ 直连宿主：全部经 `src/lib/host/`（见下一节）。
> 迁移台账＝`MIGRATION_VSCODE.md`，双壳与产品形态台账＝`PRODUCT_FORM_AND_HANDOFF.md`。

TypeScript `strict` 全开（含 noUnusedLocals/noUnusedParameters）；**0 错误是最低门槛**。

### 质量闸门体系（本项目核心纪律）

`tests/` 是 Playwright 驱动的验收闸门（headless Edge 对本地 Vite，端口各自独立、自管理）。

```bash
node tests/run-all.cjs              # 全量跑批（70+ 格）
node tests/r123-cycle-gate.cjs      # 单跑一个闸门
node tests/r84-mutate.cjs           # 变异台架：破坏功能验证闸门真的会红
node tests/r84-mutate.cjs --check   # 只读校验台账（不实际打补丁）
```

**规矩**（每条都有过血泪史，违反即返工）：
1. **新能力必配新闸门**，闸门进 `run-all.cjs` GATES 清单才算存在。
2. **三态判定**：pass / fail / **未验证**。「环境没跑成」不许冒充绿灯（NOVERDICT 有专门记法）。
3. **判据读模型与 DOM 读数，不读 toast 文案**——UI 文案会改，断言不许硬编码界面字符串。
4. **闸门红了先归因三选**：脚本前置错误 / 断言语义错 / 真回归——用诊断探针取读数再定性，
   禁止放宽断言放行（改信号守闸门，不改闸门迁就信号）。
5. **变异台架**：feature 闸门配 mutate 脚本，摘掉实现必须咬红对应格；证人名单与
   预期红绿登记在 mutate 台账里。
6. 夹具公共层在 `tests/_ui.cjs`（boot 不等 networkidle、palette 展开、遮罩安全点击、
   reapViteByPort 端口回收）——新闸门复用，不复制粘贴。
7. **成品类判据读产物字节，并与现态配对**：导出（SVG/JSON/网表）一律下载文件后解析文件内容，
   再与 live paper 的读数比对（底色、文字色、器件数…）。⛔ 把导出的 SVG `innerHTML` 注回本页面量它——
   那棵子树里 `getComputedStyle(el).fill` 读出**空串**、`getBBox()` 恒 0，会把好文件判成坏文件（R135 实测）。
8. `page.waitForEvent('download')` 这类"先挂等再点"的 promise **必须当场 catch 一个空转**：
   点击一失败就没人等它，20s 后以 unhandled rejection 打死整个闸门进程，读起来像产品崩了。

### lib 层单测（vitest）

```bash
pnpm test                 # = vitest run，命中 tests/unit/**.test.ts
```

- 用途：锁定 `src/lib/*` 纯函数的**当前实测行为**（Verilog 解析、冲突分级、电路后处理…）。
  UI 层重写（VS Code 套壳）时 lib 不动，这层就是迁移安全网；UI 行为仍归 Playwright 闸门。
- `tests/unit` 已进 `tsconfig.include` ⇒ 单测文件也受 `tsc` 检查（⛔ 让它游离在外，等于没有证人）。
- ⚠ 仓内**没有 vitest 配置**：默认 include 恰好只命中 `tests/unit/**.test.ts`；若往 `src` 下放
  `*.test.ts`，会被 `pnpm test` 一起收走——要隔离就先加 `test.include`，别到时无处解释。
- 期望值一律"按实测写"（R135：`parseVerilogInstances` 返回的是**外部模块名**而非实例名、
  `normalizeIoLabels` 只在 `attrs.label.text` 已存在时同步）。凭函数名/印象写用例＝当场红。

### 宿主中立调用层（`src/lib/host/`，R136 起）

前端**唯一**允许碰宿主能力（文件、配置、另存为、剪贴板）的地方是 `src/lib/host/`：
`ProjectHost` 一份接口 + 两档实现（`vscodeHost` / `browserHost`），按运行时标记现读挑档。

```bash
grep -rn "@tauri-apps\|__TAURI" src/ extension/ tests/   # 现读（2026-10-21）＝12 行 / 9 颗文件 ⇒ 桌面壳在场
```
⛔ 再把它当"期望 0 行"的尺——那一行写的"R138 起 Tauri 整条已删"是上一版留下的文档债（本批清掉）。
今天该盯的正件＝**三颗入口**（`index.html`/`doc.html`/`app.html`）都内联着那颗垫片，由 `tests/unit/tauriMirror.test.ts`
闸②逐颗问（§4#16 那颗坏——启动页⛔ 垫片——正是因为名册少列了一颗入口才漏掉）。

- 新增宿主能力＝**两档一起补**（浏览器那档若"这宿主根本没有"，就 reject，⛔ 返回空结果骗过调用方），
  并给 `tests/unit/host.test.ts` 加一颗：resolve 臂 + reject 臂 + 超时/配对臂都算证人，⛔ 只测能跑通的那条；
  ⚠ 实现体**⛔ 在 `extension.ts`**（那颗文件今天只装载）——加一颗 RPC 要六处一起齐：
  `dispatch.ts` 的 `RPC_METHODS` 名册 ＋ `dispatchCore` 的 `case` ＋ `RPC_SCHEMAS`（标题/schema，CJK 标题还要进 `i18n.en.ts`）
  ＋ 契约 `extension/api/vv-api.defaults.json` ＋ 前端调用点（`src/lib/host/*.ts`）＋ **Rust 那颗镜像臂**（`src-tauri/src/protocol.rs`）。
  前三者与前端各有闸门对账（`vscodeShell.test` 三向锁、`tauriMirror` 闸①/⑨/⑩/⑫/⑬），只改一边当场红；
  文档那半颗由 `pnpm api:doc` 生成（`docs/API_REFERENCE.md` 是产物，⛔ 手写）。
  ⚠ **回值也要定形**（R166 那一课）：写面交回"动了哪颗文件"（落点／表名）而⛔ `true`/`null`——
  一句"成了"对用户没有下一步，取消／失败／没内容这三族被折成一颗 bool 时，界面上那句话必然说错。
  两颗壳的回值形状由漂移闸⑬对账（TS `rootRel`/`metaPathOf` ↔ Rust `final_name`/`doc_table_rel`）。
- ⛔ 在 UI 代码里再写运行时探测或宿主 SDK：探测必须收在一处且**每次调用现读**
  （`r12-export` 的 [F] 三格靠"点击前注入 `acquireVsCodeApi` 桩"验导出走宿主另存为，加载期求值＝假绿灯）。
- VS Code 那档的消息是 JSON 序列化的：二进制走 base64；一问一答按 id 配对，⛔ 拿"最后一条回复"当结果。
- 迁移进度与拉取的官方基座见 `docs/MIGRATION_VSCODE.md`。

### 桌面 Agent／OpenCode 会话（`sidecar/`、`src-tauri/`）

- sidecar 是长驻进程：每轮先 `prepare`／`session-ready` 绑定真实 OpenCode session，再发 `prompt`；本地线程历史与模型会话绑定共同落盘，换根或迟到绑定不得串线程。
- 用户消息 Edit 与助手消息 Regenerate 走 `agent_oc_branch` → sidecar `fork` → `branched`：从目标用户消息**之前**建立新 OpenCode 会话，截短本地历史并原子改绑后重跑。普通编辑／重新生成**不调用 `revert`**，因为 `revert` 会恢复文件快照；目标及其后的检查点仍归旧分支，只有目标之前的检查点改绑新会话且不改号。
- 会话菜单的整线程 Fork／Delete 走 `fork-thread`／`delete-thread` 与内部 ack。Fork 必须取得真实新 OpenCode session id 后才切本地线程；无 revert 时空 body 复制全部活跃历史，有 revert 时以 `revert.messageID` 为边界，只复制本地仍可见的历史。源会话保留，工作树文件不恢复。
- Delete 对绑定会话坚持后端优先：先核对会话目录，再删 OpenCode，最后以绑定 CAS 删本地线程与检查点；后端 404 按幂等成功收尾，本地持久化失败时保留线程并允许再次确认重试。最后一颗线程禁止删除，迟到 fork／delete 不得改绑新会话。
- 整线程 mutation 使用 Rust 递下的 20 秒绝对 `deadlineAt`，排队与回执恢复等待都计入同一期限；首阶段 HTTP 最多等 15 秒，恢复请求只取剩余时间且单次最多等 3 秒，绝不重新起算。sidecar 在 mutation 在途或排队时拒绝新 prepare／prompt／fork，避免历史与 done 归属错位。坏检查点名册在 mutation 路径 fail-closed，不静默挪走；fork 仅在传输中断或 2xx 回包解析失败时进入丢回执恢复，显式 HTTP 错误不重试。恢复只接受同目录、标题严格为 `源标题 (fork #N)`、消息数与角色序列均匹配的唯一新会话，候选历史读取失败、空源标题、零颗或多颗候选都拒绝猜 id；delete 回执丢失则复核 404，仍不确定时不删本地。Rust 的 25 秒确认期限同样写入回执登记，超时后迟到的 ack 不得再执行检查点复制或删除。
- 消息附件使用 assistant-ui 标准 `agent-context` attachment，随目标用户消息持久化；历史消息显示自己的附件，adapter 与分支重跑只读目标消息的 refs。输入框里尚未发送的附件不属于任何历史消息，会阻断 Edit／Regenerate，移除后才允许执行。旧消息若当时未保存 refs，不得凭空重建。
- 为兼容真实供应商的请求体上限，sidecar 给 OpenCode 挂 `mcp/mcp-server.cjs --facade`，只静态暴露 `tools.list`／`tools.describe`／`tools.call` 三颗动态门面。工具清单与 schema 仍由既有 `sys.listTools`／`sys.describeTool` 现读，执行仍进共享 `runToolCall`；权限、审批、审计、超时、并发、取消与提示语义不变，**不另抄第二份工具注册表**。其他 MCP 客户端继续使用完整工具面。
- 定向证人：`tests/unit/opencodeBridge.test.ts`、`tests/unit/mcpServerFacade.test.ts`、`tests/unit/checkpointRewind.test.ts`、`tests/unit/agentAttachments.test.ts`、`tests/unit/threadStore.test.ts` 与 Rust `agent_oc`／`agent_checkpoint` 测试。真实供应商验收还必须起隔离桌面窗，经真实点击发送、编辑与重新生成，并核对文件未被恢复。

### VS Code 壳的开发回路（`extension/`，R137 起）

```bash
# 开发宿主那一条＝官方 flag（面板会自己弹，因为那时 extensionMode 是 Development）：
#   scripts\code.bat --extensionDevelopmentPath="<本仓库根>\extension" --user-data-dir=D:\vv-studio\profile
pnpm build                      # 只改前端时：编完在扩展宿主窗口里重载面板即可
pnpm -C extension check         # tsc + esbuild（extension/dist/extension.cjs）
pnpm test                       # vitest：host 层 + 壳的 html/projectStore/启动器（tests/unit/**）
node tests/r137-webview-csp-gate.cjs   # 按壳那份 CSP 在真浏览器里跑这张画布
```

基座那一条回路——**全部是官方命令**（R141 起本仓⛔ 自写启动器；读数在 `studio/README.md` §1b/§1d）：

```bash
cd D:\vv-studio\vscode
npm install && npm run compile-client && npm run electron      # 一次性（几 GB、几十分钟）
scripts\code.bat --user-data-dir=D:\vv-studio\profile D:\我的工程   # 起我们自己的二进制
```

⚠ 基座路径**含空格就编不过**（上游 `preinstall` spawn 时⛔ 给路径加引号，实测跑满四分钟才炸）；
`.nvmrc` 要 node 24.18.0（`preinstall` 硬拒），原生模块要 Spectre 缓解库（缺它撞 MSB8040）。


- **改前端**只需 `pnpm build` + 在扩展宿主里重载面板；**只有 `extension/src/**` 改了**才要重编扩展
  （装进基座那份要再跑一次 `pnpm studio:brand`——它是拷贝，⛔ 软链）。
- `extension/src/html.ts` 保持**纯函数、⛔ `import 'vscode'`** —— 这样 CSP 与资产改写能在无头环境里被判据钉住。
  `extension/src/startupPolicy.ts`（开局要不要自动弹面板）出于同一个理由单独成档：
  判宽了＝抢别人的编辑器开局，判窄了＝我们自己的二进制启动后只剩一颗 Welcome 页，两边都⛔ 开窗口才看得见。
  要验壳的行为不必开 Extension Development Host：`r137-webview-csp-gate.cjs` 用静态服务器 + 那份 CSP 就够。
- ⛔ 在闸门里另抄一份 CSP 字符串。两颗读者（`vscodeShell.test.ts` 与 `r137` 闸门）都**现读 `html.ts`**，
  抄的那份红了只能证明抄本有问题，证明不了壳里那份。
- 加一颗宿主方法＝**四处一起改**：`ProjectHost` 接口 + 三档实现 + `extension.ts` 的 `dispatch()` 分支，
  然后 `unit/host.test.ts` 补臂、`r137` 闸门看那份 CSP 放不放行它（新指令来源会在这里现形）。
- `pnpm ext:package` 用 `@vscode/vsce`（R138 已装成 `extension/` 的 devDependency，**这条路本轮真跑过**：
  产出 `extension/verilog-visualizer-vscode-0.0.1.vsix`，21 个文件 / 7.03 MB）。
  ⚠ 装它的时候 pnpm 会问 `@vscode/vsce-sign` 的 postinstall 许不许跑——本项目只本地打包⛔ 上架市场，
  所以在 `pnpm-workspace.yaml` 里**明确写成 false**（⛔ 留 `set this to true or false` 那种占位文本：
  pnpm 会当成已配置，于是要么静默跳过、要么每条命令都报错，esbuild 那颗已经踩过一次）。

- **生成物与正本要分得开，而且同步步要挂在"每条构建路"上**（R169）。MCP 桥的正本＝仓库根
  `mcp/mcp-server.cjs`（唯一入库那颗），`extension/mcp/mcp-server.cjs` 是 `extension/sync-mcp.js` 生成的镜像
  （`.gitignore` 里）。旧版只有 `ext:package` 经 `sync-webview.js` 才拷镜像，而 `pnpm app:vscode` / `ext:build` /
  `test:real` ⛔ 跑——`agentRuntime.ts` 取的正是那颗镜像 ⇒ 改了正本、开发态 F5 起的还是**上一版那颗桥**，
  我量到的行为不是刚写的那份（与"沙盒产物树没随 build 更新"同族）。现在 `esbuild.js` 每次构建都调
  `syncMcp()`（内容相同不落盘，⛔ 碰 mtime）。⇒ **手改镜像＝下次构建被盖掉**；漂移由 `mcpBridge.test` 那颗 sha 相等尺管。
  通用问法：**凡"构建时复制过去的那一颗"，都要问"开发态那条路跑不跑复制"**。
- 文档通道（`{vvh:'doc'}`）加句子＝**四处一起改**（R169 定形）：扩展壳 `customEditors.ts` 的发/收、
  Rust `protocol.rs` 的 `doc_act`+`doc_channel`+出向 emit、`src/doc/DocApp.tsx` 的消费者、假宿主 `tests/_dochost.cjs`。
  漏哪一处都有尺红：漂移闸⑥ 钉两壳四条出向＋三条入向逐字在场，**漂移闸⑮ 钉假宿主的出向名册与 Rust 逐颗双向相等**
  （多一句＝闸门替真宿主吹牛；少一句＝画布那段反应从来没被演过——两半颗实坏都登记在 §4 那两行）。

- **改工具的错误串＝三处一起扫**（R170 真机一跑教的）：`toolsFs/toolsDomain/dispatch` 里那句抛语改了，
  vitest 的断言会红，但 `extension/src/test-real/realSuite.ts` 里那些正则**只有 `pnpm test:real` 走得到**——
  R168 改了 `fs.move 没执行` 而真机档还钉着 `/移动失败|子目录/`，隔了两批才响。⇒ 判据一律钉**机读码**（`[API_BAD_REQUEST]`）
  而⛔ 钉中文措辞；⛔ 锚 `^`（`assert.rejects` 比的是 `String(error)`，带 `Error: ` 前缀）；⛔ 钉临时目录的名字或本地化字面串。
- **`pnpm test:real` 的现场落在仓内 `.tmpbuild/real-e2e/`**（D: 那块盘，`.gitignore` 里）：仪器造的东西⛔ 丢 `%TEMP%`(C:)——
  红一次之后现场要翻得到（工作区/结果 JSON/宿主日志都留在那儿，日志用稳定名 `vv-real-host-out.log` 每跑覆盖）。
- 加一颗**会挂人的弹窗**（对话框／选单／输入框）之前先回答"没有人在屏幕前时它会不会永远不回"：
  实现体里每一颗 `vscode.window.show*` 都要归进 `extensionHost.test` 那颗归类尺的两堆之一
  （"会挂人"那堆前面要有字面 `if (!caller.interactive)`；`if (false && …)` 骗不过去）。agent 那一发的非模态落点＝照桌面壳同形。
- **"两壳同一份清单"这类判据要三件齐**（R171 立的形状，可复用）：判据住 `shared/*.ts`（一颗主人）＋另一壳写**镜像**
  ＋同一份 JSON 夹具由 `vitest` 与 `cargo test` **各读一遍**＋再加一颗漂移闸数旋钮（按**解析出来的值**比，
  ⛔ 拿"两边都含某个字符串"当相等）。少第三件＝一边改坏而另一边静默跟上（本仓 §4 那一族反复的根因）。
- **帽／截断要问"它在生效之前收集了多少"**：把 `CAP` 放在走树里＝同一棵工程在不同文件系统上截到不同批次，
  而且大工程会**静默少一截**（屏幕上没说"只列了前 N 颗"）。规矩＝走树交全量、列表层再截；
  写这一族判据前先确认**输入跨得过那颗帽**（一颗平铺目录量不出遍历/截断，本批 M3・M7 两次都栽在这格）。
- **假宿主（`tests/unit/vscodeApiStub.ts`）的键⛔ 抹大小写**：内存盘只折盘符，路径本体照真宿主保留字形
  （真宿主 `Uri.file` 只归盘符、`readDirectory` 回盘上原名）。整串 `toLowerCase()` 会让"名字的大小写/字节序"这一维
  在假宿主里根本判不了——tree 族第一跑就是被它骗红的。
- **屏幕上那句"共几份/只列出几份"的颗数只许读宿主交回的结构**（`{list,total,truncated}`，判据住 `shared/projectScan.capInfo`）。
  ⛔ 由页面数自己画了几张卡——那是"这里画得下几颗"而⛔"工程里有几颗"（R172 的坏形状：`Home.tsx` 一句 `slice(0, 12)`
  就把第 13 份文档变成打不开，而桌面壳没有第二个入口）。加一颗列表帽的同一批要把 `total`/`truncated` 交上去＋一句上屏＋
  两壳键名由漂移闸钉住，缺任一件＝半颗交付。
- 注释与禁项：文档注释里⛔ 原样引用被禁的字面串（`/** … '​**/*.v' … */` 里那颗 `*/` 会把注释当场关掉，
  tsc 交回一串"未终止的字符串"；而 `not.toMatch(/findFiles\(/)` 这类禁项尺会先抓到写它的人自己那句说明）。
  ⇒ 引用禁项走**行注释**＋同一颗禁项只留**一处**主人（另一处按非注释行扫）。
- **给调用层新增一颗"人写的元数据字段"，同批要答完三问**（R173② 立的形状）：①谁念它（读者清单——`returns` 的读者＝文档生成器／`sys.listTools`／`sys.describeTool`／MCP 桥，四处都在场并由④那把尺钉）；
  ②它漂了谁会红（对账尺——`returns` 靠"假宿主真打 26 颗拿真回包比顶层键名"那一格，⛔ 靠人复查）；
  ③它的射程说到哪一层（那颗尺只比顶层键名＋字面串枚举，嵌套体内部⛔ 在这一档＝**当场登记未判定**，⛔ 让全绿替它说话）。
  三问缺一＝那颗字段变成第二份真相（R171b 的"契约散文没读者"与 R173② 是同一颗病的两次）。
- **一颗键名在两颗工具里归成不同族＝调用方顺着两条线写代码必错其一**（R173② 现读 `files`/`hits`/`written`）。
  处置＝**带理由的 allowlist＋双向自查**（多一颗红、少一颗也红）；⛔ 顺手统一形状（改回包＝破现有调用方，那是另一刀，要单独定）。
- **"数东西"的名单⛔ 靠自觉**：任何"覆盖清单／排除清单"式证人要自带那颗等式——`测过的 + 逐颗写明理由的排除 == 全表`，
  ⛔ 让一颗工具既⛔ 被测也⛔ 在名单上＝悄悄掉出射程（`contractReturns.test.ts` ③ 那格的写法）。

### 提交规范

- 格式：`type(scope): 摘要`（feat/fix/test/docs/refactor/chore + 中文摘要可）；
  批次号 `R<n>` 前缀沿用（`feat(沙盒): R124 …`）。
- 每个 R 批次 = **实现 + 闸门 + 账本** 三笔（或一个提交序列），缺一视为半成品
  （R122 半成品被驳回的教训，账本卷二十八有全案）。
- 多行/含引号消息**一律落盘临时文件 `git commit -F`**（PowerShell 内嵌引号必炸）。
- 作者身份经环境变量注入（`GIT_AUTHOR_NAME/GIT_AUTHOR_EMAIL`），**不改 git config**。
- push 前 `git fetch` + 核对 `ahead/behind`（历史上发生过本地/远端双向分叉）。

### 账本规范

`docs/archive/PROJECT_DEEP_REVIEW_2026-10-05.md` 是持续追加的整改账本：
- 每卷 = 一个批次或一次报障的「**根因 → 修复 → 验证读数**」全链；
- 判据自身的错误要**如实记录**（「闸门两处判据自纠」式条目）；
- 未做登记 ≠ 缺陷结论：没做的事写进「未闭清单」，不许沉默蒸发；
- 新卷接在文件尾部，卷号递增，不回填改史。

### 代码风格红线（从账本沉淀）

- 吞异常必须带语义：`catch { /* best effort */ }` / `catch { /* corrupted */ }`——空 catch 不许新增。
- `as any` 集中在 digitaljs/joint 边界（有 `digitaljs.d.ts` 契约），业务层新代码禁止扩散。
- 存档字段变更必须过 `deviceParams` 三处对称（序列化/回读/电路互转）。
- 注释写「为什么」与实测读数（本项目最有价值的资产是踩坑注释，新代码保持同样标准）。
- 无 ESLint/Prettier 现状为**已知欠账**（账本 S1）：新文件保持与邻文件一致的引号/缩进，
  不引入第三种风格；引入 linter 需连存量告警治理一起立项。
- **写进 `docs/` 的字段名／工具 id／端点名要能与真账逐颗对账，并配一把能红的尺**（R176②）：
  `docs/CONFIG_PROTOCOL.md` §9.1 曾整段教 `ioSchema`/`uiCommand`/`headless` 与 `circuit.open`/`bindings.writeAll`
  这类⛔ 存在的东西，而代码那边一声不响——文档是很多人唯一读的那份，它教错比代码漏警更早伤人。
  现在这一档由 `tests/unit/contractSchemas.test.ts` ⑤ 守着（示例里的键 ⊆ 两份真账词表・示例点名的 id 全在册・§9.2 那句域名单 == 契约现读八域），
  台架 M25/M26 各打红一颗。⚠ 尺的射程＝代码块里的**键**与点名的 **id**；正文散文⛔ 管（它要能逐字写"旧稿那颗⛔ 存在"）。

## English

### Quality gates (the core discipline)

`tests/` holds Playwright acceptance gates (headless Edge against self-managed Vite servers).

1. **New capability ⇒ new gate**, registered in `run-all.cjs` or it doesn't count.
2. **Three-state verdicts**: pass / fail / *not-verified* — an unrun check is never green.
3. **Assertions read models & DOM values, never toast copy** — UI strings change.
4. **A red gate is triaged first**: harness precondition error / wrong assertion / real
   regression. Probe for readings before touching anything; never loosen a gate to pass.
5. **Mutation benches** (`rNN-mutate.cjs`) prove gates actually go red when the feature breaks.
6. Shared fixtures live in `tests/_ui.cjs`; reuse, don't fork.
7. **Docs that name fields or tool ids are checked, not trusted.** `docs/CONFIG_PROTOCOL.md` §9.1
   once taught `ioSchema`/`uiCommand`/`headless` and ids like `circuit.open` that exist nowhere —
   and the runtime said nothing. A prose doc is the only thing many people read, so a wrong example
   bites before a missing warning does. `contractSchemas.test.ts` ⑤ now reconciles the JSON keys and
   ids in those examples against the two real ledgers (bench arms M25/M26 prove it can go red).
   Scope: keys inside fenced examples + ids named in that section; prose may still quote a dead name.

### Commits & ledger

- `type(scope): summary`, batch-prefixed `R<n>`; a batch = implementation + gate + ledger
  entry (a missing ledger volume means the batch gets rejected — see ledger vol. 28).
- Multi-line messages via `git commit -F <file>`; author identity injected via env vars
  (never `git config`); check `ahead/behind` after `git fetch` before pushing.
- `docs/archive/PROJECT_DEEP_REVIEW_2026-10-05.md` is the append-only ledger: every volume records
  root-cause → fix → verification readings, including the harness's own mistakes.

### Code red-lines (from the ledger)

- No new bare `catch {}` — every swallow carries an inline reason.
- `as any` stays at the digitaljs/joint boundary (`digitaljs.d.ts` is the contract).
- Save-format fields must round-trip through the three-way `deviceParams` checklist.
- Comments must say **why**, with measured readings — the pitfall annotations are this
  project's most valuable engineering asset.

---

↩️ [文档地图 Index](./README.md)
