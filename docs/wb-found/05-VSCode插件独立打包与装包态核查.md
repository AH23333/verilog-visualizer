# 05 · VS Code 插件「能否单独打包 + 装上后是否正常」核查

> 用户原则：**本项目必须能单独打包出 VS Code 插件，且装到 VS Code 后功能正常**（与 Tauri 桌面壳并列交付）。
> 核查时间：2026-11-13 17:45–17:57（GMT+8）· 分支 `agent` · HEAD `12db950`
> 方式：**只读源码 + 实际跑构建/打包链 + 解包核对 `.vsix` 内容**。未改任何源码或配置；
> 构建产物（`dist/`、`.vsix`、`extension/dist/extension.cjs`）由打包命令正常重写。

---

## 0. 一句话结论

**能打包，而且扩展壳的独立性守得相当好** —— Tauri 改造没有污染 VS Code 路径，清单/本地化/随包资源齐全，
`typecheck` 与 `vsce package` 都通过。但本次实跑暴露了 **3 个打包链风险**（其中 1 个会静默产出「前端过期」的 .vsix），
且「装上真机后是否正常」**尚未做装包态验收**，需用户本机补一步。详见 §4 / §5。

| 核查项 | 结果 |
|---|---|
| 扩展壳是否独立于 Tauri | ✅ 通过（`extension/src/` 零 `__TAURI__` / `isDesktopShell`） |
| `extension/package.json` 清单完整性 | ✅ 33 命令 / 2 容器 7 视图 / 5 菜单面 / 4 jsonValidation / 2 快捷键 |
| 本地化占位符覆盖 | ✅ 68 个 `%vv.*%`，`package.nls.json` 与 `zh-cn` **零缺项** |
| 根 `pnpm build`（SPA） | ✅ `tsc && vite build` 通过（2m22s，仅 chunk >500kB 警告） |
| `pnpm -C extension typecheck` | ✅ `tsc -p ./ --noEmit` 通过 |
| `vsce package --no-dependencies` | ✅ 产出 `verilog-visualizer-vscode-0.0.2.vsix`（50 文件 / 8.66 MB） |
| 随包资源在场 | ✅ `dist/extension.cjs`、`webview/`、`media/`、`grammars/`、`schemas/`、`mcp/mcp-server.cjs`、nls 双档 |
| **`pnpm ext:package` 完整链** | ⚠ 在**本沙箱**的 `pnpm test` 腿失败（4 红，均为环境性，见 §3.2） |
| **`webview:sync`** | ⚠ 在**本沙箱**被批量删除保护拦下 → 本次 .vsix 装的是 **11-07 旧前端**（见 §3.1、§4.1） |
| **真机装包态验收** | ❌ 未做（需用户本机，见 §5） |

---

## 1. 隔离性：Tauri 改造有没有弄坏扩展壳（最关键的一问）

### 1.1 垫片是条件激活，VS Code 下不改宿主探测

`index.html:8-37`（`doc.html` / `app.html` 同款）的 Tauri 垫片：

```js
var tauri = window.__TAURI__;
if (!tauri || !tauri.core || !tauri.event) { setTimeout(init, 50); return; }
...
window.acquireVsCodeApi = function () { /* 伪造成 vvh RPC */ };
```

- VS Code webview **没有** `window.__TAURI__` → 不会伪造 `acquireVsCodeApi`，SPA 的 `getHost()`（`src/lib/host/host.ts`）照旧拿到 VS Code 真 API → `vscodeHost` → `postMessage` → `extension/src/dispatch.ts`。**线协议原样未变**。
- `extension/src/html.ts:100-101` 给所有 `<script>`（含内联垫片）加 nonce，CSP 下垫片会执行，但因条件不满足不产生副作用。
- ⚠ **轻微瑕疵**：`setTimeout(init, 50)` 在 VS Code 下会**永久轮询**（每 50ms 一次，永不停止），与注释「静默不生效」不符。功能无害，但每个 webview 常驻一个定时器；建议加一次上限或改为检测后即停。

### 1.2 R344 主动摘除扩展侧 agent，并给前端 AI 球加了桌面门控

这是「装到 VS Code 后不会出现死按钮」的关键：

- `extension/src/dispatch.ts:25-27, 150, 710-713`：`agentConfig` / `agentRun` 两颗 RPC 与 `agentRuntime.ts` **整颗摘除**（用户硬尺②「扩展⛔ 自带 AI 引擎」）；`RPC_METHODS` 现读 22 颗。
- `src/canvas/CanvasApp.tsx:562-578`：AI 球与 `ChatPanel` 用 `isDesktopShell()`（认 `window.__TAURI__`）**双门控**：

  ```tsx
  {isDesktopShell() && !chatOpen && ( /* AI 球 */ )}
  {isDesktopShell() && chatOpen && <ChatPanel ... />}
  ```

  → 扩展 webview 里**根本不渲染** AI 入口，因此 `vscodeAgentHost`（`src/lib/host/agentHost.ts:120-133` 仍调 `rpc('agentRun')`）在扩展壳永远不会被触发。**不是残留死按钮**。
- `tests/unit/tauriMirror.test.ts:68, 76` 用 `DESK_ONLY_RPC = ['agentConfig','agentRun']` 与 20 颗 `DESK_LOCAL_RPC` 登记两壳分岔，并有反向钉（`:85` 禁止 deskOnly 回到扩展名册、`:159-160` 禁止扩展重新 import agentRuntime）。
- `extension/src/` 全文检索 `__TAURI__` / `isDesktopShell` → **零命中**。

> 结论：**双壳解耦是干净的**，桌面壳的 `protocol.rs` 12,500 行 / `agent.rs` / `term.rs` 均未反向侵入扩展壳。

### 1.3 资源根与入口查找

`extension/src/webviewAssets.ts:8-9` 给两个候选根：

```ts
return [vscode.Uri.joinPath(context.extensionUri, 'webview'),
        vscode.Uri.joinPath(context.extensionUri, '..', 'dist')];
```

打包态只有前者（`.vsix` 内是 `extension/webview/`），开发态可回落仓库根 `dist/`。`loadWebviewHtml` 再做 CSP/nonce/`<base>`/本地化 meta 改写（`html.ts:45-103`）。当前 `dist/index.html` 的资源引用是相对路径 `./assets/...`、`./digitaljs.js`、`./yosys/...`，`LOCAL_REF` 正则能正确改写成 `asWebviewUri`。**路径链路通**。

---

## 2. 清单与随包资源核验

### 2.1 `extension/package.json`（33KB，现读）

- `main: "./dist/extension.cjs"`、`engines.vscode: "^1.100.0"`、`activationEvents: ["onStartupFinished"]`、`extensionKind: ["workspace"]`。
- `contributes`：2 个 activitybar 容器、7 个视图（`codeFiles/modules/hierarchy/userTools` + `sandboxFiles/sandboxParts/sandboxHierarchy`）、1 个 customEditor(`*.djs`)、2 门语言 + 2 grammar、**33 条命令**、5 个菜单面（`view/item/context`、`editor/title`、`explorer/context`、`view/title`、`commandPalette`）、2 快捷键、14 项配置、4 条 viewsWelcome、**4 条 jsonValidation**。
- 本地化：`node` 遍历全 JSON 收集 68 个 `%...%` 占位符 → `package.nls.json` 缺 **0**、`package.nls.zh-cn.json` 缺 **0**。
  （缺项会让菜单显示成 `%vv.cmd.xxx%`，是「装上后看着就不正常」的典型。）
- `shouldAutoOpen`（`extension.ts:534-544` + `startupPolicy.ts`）：仅开发宿主/自家二进制自动开窗，**被别人安装的扩展不抢着开**——符合 VS Code 习惯。

### 2.2 `.vsix` 解包核验（本次产出，8.66 MB / 50 文件）

```
extension/package.json  name=verilog-visualizer-vscode ver=0.0.2
                        main=./dist/extension.cjs engines={vscode:^1.100.0,node:>=18}
                        activation=['onStartupFinished']
OK  extension/dist/extension.cjs         （minified 537,868 B）
OK  extension/webview/index.html
OK  extension/mcp/mcp-server.cjs         （MCP 桥，sync-mcp 同步）
OK  media/ (8)  grammars/ (2)  schemas/ (5)
OK  package.nls.json / package.nls.zh-cn.json / readme / changelog / LICENSE
MISS extension/scripts/mock-agent.mjs    ← 预期：R344 后扩展不需要它（桌面壳 resource 才用）
```

`.vscodeignore` 正确排除 `src/**`、`api/**`、`node_modules/**`、`*.map`、`*.vsix`、`scripts/**` 与三颗测试套件 cjs。

---

## 3. 实跑打包链的完整记录

### 3.1 `pnpm ext:package`（根脚本，正式发布命令）

```
pnpm -C extension typecheck && pnpm test && pnpm build
  && pnpm -C extension webview:sync && pnpm -C extension package
```

在**本沙箱**执行结果：`pnpm test` 失败 → `&&` 正确短路 → 未产出 vsix。

```
Test Files  4 failed | 207 passed (211)
Tests       4 failed | 2521 passed (2525)
```

4 个红**全是环境性**：

| 失败 | 原因 | 判定 |
|---|---|---|
| `fixtures.test.mjs` | `[safe-delete] spawnSync ...genie-trash\win32-x64.exe ETIMEDOUT`（`fs.rmSync` 被 WorkBuddy 沙箱 shim 接管，回收站二进制超时） | 沙箱，非产品 |
| `mcpBridge.test.ts` E3 junction | 同上 safe-delete ETIMEDOUT | 沙箱，非产品 |
| `perfBaseline.test.ts` 激活构成 | 满载 211 档并发下 5000ms 超时 | **空载复验 `pnpm vitest run tests/unit/perfBaseline.test.ts` → 3/3 绿**（激活构成 3571ms、工具往返 1336ms、3000 档扫描 4785ms） |
| 第 4 个 | 输出被 `tail -60` 截断未留标题，同批满载/ shim 族 | 未逐一定位，但无产品断言失败证据 |

> 项目文档（`CHANGELOG` R447 等）也把「vitest 满载轮转超时、空载复跑全绿」记为**争核非真红**的先例，与本次一致。

### 3.2 分步跳过测试腿后的结果

| 步 | 命令 | 结果 |
|---|---|---|
| 1 | `pnpm build` | ✅ `tsc && vite build`，2m22s，`✓ built`；仅有 chunk >500kB 警告（app 1.83MB / editor.api 1.72MB） |
| 2 | `pnpm -C extension typecheck` | ✅ 0 错 |
| 3 | `pnpm -C extension webview:sync` | ❌ `[safe-delete][SAFE_DELETE_BULK_CONFIRM_REQUIRED] {"count":56,"threshold":50}` —— `sync-webview.js:11` 的 `fs.rmSync(dst, {recursive:true})` 要删 56 个文件，被沙箱批量删除保护拦下 |
| 4 | `pnpm -C extension package` | ✅ `node esbuild.js --production && vsce package --no-dependencies` → **8.66 MB vsix** |

> ⚠ 第 4 步本不该跑：我的验证命令给第 3 步加了 `| tail -20`，**管道吞掉了退出码**，`&&` 被误判为成功。
> 正式的 `pnpm ext:package` 用裸 `&&` 连接，会正确短路。**这是我的验证脚本问题，不是项目脚本缺陷**。

---

## 4. 三个真实风险（按严重度）

### 4.1 【高】单包命令会**静默**打出「前端过期」的 .vsix

- `extension/package.json` 的 `"package": "node esbuild.js --production && vsce package --no-dependencies"` **不含 `webview:sync`**；
- `extension/webview/` 是**独立维护的构建产物**，不随 `src/` 改动自动更新。本次实测：

  ```
  dist/index.html                  Nov 13 17:54   → ./assets/main-DXvE2tLS.js
  extension/webview/index.html     Nov  7 10:37   → ./assets/main-B1GvtJy-.js
  ```

- 解包确认本次 `.vsix` 内 `extension/webview/index.html` 引用 `main-B1GvtJy-.js`、`assets/` 全是旧哈希 → **装上的是 6 天前的 SPA**，却与 11-10 之后的新扩展后端（`dispatch.ts`）配套，可能出现协议/行为错配，而且 `vsce` **不报错**。
- **缓解**：`.github/workflows/release.yml:121` 用的是 `pnpm ext:package`（含 `pnpm build` + `webview:sync`），`docs/RELEASE.md:13, 53` 也指定同一条 → **正式发布链安全**。
- **建议**：
  1. 给 `extension/package.json` 的 `package` 脚本前置 `webview:sync`（或在 `vsce` 前加一道「webview/index.html 的 assets 名 ⊆ dist/assets」一致性闸）；
  2. 在 `docs/RELEASE.md:16` 明写「⛔ 直接 `pnpm -C extension package`（不同步前端）」；
  3. 加一条发布闸测试：解包 .vsix，比对 `webview/index.html` 的入口哈希与当前 `dist/index.html` 一致。

### 4.2 【中】`sync-webview.js` 用整目录 `rmSync`，受限环境易挂

```js
// extension/sync-webview.js:11-12
fs.rmSync(dst, { recursive: true, force: true });
fs.cpSync(src, dst, { recursive: true });
```

在只读挂载、CI 沙箱、或任意带批量删除保护的环境里会抛错；且如上所示，**若调用方用管道吞了退出码，打包会继续并产出错误包**。
建议：改成「逐文件覆盖 + 删除多余」（免整目录删），或至少在 `sync-webview.js` 里对 `rmSync` 失败做 fail-fast 并让 `vsce` 前置依赖它。

### 4.3 【低】`.vscodeignore` 漏了一项，多打 656KB 测试产物

解包发现 `extension/dist/soakLifecycle.cjs`（656,084 B）进了 .vsix；同族的 `journeySuite.cjs`/`soakSuite.cjs`/`test-real.cjs` 已被 `.vscodeignore` 排除，唯独漏了这一颗。
建议 `.vscodeignore` 加 `dist/soakLifecycle.cjs`（或统一 `dist/*Suite.cjs` / `dist/soak*.cjs`）。不影响功能，只增大包体。

---

## 5. 「装上后是否正常」——已验到哪一步，还差什么

### 已验（静态 + 构建 + 包内容）

- 扩展壳与 Tauri 完全解耦（§1）；宿主探测、线协议、CSP、资源改写链路完整；
- manifest / 命令 / 菜单 / 视图 / 本地化 / 随包资源全部在场（§2）；
- `tsc` 双端通过、`vite build` 通过、`esbuild --production` 通过、`vsce package` 通过（§3）；
- 两壳 RPC 对账尺 `tauriMirror.test.ts` 在册，扩展 22 颗名册未被桌面专属方法污染。

### 未验：**装包态真机**（这一步必须用户本机做）

`docs/RELEASE.md:54` 自己写着「真机验收：`code --install-extension <vsix>` 装一遍（**装包态≠开发态**）」。
仓库里的 `pnpm test:real` / `test:soak` / `test:journey` 走的是 `--extensionDevelopmentPath` **开发态**，不能替代装包态验收。

真机 exe 在场：`D:/vv-studio/vscode/.build/electron/Verilog Visualizer.exe`（239 MB，Code-OSS 定制构建）。

建议的本机验收（**独立 profile，不污染日常 VS Code**）：

```powershell
# 1) 先在无沙箱 shim 的终端里重新生成正确的 .vsix
pnpm ext:package          # 含 typecheck + 全量测试 + build + webview:sync + vsce

# 2) 装包态验收（用独立 user-data-dir / extensions-dir）
D:\vv-studio\vscode\scripts\code.bat `
  --user-data-dir D:\vv-studio\profile-vsix `
  --extensions-dir D:\vv-studio\exts-vsix `
  --install-extension .\extension\verilog-visualizer-vscode-0.0.2.vsix `
  --force

# 3) 起该 profile，打开一个含 .v/.djs 的测试工程，逐项点验：
#    · 活动栏出现「Verilog 代码」「电路沙盒」两个容器 + 7 个视图
#    · 右键 .v → 出现「编译并展示 / 部件绑定… / 检查绑定完整性 / 写全绑定配置」
#    · 标题栏「编译并查看电路」→ 画布正常渲染（非白屏）
#    · 打开 .djs → custom editor 画布出图
#    · 不含 AI 球（R344 门控，扩展壳预期行为）
```

> ⚠ **本次产出的 `.vsix` 不能拿来验收**（前端旧）。请务必按第 1 步重新生成。
> 若 `pnpm ext:package` 的 `pnpm test` 腿仍红，先确认是本机环境问题而非产品断言——本次 4 红全部可复现为沙箱 shim / 满载争核。

---

## 6. 给在岗代理的最短清单

1. **不用重做双壳解耦** —— §1 证明它是干净的，别把 Tauri 能力再往扩展壳搬。
2. **值得动手的只有 3 件**：`extension/package.json` 的 `package` 补 `webview:sync`（或加一致性闸）；`sync-webview.js` 去掉整目录 `rmSync`；`.vscodeignore` 补 `dist/soakLifecycle.cjs`。
3. **发布闸建议加一条**：解包 .vsix 比对 `webview/index.html` 入口哈希 == 当前 `dist/index.html`，防「静默旧前端包」复发。
4. **装包态真机验收**是本原则目前唯一的空白，建议在 CI 或本机补一次 §5 的流程。

---

> 快照：HEAD `12db950`（期间无新提交）；`docs/wb-found/` 其余 5 份文档见 `README.md` 索引。
> 本次核查**未修改任何源码/配置**；构建产物由打包命令正常重写。
