# 10 · 桌面壳 CSP 真机点验清单（给能跑桌面壳的那一棒）

> 生成：2026-11-14 01:40 · 分支 `agent` · 配套 `09-Tauri全量深度审查.md` §2（P0）
> 用户已确认**可以跑真机**。本文是给那一棒的逐步脚本；本批**没有改任何 CSP**，
> 只把「为什么不能盲改」「怎么点验」「改完要同步哪些钉」写实。

---

## 0. 为什么必须先点验

`09` §2 已坐实：`route()`（`protocol.rs:166-173`）只分道无闸，`vvh_request`（`:79`）不受
capability ACL 管，而 `tauri.conf.json` 是 `csp: null` + `withGlobalTauri: true`，四个入口
`index.html`/`app.html`/`doc.html`/`gates.html` 全无 CSP meta 且分别有 3/3/2/1 个 script。

但**直接设严 CSP 有整窗白屏风险**，这些是盘上现读的事实：

| 面 | 证据 | 设严后可能出问题 |
|---|---|---|
| 内联垫片 | 4 入口的 `<script>`（含 `window.__TAURI__` 伪造层） | `script-src 'self'` 拦掉内联 ⇒ 宿主桥接完全失效 |
| 动态注入 | `src/lib/globals.ts::injectGlobalScript` 借页上 `script[nonce]` 的 nonce 注入脚本 | Tauri 的 nonce 机制若与它不同源 ⇒ 脚本被拦 |
| Monaco | ` IdeShell.tsx` 的 `loadMonaco()` 动态 `import()` 6 个模块 + worker | `script-src`/`worker-src` 缺项 ⇒ 编辑器开不了 |
| Yosys 16.4MB | `verilogCompile.worker.ts` 里 `importScripts(req.yosysScriptUrl)` | `worker-src`/`script-src` 缺项 ⇒ 综合永不返回 |
| DigitalJS | `src/app/gates.html` 已摘 eager，画布页走 `ensureDigitalJS()` 动态注入 | 同上 |
| webview IPC | Tauri v2 的 `__TAURI_INTERNALS__` 不走普通 fetch | `connect-src 'self'` 是否覆盖 `ipc://localhost` **需真机确认** |

⇒ 用**先观测、后收紧**的两阶段，每一步都能一键回滚。

---

## 1. 阶段 A：Report-Only 观测（零破坏）

> **⚠ R459 真机实测更正（2026-11-14）**：本节初版方案「给四入口加
> `<meta http-equiv="Content-Security-Policy-Report-Only">`」**是错的**。
> Edge 152（与 WebView2 同核）实测原文：
> `The report-only Content Security Policy '...' was delivered via a <meta> element,
> which is disallowed. The policy has been ignored.`
> CSP 规范只允许 **`Content-Security-Policy`（强制）** 走 `<meta>`；
> **Report-Only 只能走 HTTP 响应头**。初版那 4 行 meta 产出 `violations=0` 的**假绿**，
> 已回滚，四入口 HTML 保持与 HEAD 字节级一致。策略全文见
> `scripts/csp-observe.cjs::POLICIES` 与观测日志抬头。

**正确做法（已落地为自动脚本，产品代码零改动）**：

1. 跑 `scripts/csp-observe.cjs`：用 playwright `route.fetch + fulfill` 改写
   **document 响应头**下发 `Content-Security-Policy-Report-Only`，页面侧收
   `securitypolicyviolation` 事件 + Console 文案，自动落 `.tmpbuild/<out>.json` / `.log`
   （该目录已 gitignore）。
   ```bash
   node scripts/csp-observe.cjs --policy loose  --out csp-observe-loose
   node scripts/csp-observe.cjs --policy strict --out csp-observe-strict
   ```
   - `loose`＝原宽松基线（含 `unsafe-inline`/`unsafe-eval`）；
   - `strict`＝去掉那两颗的**零破坏哨兵**，直接实测「真收紧要处理多少内联脚本 / eval」，
     是阶段 B 工作清单的原始依据。两轮都是 Report-Only，**不阻断、不会白屏**。
2. 完整 Tauri 真壳：见 `12` §2（设 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=
   --remote-debugging-port=9222` 后 `pnpm app`，再用 `--cdp` 连上收违规）。
   dev 态走 `devUrl: http://localhost:1420`，响应头拦截同样有效；发布态 `asset://`
   若拦不到，改用 `tauri.conf.json` 的 `app.security.headers` 下发。
3. 按 §3 的功能面**逐项点一遍**；真壳模式脚本自动采集，⛔ 再手抄 Console。
4. 若某功能因别的原因失败（不是 CSP），也记下来——阶段 B 要区分是 CSP 还是既有问题。

**回滚**：阶段 A 现在**不改任何产品文件**，停掉脚本 / 删 `.tmpbuild/*observe*` 即恢复。

### R477 真壳实测读数（`--cdp` 模式已在完整 Tauri 壳跑通）
`node scripts/csp-observe.cjs --cdp http://127.0.0.1:9222 --policy strict --duration 45`
→ 真壳 WebView2 主窗 `app.html` **27 违规**（`style-src-elem|inline` 24、`script-src-elem|inline` 3；
来源 xterm 18 / app.html 4 / @vite/client 4 dev-only / themeTokens 1），loose 对照 0，两轮 0 pageError。
⇒ `script-src` 三颗内联都在入口 HTML（B2 外置比 B1 nonce 更稳）；`style-src unsafe-inline` 仍不能删。
详见 `13` §4。

---

## 2. 阶段 B：收紧（只在阶段 A 数据支持时做）

从观测日志反推最小指令集，建议顺序：

1. 先去掉 `unsafe-eval`（若日志无 eval 违规）；再去掉 `unsafe-inline` 并改 nonce。
2. nonce 的两种落地方式，**真机二选一**：
   - **B1（推荐先试）**：设 `tauri.conf.json` 的 `app.security.csp` 为字符串，
     Tauri v2 会在运行时给页面 script/style 注入 nonce。⚠ **真机确认**：
     `globals.ts::injectGlobalScript` 借的那个 nonce 是否与 Tauri 注入的是同一颗；
     若不是，动态脚本会被拦，需要把注入点改为 `document.querySelector('script[nonce]')`
     取到的那颗（现代码本来就是这么取的，先验证它在 Tauri 下是否非空）。
   - **B2（保守）**：不依赖 nonce，把内联垫片整体外置成 `src/app/tauriShim.js`
     （`script-src 'self'` 可放行），再用 `script-src 'self'` + 明确的 host 白名单。
     工作量略大但没有运行时替身的黑盒。
3. 把 `Report-Only` 换成强制 `Content-Security-Policy`（或交给 `tauri.conf.json` 的 `csp`，
   **二选一，⛔ 两处同时设**——两份 CSP 会取交集，最容易白屏且最难查）。
4. 真机复跑 §3 全表。

**回滚**：`git revert` 该批提交；或先退回阶段 A 的 Report-Only。

---

## 3. 必须点验的功能面（阶段 A / B 都要跑一遍）

| # | 面 | 怎么点 | 失败长相 |
|---|---|---|---|
| 1 | 冷启动 | `pnpm app` 起窗，主界面出来 | 白屏 / 控制台 `Refused to execute inline script` |
| 2 | IDE 框架 | 侧栏、活动栏、状态栏、dockview 标签都在 | 界面只剩空白或样式全丢 |
| 3 | 打开 `.v` | 双击源码树里的文件，Monaco 出正文 + 语法高亮 | 编辑器空白 / Monaco worker 报错 |
| 4 | 查找替换 | Ctrl+F / Ctrl+H 弹层可用 | 弹层不出现 |
| 5 | 编译综合 | 点编译，Yosys wasm 加载并出电路 | 一直转圈 / `importScripts` 被拦 |
| 6 | 画布 / 仿真 | 画布出电路，run/pause/step 有反应 | 画布空白 / DigitalJS 未定义 |
| 7 | 沙盒画布 | 新建 `.djs`，编辑、仿真、导出 | 同上 |
| 8 | 导出 | SVG / JSON / 网表三路各导一次 | 下载无声失败 |
| 9 | 审批浮卡 | 经 MCP 打一枪写面工具，浮卡出现且能点 | 浮卡不来 / 点了没反应 |
| 10 | MCP 桥 | `sys.ping` 回 `alive:true`；`sys.listTools` 出目录 | `NOT_REGISTERED` / 连接超时 |
| 11 | doc 通道 | `.djs` 编辑保存后重开，正文还在 | 静默丢编辑 |
| 12 | 设置页 | 打开设置、改一项、保存、重开 | 改不动（`updateConfig` 被拦） |
| 13 | 换工程 | 「在新窗口打开工程」与换根都走一遍 | 旧环未退 / 账写错根 |
| 14 | 扩展壳对照 | VS Code 插件侧 webview 跑一遍 3/5/6 | 扩展侧本就有 CSP+nonce，应无变化 |

> 第 9/10 项最关键：CSP 一旦拦住 `vvh_request` 的调用垫片，前台功能可能看着正常，
> 但 MCP/审批整条线会静默死掉——**别只看界面**。

---

## 4. 改完必须同步的东西（⛔ 漏一个就是「悄悄改口径」）

- `tests/unit/tauriSurfaceGate.test.ts` 的 P0 在案格：现在钉的是「`csp: null` +
  四入口无 CSP meta」的**现状**；加了 CSP 后这格会红，按提示改成钉「CSP 在场且指令齐全」。
- `docs/wb-found/09-Tauri全量深度审查.md` §2、§8 状态表、§9：把 P0 从
  「🟡 复核完成，未修」改「✅ 已修」，并记下选了 B1 还是 B2、观测日志结论。
- `docs/CHANGELOG.md` 插顶、`PRODUCT_FORM_AND_HANDOFF.md` 队列行。
- `tauri.conf.json` 与入口 meta **只留一处 CSP**（见阶段 B 第 3 步）。
- 若改了 `src/app/globals.ts`，同步核 `tests/unit/lazyEngines.test.ts` 与
  `tests/unit/ideShell.test.ts` ⑦e 的「三入口不背 8.6MB」契约。

---

## 5. 本批已做完、不需要真机的部分（清单）

- `09` §5 / §8 更正：生产区 `panic!`/`unreachable!` 逐条复核**无误判风险**，
  2,106 处 `unwrap()` 的外部输入面抽样未发现生产命中（详见报告）。
- `mcpserver.test.rs` 新增真 junction 夹具单测，验证 `copy_entry_rec` 交回 `links`
  且副本不跟随链接、工程外内容不被读进副本（建不出 junction 的受限环境诚实 skip）。
- `tests/unit/tauriSurfaceGate.test.ts` 的 P0 在案钉已在上一批落地。

> 结论：**CSP 本身没动**，改动面为零；等你按 §1→§3 跑完观测，再决定 B1/B2。
