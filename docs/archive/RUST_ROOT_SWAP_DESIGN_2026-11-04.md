# Rust 根交换落地设计（批次⑭／§6-B 挂账，本批⛔ 写实现代码）

> 性质：**只出设计，不写实现**。下一批照这份做。
> 现状锚点：`src-tauri/src/main.rs:47` `AppState.project_dir: Mutex<PathBuf>`；`main.rs:74` `spawn_project` 永远新进程；`main.rs:466-472` 现注「`project_dir` 在本进程生命周期内不变」——本设计＝把这条注改成「可变、原子切换、失败可回滚」。
> 批次⑭ 已入账：TS 侧决策主人 `shared/windowOpenMode.ts`（名册 `VV_WINDOW_OPEN_MODE` 在 `shared/hostConfig.ts`）、询问框 `showPickWithRemember`（`src/app/quickInput/quickInputService.ts`）、共用臂 `openProjectWindow`（`src/app/openWindowDecision.ts`）、Home/IdeShell 5 处入口、SettingsPanel「窗口」节、i18n 11 句、单测 6 段（含源码钉）。**本窗回退**：桌面壳选中「本窗打开」＝明示「暂未支持，已在新窗口打开」再走新窗（⛔ 静默退化、⛔ 假装成功）——待本设计落地后接真。

## 1. 改哪个函数

| 函数 | 现状 | 改动 |
|---|---|---|
| `main.rs:47 AppState` | `project_dir: Mutex<PathBuf>` | 加 `project_generation: AtomicU64`（每次切换 +1；所有下游句柄带 generation 比对＝旧句柄失效） |
| `main.rs:74 spawn_project` | 永远新进程 | 拆出 `swap_project_root(window, new_root)` 一颗（同进程内切换）；原 `spawn_project` 仍保留（用户显式「在新窗口打开」走它） |
| `main.rs:394 spawn_project_watcher` | 起在启动路径 | 拆出 `stop_project_watcher`（drop 旧 watcher）＋`spawn_project_watcher(root)` 复用；切换时先停后起 |
| `protocol.rs` `get_config`/`update_config_at` | 读 `AppState.project_dir` 下的 `.vscode/settings.json` | 每次读前取 `generation`，generation 漂移＝重新读盘（⛔ 缓存旧根的配置） |
| `protocol.rs` 文件服务（`read_source`/`list_sources`/`list_docs`/`read_any_text`/`write_text_at`） | 以 `project_dir` 为根 | 每枪取 generation；generation 漂移＝拒单（`root-changed`）让前端重拉 |

## 2. 原子切换顺序（`swap_project_root` 内部）

```
1. 锁 `AppState.project_dir`（Mutex）＋ `project_generation` 自增；
2. 校验新根：可读、是目录、非空（至少一颗 `.vv` 或 `.vscode` 或任一颗 `.v/.djs` 可列）；
   任一失败 → 回滚（generation 再 +1 让下游失效旧句柄、`project_dir` 写回旧根、重启旧 watcher）→ 回 `Err(root-invalid: why)`；
3. 停旧 watcher（`stop_project_watcher` 显式 drop）；
4. 起新 watcher（`spawn_project_watcher(new_root)`）；
5. 重新读盘：`.vscode/settings.json` 折法缓存失效、`recent-projects.json` 不动（跨根共享）；
6. 推 `fsChanged` 总线一颗 `root-swapped { old, new, generation }` 事件（前端据此全树重拉）；
7. 更新 `save_last_project(new_root)`（下次启动＝这颗新根）；
8. 解锁。
```

⚠ 步骤 2 失败路径：新根不可读／不是目录／为空 → 明示错误并**保留旧根**（⛔ 半切换）。回滚步骤：generation +1 → 旧 watcher 重启 → `project_dir` 写回 → 推 `root-swap-failed { why, kept: old }`。

## 3. 缓存／监听／索引失效清单

| 资源 | 失效方式 | 重建 |
|---|---|---|
| `project_dir` 本身 | Mutex 写新值 | 下游每枪现读 |
| `project_generation` | AtomicU64 +1 | 下游句柄比对 |
| 文件 watcher | `stop_project_watcher` drop | `spawn_project_watcher(new_root)` |
| `.vscode/settings.json` 折法 | 不缓存（每次现读） | 现读现折 |
| 最近工程清单 `recent-projects.json` | ⛔ 失效（跨根共享） | 不动 |
| `last-project.json` | 写新根 | `save_last_project` |
| 统一树列示（`list_sources`/`list_docs`） | 每枪现列（已无缓存） | 现列 |
| 搜索索引 | 无（每次现扫） | 现扫 |
| 编译留档 `.vv/logs/*` | ⛔ 失效（跨根共享） | 不动（旧档仍可读） |
| 沙盒 `.djs` 文件 | 文件本身留在盘上 | 前端重载 |

## 4. 新 RPC 名与参数

```rust
#[tauri::command]
fn swap_project_root(window: WebviewWindow, app: AppHandle, new_root: PathBuf)
  -> Result<{ generation: u64, root: PathBuf, sourceKind, ignored }, String>
```

拒单小码：
- `root-not-readable`：新根不可读（权限/不在盘上）
- `root-not-directory`：新根不是目录
- `root-empty`：新根为空（无文件可列）
- `watcher-failed`：新 watcher 起不来（⚠ 这一步失败＝回滚，因为文件服务失去自动刷新）

回包：`{ generation, root, configProvenance }`（前端据此重拉配置出处行）。

## 5. 前端换根时序与 closeGuard 位置

```
1. 用户点「在本窗口打开」（Home 重开当前根／IdeShell reopenProject／询问框选 currentWindow）；
2. 前端先走 closeGuard（`src/app/closeGuard.ts`）：脏文档三选一（保存／不保存／取消）；
   取消＝⛔ 换根（用户选了不打开）；
3. closeGuard 过 → `desktopInvoke('swap_project_root', { newRoot })`；
4. Rust 侧原子切换（§2）；失败 → 前端 toast「换根失败：{why}，保留旧根」；
5. 成功 → 前端：
   a. 收 `fsChanged { kind: 'root-swapped', ... }` 事件；
   b. 清 dockview 布局（关所有格——旧格的 .djs 路径在新根下未必存在）；
   c. 重置 UnifiedTree（`runQuickWalk` 重走全树）；
   d. 重置沙盒状态（`SandboxCanvas` remount 或显式 reset）；
   e. 重载设置（重新 `getConfig` → 重折 → 重渲 SettingsPanel）；
   f. 刷新标题/状态栏（`bridgeStatus` 重拉 → rootLine 更新）；
   g. 最近工程清单重拉（`bridgeListRecent` 虽跨根共享，但当前根顺序可能变）。
```

⚠ 第 2 步 closeGuard 位置：`src/app/closeGuard.ts::closePanelsGuarded` 已支持多格脏关闭；换根前走同一颗（⛔ 另起炉灶）。

## 6. 验证方案

### 单测（Rust 侧）
- `swap_project_root` 原子切换：generation +1、`project_dir` 写新值、旧 watcher drop、新 watcher 起。
- 失败回滚：新根不可读 → generation 再 +1、`project_dir` 写回旧根、旧 watcher 重启、回 `Err(root-not-readable)`。
- 失败回滚：新根为空 → 同上，回 `Err(root-empty)`。
- watcher 失败回滚：mock `notify::recommended_watcher` 返回 Err → 同上。

### 集成闸（vitest 侧）
- 源码钉：`src/app/openWindowDecision.ts::openProjectWindow` 在「本窗」臂调用 `desktopInvoke('swap_project_root', ...)`（当前是 `vvh_open_project`——本设计落地后改）。
- closeGuard 前置：`openProjectWindow` 在调 `swap_project_root` 前先走 `closePanelsGuarded`（源码钉）。

### 真机闸
- 起两颗工程 A/B；开 A → 改 A 一颗 .djs 留脏 → 菜单「重开当前根」→ 选 B 路径 → closeGuard 弹三选一 → 选「保存」→ 换根成功 → 状态栏显示 B 根、UnifiedTree 列 B 文件、A 的 .djs 已存盘但不在树里。
- 同上但选「取消」→ ⛔ 换根 → 状态栏仍 A 根、脏文档还在。
- 选一个不存在的根 → toast「换根失败：root-not-readable，保留旧根」→ 状态栏仍 A 根。

## 7. 落地后接真清单（批次⑮ 已接真）

- [x] `src/app/openWindowDecision.ts::openProjectWindow` 在「本窗」臂改调 `swap_project_root`（诚实回退腿保留：桥/命令不在场＝旧壳，明示再走新窗；另「打开工程文件夹」弹框路径 TS 拿不到＝同走回退，待接回路径的选框 RPC）。
- [x] 前端 `fsChanged` 总线加 `root-swapped` 事件处理（IdeShell `applyRootSwap`：先关所有格→补 welcome→`setSrcOverride(null)`→搜索清零→`quickDirty`→`reload()`；`root-swap-failed` 不重置＝旧根原样）。
- [x] closeGuard 前置（换根前走 `closePanelsGuarded`——挂钩 `registerRootSwapHooks` 由 IdeShell 注册，只拦脏格，取消＝不换根）。
- [x] 单测 + 集成闸（`tests/unit/rootSwap.test.ts` 5 段＝四码文案映射＋码名册与 Rust 对账；`windowOpenMode.test.ts` ⑦⑧＝决策臂顺序＋重置序列源码钉）。**真机闸 blocked**：需两颗工程 A/B 实跑（§6 真机三组），本批⛔ 真机——复现步骤见下。
- [x] backlog §6-B 销账（「已拆分」→「已入账」）。

### 真机闸复现步骤（blocked，留给能跑真机的一线）
1. 起两颗工程 A/B；开 A → 改 A 一颗 .djs 留脏 → 菜单「重开当前根」→ 选 B 路径 → closeGuard 弹三选一 → 选「保存」→ 换根成功 → 状态栏显示 B 根、UnifiedTree 列 B 文件、A 的 .djs 已存盘但不在树里。
2. 同上但选「取消」→ ⛔ 换根 → 状态栏仍 A 根、脏文档还在。
3. 选一个不存在的根 → 提示「换根失败：…（旧根原样保留，一切照常）」→ 状态栏仍 A 根。

## 8. 风险与未决

- **dockview 格路径失效**：换根后旧格的 `.djs` 路径在新根下未必存在 → 必须清布局（不能假装保留）。
- **沙盒状态**：沙盒存 webview localStorage（`#sb` 路径）→ 跨根无意义 → 必须 remount。
- **编译留档**：`.vv/logs/*` 跨根共享 → ⛔ 失效（旧档仍可读，新根编译会追加）。
- **Rust 侧 protocol.rs 在途**：本设计落地需改 protocol.rs（加 `swap_project_root` RPC）——确认无并行冲突再开工。
