#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod agent;
mod agent_config;
// Agent 地基线·批②第二块：checkpoint 的 git 影子面（⛔ 碰用户 HEAD/index——全走 plumbing）
mod agent_checkpoint;
// Agent 地基线（批①）：opencode 后端的 sidecar 长驻管理面（⛔ 进 agent.rs——那里是「每轮一进程」模型）
mod agent_oc;
mod approval;
mod audit;
// R502 A1：画布回执等待表（sim.* 六颗的回程路——register/deliver/wait，5000ms 帽 TOOL_TIMEOUT）。
mod canvas_ack;
mod gates;
mod mcpserver;
mod partial_write;
mod protocol;
mod rollback;
// 批次 C1：工程内全文搜索（`searchInProject` 臂的实现体——走树/匹配/预算帽全在那颗文件）。
mod search;
mod snapshots;
// P5-7：进程收尾共用件（Job Object 一颗主人——agent_oc 与 term 同吃）。
mod process;
// P5-7：集成终端宿主侧（手搓 ConPTY over windows-sys，零新 crate；默认关＝terminal.enabled 闸）。
mod term;
// #13 P3-e：user.* 自建工具机制的桌面镜像（rquickjs 沙箱＋.vv/tools 落盘；成对夹具＝shared/userToolsFixtures.json）。
mod user_tools;

use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{
    atomic::{AtomicU64, AtomicUsize, Ordering},
    Mutex,
};
// R371／#202：watch 事件链（notify 7——Cargo.toml 有选型 why；EventKind/RecursiveMode 进
// 过滤 helper 与 watch 装点，Watcher trait 是 .watch 方法的家）。
use notify::{EventKind, RecursiveMode, Watcher};
// Emitter＝R371 watcher 收账线程 emit `fsChanged` 那颗 trait（本档此前没有 emit 面——protocol.rs 自带）。
use tauri::{Emitter, Manager};
use tauri_plugin_dialog::{DialogExt, MessageDialogKind};

static PROJECT_LAUNCHES: AtomicUsize = AtomicUsize::new(0);

struct ProjectLaunch(tauri::AppHandle);

impl ProjectLaunch {
    fn new(app: tauri::AppHandle) -> Self {
        PROJECT_LAUNCHES.fetch_add(1, Ordering::SeqCst);
        Self(app)
    }
}

impl Drop for ProjectLaunch {
    fn drop(&mut self) {
        if PROJECT_LAUNCHES.fetch_sub(1, Ordering::SeqCst) == 1
            && cfg!(debug_assertions)
            && self.0.webview_windows().is_empty()
        {
            self.0.exit(0);
        }
    }
}

struct AppState {
    /// §6-B 起进程内**可变**：`swap_root_core` 原子切换（要么整体成功要么旧根原样，⛔ 半切换）。
    /// 读侧（protocol.rs `project_root`）每枪现锁现读＝换根后天然服务新根。
    project_dir: Mutex<PathBuf>,
    /// §6-B 换根代数：swap 每次尝试 +1，失败回滚再 +1——下游句柄带代数比对＝旧句柄失效
    /// （protocol.rs 各臂的比对接线随 protocol.rs 批次接，本批先落代数本体）。
    project_generation: AtomicU64,
    /// §6-B：工程 watcher 的持有点。换根＝take()+drop 停旧（sender 随 watcher 收＝收账线程自然
    /// 收工，⛔ 另起停止旗标）→ spawn 新根一颗。setup 与 swap 共用同一颗 spawn_project_watcher。
    project_watcher: Mutex<Option<ProjectWatcher>>,
    /// 桌面壳单窗口：此刻由 `doc.html` 编辑的那份文档的根相对名（`/` 分隔）。
    /// `openDoc`/`newDoc` 写它，`{vvh:'doc',op:'edit'}` 靠它才知道该落到哪颗文件——
    /// ⛔ 让"编辑"这条线没有主人（R161 的坏形状：doc 信封被当成未知 RPC 丢掉，改完即丢）。
    open_doc: Mutex<Option<String>>,
    /// 当前正文版本：开档/外部编辑时前进，普通自动保存不前进（同版 commit 仍可连续落盘）。
    doc_revision: AtomicU64,
    /// 开档、自动保存与 agent 编辑/撤销共用一把写锁，版本校验与落盘之间没有换档窗口。
    doc_write: Mutex<()>,
    /// 当前文档最近一次交给画布/落盘的正文指纹；旁路改写盘上字节时据此刷新并废掉旧版本。
    doc_disk_hash: Mutex<Option<(String, String)>>,
    /// R212·§4#2 收尾（一键开目录）：最近一次**人面**导出的落点（绝对路径，写盘成功那一刻记）。
    /// 只有 `save_export_ui_at` 这张人面写它；`reveal_last_export_at` 读它——桥上⛔ 收路径，
    /// 那道「只许开工程根以内」的闸因此收成更强的一颗：根本没有路径可收（工程外挑的落点也认，
    /// R211 起下落是用户自己选的）。agent 面 `save_export` ⛔ 写：两壳同尺——
    /// 按钮只长在导出成功的告示条上，agent 的导出没有那条告示条。
    last_export: Mutex<Option<PathBuf>>,
}

fn project_command(executable: &Path, root: &Path) -> Command {
    let mut command = Command::new(executable);
    command.current_dir(root);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000); // CREATE_NO_WINDOW：调试版也不额外弹控制台。
    }
    command
}

/// 拿到一颗要开的工程目录之后的全部副作用：spawn 新进程・记住"上次工程"・挂 child 等待线程。
/// 菜单那颗 `open_project`（挑完目录）与首页那颗 `vvh_open_project`（按钮直开）共用这半段——
/// 两处各写一遍＝"记住上次工程"那一半迟早只在一头修（R355／#202 抽的主人）。
fn spawn_project(
    window: &tauri::WebviewWindow,
    opened: PathBuf,
    launch: ProjectLaunch,
) -> Result<(), String> {
    let executable = std::env::current_exe().map_err(|e| e.to_string())?;
    // 文档、审批与 MCP 桥持有本进程的根；新工程不能改写这份归属。
    let mut child = project_command(&executable, &opened)
        .spawn()
        .map_err(|e| e.to_string())?;
    // R200／#157＋R357／#202：单值（boot 恢复）与清单（首页「最近工程」）各落各的档。
    // 写不成⛔ 悄悄吞（发版形态下 stderr 没读者）：这一窗照开，但那句话得当面说——用户该知道"下次不会记得"。
    let forgot = match window.app_handle().path().app_config_dir() {
        Ok(dir) => save_last_project(&dir, &opened)
            .err()
            .or_else(|| push_recent_project(&dir, &opened).err()),
        Err(e) => Some(e.to_string()),
    };
    if let Some(error) = forgot {
        window
            .dialog()
            .message(format!(
                "这次已经打开，但下次启动不会记得这颗目录：\n{error}"
            ))
            .parent(window)
            .title("记住上次工程没成功")
            .kind(MessageDialogKind::Warning)
            .show(|_| {});
    }
    std::thread::spawn(move || {
        if let Err(e) = child.wait() {
            eprintln!("[vv-host] project process: {e}");
        }
        drop(launch);
    });
    Ok(())
}

/// 首页「打开工程文件夹…」按钮的桌面通道（R355／#202）：`root` 缺席＝弹原生选目录框（与菜单同路）；
/// `root` 在场＝跳过对话框直接开那颗（「在新窗口打开当前工程目录」那颗按钮——VS Code 的
/// 「以文件夹打开项目」理念在首页的入口）。⚠ 这颗是 Tauri command 而⛔ 第 23 颗 RPC：
/// 名册（vvh_request 的 method 表）是两壳镜像的对账锁，桌面壳本地窗操作走 command 面
/// ⛔ 进那张名册（同 `vvh_request` 本身：command 面 vs RPC 面）。
/// N9 裁量注（R666f 更新）：这颗仍保持同步 command——主线程驻留仅毫秒级（current_exe＋CreateProcess 立回＋
/// 1-2 份小配置档写盘；重活（child.wait、挑目录回调）全在旁线程）。R666f（开窗簇 D-h）改了错路面：
/// `root` 在场那一臂的原生错误框撤了，错走 Err 回执——调用正主（openWindowDecision.spawnNewWindow）
/// 本就 await＋catch 折 openError 上屏，旧形框弹完还静默回 void＝那头照常念「已在新窗口打开」＝双脸谎报。
/// `root` 缺席那一臂（菜单/旧构建回退）仍委托 open_project 的原生框——那条腿 TS 拿不到具体目录，框就是它的回执。
#[tauri::command]
fn vvh_open_project(window: tauri::WebviewWindow, root: Option<String>) -> Result<(), String> {
    let Some(dir) = root else {
        open_project(window);
        return Ok(());
    };
    let path = PathBuf::from(&dir);
    if !path.is_dir() {
        return Err(format!("那颗目录不在盘上，没法开：\n{dir}"));
    }
    let launch = ProjectLaunch::new(window.app_handle().clone());
    spawn_project(&window, path, launch)
        .map_err(|error| format!("工程未能打开，原窗口不受影响。\n{error}"))
}

/// R666b（D3・IDE 基线轻罪「无新窗口命令」的正主腿）：VS Code `New Window`＝**净态**空窗——
/// 不是双击开机（那会恢复上次工程），也不是带当前工程（那是 `project.reopen`）。旗形＝
/// `VV_STARTUP_BLANK` 环境变量（⛔ argv——`project_command` 的在案纪律是⛔ 透传参数面，env
/// 是既有通道同款）；新进程 setup 见旗即跳过 LastProject 恢复，落 `NoProjectChosen` 净态脸。
/// cwd 钉在 exe_dir＝「双击等价」（⛔ 继承本进程 cwd——那会被 `resolve_startup_root` 误判成
/// LaunchedWith，把**本窗工程**的目录当显式根塞给新窗＝带工程的假净窗）。⛔ 记 last/recent：
/// 新窗还没选任何工程，动账＝谎记账本。
#[tauri::command]
fn vvh_new_window() -> Result<(), String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let home = exe.parent().ok_or("exe 没有父目录，起不了新窗")?;
    let mut command = project_command(&exe, home);
    let _ = command.env("VV_STARTUP_BLANK", "1");
    command.spawn().map_err(|e| format!("新窗口起不来：{e}"))?;
    Ok(())
}

/// R359／#202：自绘标题栏的窗口控制通道（decorations off 后系统框摘了，最小化/最大化/关闭
/// 三颗得有主人）。⚠ command 面（同 `vvh_open_project` 那颗判）⛔ 进 vvh_request 的 RPC 名册。
#[tauri::command]
fn vvh_window_control(
    window: tauri::WebviewWindow,
    op: String,
    width: Option<f64>,
    height: Option<f64>,
) -> Result<(), String> {
    match op.as_str() {
        "minimize" => window.minimize().map_err(|e| e.to_string()),
        "maximize" => {
            if window.is_maximized().unwrap_or(false) {
                window.unmaximize().map_err(|e| e.to_string())
            } else {
                window.maximize().map_err(|e| e.to_string())
            }
        }
        "close" => window.close().map_err(|e| e.to_string()),
        // Browser.setWindowBounds 在 WebView2 只改视口，真窗尺寸必须走原生窗主人。
        "resize" => {
            let (Some(width), Some(height)) = (width, height) else {
                return Err("resize 需要 width 与 height".to_string());
            };
            if !width.is_finite() || !height.is_finite() || width <= 0.0 || height <= 0.0 {
                return Err("resize 尺寸必须是正数".to_string());
            }
            window
                .set_size(tauri::LogicalSize::new(width, height))
                .map_err(|e| e.to_string())
        }
        // P5-6（前端线点单）：真全屏——Zen 布局那侧此前是「隐藏界面元素」的假全屏。toggle 与 maximize 同形；
        // 校验面＝前端线的 ideShell 钉（command 面⛔ 进 RPC 名册的纪律不变；这臂与既有三臂同构）。
        "fullscreen" => {
            if window.is_fullscreen().unwrap_or(false) {
                window.set_fullscreen(false).map_err(|e| e.to_string())
            } else {
                window.set_fullscreen(true).map_err(|e| e.to_string())
            }
        }
        _ => Err(format!("不认的窗口操作：{op}")),
    }
}

fn open_project(window: tauri::WebviewWindow) {
    let root = window
        .state::<AppState>()
        .project_dir
        .lock()
        .unwrap()
        .clone();
    eprintln!("[vv-host] open_project enter: root={}", root.display());
    let launch = ProjectLaunch::new(window.app_handle().clone());
    window
        .dialog()
        .file()
        // R336 真机实锤：⛔ set_parent——rfd 0.16.1 的 IFileDialog::Show 在异线程拿跨线程 owner 会永挂
        // （框不开・回调不来・无报错；真机 WM_COMMAND 触发后探针只到 enter、框不出，摘掉即开）。
        .set_directory(root)
        .set_title("在新窗口打开工程")
        .pick_folder(move |selected| {
            eprintln!(
                "[vv-host] open_project pick callback: selected={}",
                selected.is_some()
            );
            let Some(selected) = selected else {
                drop(launch);
                return;
            };
            let result = (|| -> Result<PathBuf, String> {
                selected.into_path().map_err(|e| e.to_string())
            })();
            match result {
                Ok(opened) => {
                    if let Err(error) = spawn_project(&window, opened, launch) {
                        window
                            .dialog()
                            .message(format!("工程未能打开，原窗口不受影响。\n{error}"))
                            .parent(&window)
                            .title("打开工程失败")
                            .kind(MessageDialogKind::Error)
                            .show(|_| {});
                    }
                }
                Err(error) => {
                    drop(launch);
                    window
                        .dialog()
                        .message(format!("工程未能打开，原窗口不受影响。\n{error}"))
                        .parent(&window)
                        .title("打开工程失败")
                        .kind(MessageDialogKind::Error)
                        .show(|_| {});
                }
            }
        });
}

/// 上次挑过的那颗工程落在**配置文件**里（⛔ 新依赖・⛔ 注册表・⛔ 环境变量：换机器不用搬东西，
/// 删掉那颗档就干净）。一颗档一个键——将来要加"最近几颗"再长，⛔ 现在替它编形状。
fn last_project_file(config_dir: &Path) -> PathBuf {
    config_dir.join("last-project.json")
}

// ── R666c（D-n）：窗几何 per-project 账（替 tauri-plugin-window-state 的全局单档）──
//
// 分档主人＝生效工程根（换根后关窗＝落**新根**档——账随工程走，同前端 layoutKeyFor 的分档纪律）；
// 没选工程（noProjectChosen・D5 谱）＝ `'none'` 档。键走 FNV-1a 十六进制（⛔ 路径字符直进档名——
// 非法字符/大小写漂移/超长都咬人）。物理像素记账（⛔ scale_factor 换算账混进盘上）。
// 恢复两道守卫：① maximized/fullscreen 在 size/pos **之后**补旗（先摆正形再上旗）；
// ② 落点不在任何在连显示器内＝只丢位置保尺寸（副屏/投影拔掉后窗永隐＝够不着的痛，实测族常客）。
// 已知让位（照实记）：maximized 态下 OS 报的是撑满后的几何——un-maximize 的还原尺寸交回窗口管理器，
// 比 VS Code 的 restored-bounds 账低一档；轻罪面先咬合主案（跨工程串尺寸），细账挂观察。

fn window_state_key(root: Option<&Path>) -> String {
    let Some(p) = root else {
        return "none".to_string();
    };
    let s = p.to_string_lossy().to_lowercase();
    let mut h: u64 = 0xcbf29ce484222325;
    for b in s.as_bytes() {
        h = (h ^ (*b as u64)).wrapping_mul(0x100000001b3);
    }
    format!("{h:016x}")
}

fn window_state_file(config_dir: &Path, key: &str) -> PathBuf {
    config_dir.join(format!("window-state-{key}.json"))
}

/// 关窗落账（形状同 `save_last_project`：建目录失败/写失败都回 Err——调用方 eprintln，⛔ 拦关窗）。
fn save_window_state(config_dir: &Path, key: &str, window: &tauri::Window) -> Result<(), String> {
    std::fs::create_dir_all(config_dir).map_err(|e| format!("建配置目录失败：{e}"))?;
    let (Ok(pos), Ok(size)) = (window.outer_position(), window.inner_size()) else {
        return Err("窗几何读数没拿到".to_string());
    };
    let body = serde_json::json!({
        "x": pos.x, "y": pos.y, "width": size.width, "height": size.height,
        "maximized": window.is_maximized().unwrap_or(false),
        "fullscreen": window.is_fullscreen().unwrap_or(false),
    })
    .to_string();
    std::fs::write(window_state_file(config_dir, key), body)
        .map_err(|e| format!("写窗账档失败：{e}"))
}

/// 开机铺账：档不在/读崩/缺键＝不摆（初始形归 tauri.conf）。全程 best-effort（⛔ 拦启动）。
fn restore_window_geometry(window: &tauri::WebviewWindow, config_dir: &Path, key: &str) {
    let Ok(raw) = std::fs::read_to_string(window_state_file(config_dir, key)) else {
        return;
    };
    let Ok(v) = serde_json::from_str::<serde_json::Value>(&raw) else {
        return;
    };
    let (Some(x), Some(y)) = (v["x"].as_i64(), v["y"].as_i64()) else {
        return;
    };
    let (Some(w), Some(h)) = (v["width"].as_u64(), v["height"].as_u64()) else {
        return;
    };
    let _ = window.set_size(tauri::PhysicalSize::new(w as u32, h as u32));
    // 守卫②：账上落点要落得进某块在连屏（留 40px 头缘带可抓——全负也认＝贴边）。
    let on_screen = window
        .available_monitors()
        .map(|ms| {
            ms.iter().any(|m| {
                let (mx, my) = (i64::from(m.position().x), i64::from(m.position().y));
                let (mw, mh) = (i64::from(m.size().width), i64::from(m.size().height));
                x >= mx - 40 && x <= mx + mw - 40 && y >= my - 40 && y <= my + mh - 40
            })
        })
        .unwrap_or(false);
    if on_screen {
        let _ = window.set_position(tauri::PhysicalPosition::new(x as i32, y as i32));
    }
    if v["fullscreen"].as_bool().unwrap_or(false) {
        let _ = window.set_fullscreen(true);
    }
    if v["maximized"].as_bool().unwrap_or(false) {
        // tauri 2.12 API 正形＝maximize()（官方 window-state 插件同款——set_maximized 不在场）。
        let _ = window.maximize();
    }
}

fn save_last_project(config_dir: &Path, root: &Path) -> Result<(), String> {
    std::fs::create_dir_all(config_dir).map_err(|e| format!("建配置目录失败：{e}"))?;
    let body = serde_json::json!({ "projectDir": root.to_string_lossy() }).to_string();
    std::fs::write(last_project_file(config_dir), body)
        .map_err(|e| format!("写那颗配置档失败：{e}"))
}

/// 读不到／读成半截／那颗目录已经不在盘上——一律 `None`＝当作没记住（⛔ 拿一颗消失的工程启动）。
fn load_last_project(config_dir: &Path) -> Option<PathBuf> {
    let raw = std::fs::read_to_string(last_project_file(config_dir)).ok()?;
    let parsed: serde_json::Value = serde_json::from_str(&raw).ok()?;
    let saved = parsed.get("projectDir")?.as_str()?;
    if saved.is_empty() {
        return None;
    }
    let path = PathBuf::from(saved);
    path.is_dir().then_some(path)
}

/// R357／#202：最近工程清单的帽——环形 10 颗（VS Code「最近打开」同量级；再多＝没人翻的尾巴）。
const RECENT_PROJECTS_CAP: usize = 10;

/// R357／#202：最近工程清单落**另一颗档**（`recent-projects.json`）——与 `last-project.json` 分档：
/// 那颗是 boot 恢复用的单值（R200 钉死的形态），这颗是清单；⛔ 混写一份（boot 那半逻辑零动＝老口径原样）。
fn recent_projects_file(config_dir: &Path) -> PathBuf {
    config_dir.join("recent-projects.json")
}

/// 读最近工程清单：读不到／读成半截＝空清单（首页那区就不画——⛔ 拿编的清单冒充历史）；
/// 盘上已消失的颗当场滤掉（清单说的每颗都得真开得出来）。
fn load_recent_projects(config_dir: &Path) -> Vec<String> {
    let raw = std::fs::read_to_string(recent_projects_file(config_dir))
        .unwrap_or_else(|_| "{ \"projects\": [] }".to_string());
    let parsed: serde_json::Value =
        serde_json::from_str(&raw).unwrap_or(serde_json::json!({ "projects": [] }));
    parsed
        .get("projects")
        .and_then(|v| v.as_array())
        .map(|a| {
            a.iter()
                .filter_map(|x| x.as_str().map(|s| s.to_string()))
                .filter(|p| PathBuf::from(p).is_dir())
                .collect()
        })
        .unwrap_or_default()
}

/// 推入一颗：去重提到最前、越界裁到帽；写失败交回 Err（调用方决定说不说）。
fn push_recent_project(config_dir: &Path, root: &Path) -> Result<(), String> {
    std::fs::create_dir_all(config_dir).map_err(|e| format!("建配置目录失败：{e}"))?;
    let mut list = load_recent_projects(config_dir);
    let opened = root.to_string_lossy().to_string();
    list.retain(|p| p != &opened);
    list.insert(0, opened);
    list.truncate(RECENT_PROJECTS_CAP);
    let body = serde_json::json!({ "projects": list }).to_string();
    std::fs::write(recent_projects_file(config_dir), body)
        .map_err(|e| format!("写最近工程档失败：{e}"))
}

/// 首页「最近工程」区的数据通道（R357／#202）——command 面（同 `vvh_open_project` 那颗判：
/// 桌面壳本地窗操作 ⛔ 进 vvh_request 的 RPC 名册）。
#[tauri::command]
fn vvh_recent_projects(app: tauri::AppHandle) -> Vec<String> {
    match app.path().app_config_dir() {
        Ok(dir) => load_recent_projects(&dir),
        Err(_) => Vec::new(),
    }
}

/// 启动根是哪一种下落——界面要跟着说人话，⛔ 让用户自己猜"为什么我看到的是安装目录"。
/// 这颗 once 由 `setup` 在窗口起来之前钉死，`protocol::status_json` 读它（⛔ 再开一颗 RPC 面：
/// 同一颗姿态回包多带两键就够，两壳同键＝§4 老纪律）。
pub(crate) static STARTUP_ROOT_SOURCE: std::sync::Mutex<Option<RootSource>> =
    std::sync::Mutex::new(None);

#[derive(Debug, PartialEq, Eq, Clone, Copy)]
pub enum RootSource {
    /// 启动时就带着一颗明确的目录（`pnpm app`・命令行・新窗 spawn 的 cwd）。
    LaunchedWith,
    /// 双击 `.exe`，用上次挑过的那颗。
    LastProject,
    /// 双击 `.exe` 且什么都没记住：仍是 exe 那颗目录，界面要说"还没选工程"。
    NoProjectChosen,
    /// R666b（D4 随动）：本会话内换根换进来的那颗——**开机判据⛔ 能永久代表现根**：
    /// 旧形 OnceLock 只写开机一次，换根后 status 还在念 lastProject／noProjectChosen＝出处谎。
    SwappedIn,
}

/// 纯函数（两颗路径**由调用方归一化后**交进来，这颗⛔ 碰盘）。
/// 规矩＝**显式给的 cwd 永远优先**：⛔ 让"上次工程"顶掉用户在命令行或新窗里挑的那颗。
pub fn resolve_startup_root(
    cwd: &Path,
    exe_dir: &Path,
    saved: Option<&Path>,
) -> (PathBuf, RootSource) {
    if cwd != exe_dir {
        return (cwd.to_path_buf(), RootSource::LaunchedWith);
    }
    match saved {
        Some(last) => (last.to_path_buf(), RootSource::LastProject),
        None => (cwd.to_path_buf(), RootSource::NoProjectChosen),
    }
}

/// R371／#202 正主修：canonicalize 后剥 `\\?\` verbatim 前缀（Windows 的 canonicalize 交回的
/// 就是 verbatim 形态）。效果＝三处吃 `project_dir` 的读数全部回到**普通路径**：
///   ① 窗口标题（setup 那颗 `set_title`）；
///   ② `status.projectRoot`（protocol.rs::status_json——前端 Home.tsx 的 plainPath 与
///      TitleBar.tsx 的 plain 两处代擦从此冗余；两处已在场，留作防御，后续刀摘）；
///   ③ MCP 管道名（mcpserver::ensure 的根 → `pipe_name_for` 的输入）：verbatim 串进哈希＝
///      桌面壳算的管名与 node 侧（`mcp/mcp-server.cjs::pipeNameFor` 吃普通路径）各算各的——
///      agent 永远连不上桌面桥。这就是前端两处代擦同根的真病灶。
/// `\\?\UNC\server\share` → `\\server\share`（UNC verbatim 同族剥法）。
fn norm(path: &Path) -> PathBuf {
    strip_verbatim(path.canonicalize().unwrap_or_else(|_| path.to_path_buf()))
}

/// 剥 verbatim 前缀的纯半颗（norm 与单测共用一颗主人——⛔ 两处各写一遍）。canonicalize 失败
/// 落回原串的案也过这里：原串若本就带 verbatim（调用方带来的）照样剥；普通路径原样通过。
/// R577 起 `pub(crate)`：agent.rs 的 mcp_server_path 也吃这颗（交进子进程 argv 的路径⛔ verbatim）。
pub(crate) fn strip_verbatim(p: PathBuf) -> PathBuf {
    let s = p.to_string_lossy();
    if let Some(rest) = s.strip_prefix(r"\\?\UNC\") {
        return PathBuf::from(format!(r"\\{rest}"));
    }
    if let Some(rest) = s.strip_prefix(r"\\?\") {
        return PathBuf::from(rest);
    }
    p
}

fn exe_dir_of_this_process() -> PathBuf {
    std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(|d| d.to_path_buf()))
        .unwrap_or_else(|| PathBuf::from("."))
}

/// R1037：`pnpm app`（tauri dev）把 cargo 的工作目录切到 `src-tauri`，进程拿到的 cwd
/// 不是用户敲命令的仓库根，而是 `src-tauri`——启动根于是变成 Rust 源码目录（文件树/状态栏
/// 都念 src-tauri，欢迎页也不按仓库工程走）。dev 构建里只对这一种形状回退父目录；
/// 发布态双击 exe（cwd=exe 目录）与显式 `--project` 不受影响。
fn normalize_launch_cwd(cwd: PathBuf) -> PathBuf {
    #[cfg(debug_assertions)]
    {
        if cwd.file_name().and_then(|s| s.to_str()) == Some("src-tauri")
            && cwd.join("tauri.conf.json").is_file()
        {
            if let Some(parent) = cwd.parent() {
                if parent.join("package.json").is_file() {
                    return parent.to_path_buf();
                }
            }
        }
    }
    cwd
}

// ── R371／#202：工程文件 watch 事件链（外部改盘 → 壳自动刷新——审查 P1-3「清单无 watcher」正主）──
//
// 选型·防抖：二选一里选**手写 mpsc＋时间窗线程**，⛔ notify-debouncer-mini/full——
//   ① 需求语义是把一堆事件**重整成一句**「工程变了」（连串保存/构建只发一发）；debouncer 族
//      防的是**按路径**的抖（每颗路径各一个窗），20 颗文件连写照样回 20 发，还得再叠一层合并
//      ——两层不如一层；
//   ② .vv/.git 过滤必须在进窗**之前**（自家写 .vv 若进窗＝窗被自家续着＋自触发死循环；
//      debouncer 的过滤钩子跑在它内部线程，时序不可控）；
//   ③ 少拉一整族依赖（Cargo.toml 同款判）。
// 窗形＝**固定尾窗**（首事件开窗，窗内事件只并账，到点发一发）：⛔ 滑窗（每事件续期）——
//   构建器连写 30s＝永远续窗＝饿死不发。窗宽 400ms（任务契约 300–500ms，单测钉在域内）。
// 线程形状：notify 回调线程 → mpsc → 本函数起的收账线程（合并窗＋emit）。emit 的线程安全性
//   不是口头记忆：protocol.rs vvh_request 顶上那颗 why 明写「Mutex 状态、fs、emit 全是线程
//   安全件」（命令本体 async＝非主线程），mcpserver 的管道连接线程（TauriHost 持 AppHandle）
//   早就从非主线程 emit——同一先例。
// ⛔ 本线程只读事件＋emit：任何写盘动作（哪怕记账）都是自触发死循环的种子。
const FS_MERGE_WINDOW: std::time::Duration = std::time::Duration::from_millis(400);

/// 过滤①：路径在 .vv/（自家账目目录——自写自触发的死循环正主）、.git/ 之下，或
/// target/・node_modules/・dist/（构建产物/依赖——cargo/pnpm 搅动＝fsChanged 风暴）之内。
/// 按**路径段**相等判（⛔ 前缀 indexOf：`.gitignore`/`.vvc` 那些合法文件⛔ 陪葬）。
fn watched_path_is_noise(p: &Path) -> bool {
    // R394：降噪扩到构建产物/依赖目录（target/node_modules/dist——cargo/pnpm 搅动＝fsChanged 风暴
    // ⇒ reload 洪流＝右键/拖拽「点了没反应」的体感来源，审计账实测每秒 3-4 行连发）。
    // 与统一树「列示全量」分治：列示不排除（用户明令），**事件**降噪＝VS Code watcherExclude 同款。
    p.ancestors().any(|a| {
        let name = a.file_name().and_then(|n| n.to_str()).unwrap_or("");
        // 显式名册（⛔ is_excluded_dir_name——那颗把一切点前缀算排除，会误伤 .vscode/settings.json
        // 的配置重载与 .gitignore 这类真用户档）：.vv/.git 两颗账目/元数据目录＋构建产物/依赖三颗。
        matches!(
            name.to_ascii_lowercase().as_str(),
            ".vv" | ".git" | "node_modules" | "dist" | "target"
        )
    })
}

/// N1 谓词：这颗路径是不是绑定表本体（`.verilogviz.json`）——大小写不区＝噪声过滤同款口径。
fn is_table_overlay_path(p: &Path) -> bool {
    p.file_name()
        .and_then(|n| n.to_str())
        .map(|n| n.eq_ignore_ascii_case(".verilogviz.json"))
        .unwrap_or(false)
}

/// 一发事件的双分诊（N1）：`(通用工程变更, 摸没摸表)`。relevant 语义与旧 inline 逐字同源
/// （写族 ∧ 至少一颗非噪声路径）；table 只在 relevant 内数（噪声目录里的表⛔ 惊动任何腿）。
fn watch_event_flags(event: &notify::Event) -> (bool, bool) {
    if !watched_event_is_change(&event.kind) {
        return (false, false);
    }
    let mut has_clean = false;
    let mut has_table = false;
    for p in &event.paths {
        if watched_path_is_noise(p) {
            continue;
        }
        has_clean = true;
        if is_table_overlay_path(p) {
            has_table = true;
        }
    }
    (has_clean, has_table)
}

/// 过滤②：只认写族事件（Create/Modify/Remove）。Access（读）在某些后端（inotify/PollWatcher）
/// 会真发——「读→刷新→再读」的死循环要从事件族上掐死（Windows 的 ReadDirectoryChangesW 本就
/// 不报读，这颗是跨平台防御；读清单/读文档⇒fsChanged⇒再读的那种环就断在这）。
fn watched_event_is_change(kind: &EventKind) -> bool {
    matches!(
        kind,
        EventKind::Create(_) | EventKind::Modify(_) | EventKind::Remove(_)
    )
}

/// 合并窗的纯芯（`now` 由调用方注入——单测⏱ 免真睡；真实收账循环喂 Instant::now()）。
/// 首事件开窗；窗内事件只并账（open 返回 false）；到点关窗放行那一发。
struct MergeWindow {
    opened_at: Option<std::time::Instant>,
}

impl MergeWindow {
    /// 首事件开窗＝true（调用方随即进等待循环）；窗已开＝false（窗内事件只并账）。
    fn open(&mut self, now: std::time::Instant) -> bool {
        if self.opened_at.is_some() {
            return false;
        }
        self.opened_at = Some(now);
        true
    }
    /// 窗到点＝true 并清台（放行那一发）；未到点＝false（台还开着，事件继续并账）。
    fn closed(&mut self, now: std::time::Instant) -> bool {
        match self.opened_at {
            Some(t) if now >= t + FS_MERGE_WINDOW => {
                self.opened_at = None;
                true
            }
            _ => false,
        }
    }
    /// 窗还剩多久（收账线程 recv_timeout 用）；没开窗＝零（recv_timeout(0) 立即超时＝死等不了）。
    fn remaining(&self, now: std::time::Instant) -> std::time::Duration {
        match self.opened_at {
            Some(t) => (t + FS_MERGE_WINDOW).saturating_duration_since(now),
            None => std::time::Duration::ZERO,
        }
    }
    /// 强制关窗（通道断/到点收尾用——台不干净＝下一发永远开不了窗）。
    fn close(&mut self) {
        self.opened_at = None;
    }
}

/// E11（19 号档·fs 事件链批）：收账循环本体（从 spawn_project_watcher 的线程体抽出来——
/// rx 面用具体 mpsc 通道，单测手搓同款通道直喂 Err 支〔生产通道只在 notify 回调里有人发〕）。
/// Err 不只是「这一发读错」：notify 的 Windows 后端 ReadDirectoryChangesW **缓冲溢出**就走
/// Err（＝「事件已丢」的真实报法）——旧形只 eprintln，丢失批次没有任何 fsChanged 出门，
/// 清单/符号索引/搜索全停在旧盘面还装新鲜。修法＝Err 也走事件同一条窗合并与收尾路：
/// 丢的事件内容未知 ⇒ 通用腿必发（relevant 真）、表腿保守按摸过算（折叠视图多刷一发
/// 白刷，⛔ 漏发）；误报无害（消费者语义本就是「工程变了→重读」）。
fn run_watch_loop(
    rx: std::sync::mpsc::Receiver<Result<notify::Event, notify::Error>>,
    on_change: impl Fn(),
    on_table: impl Fn(),
) {
    let mut window = MergeWindow { opened_at: None };
    let mut table_hit = false; // N1：窗内攒"摸过表"，到点随通用拍之后另腿一发
    loop {
        match rx.recv() {
            Ok(Ok(event)) => {
                // N1：一发三判——写族、非噪声、是否摸表。通用「工程变了」形状逐字不动；表拍只是多记一比特。
                let (relevant, is_table) = watch_event_flags(&event);
                if !relevant {
                    continue;
                }
                table_hit |= is_table;
            }
            Ok(Err(e)) => {
                // E11 修点：Err＝「可能丢了变更」（溢出/后端报错）——按一发工程变更走同一条
                // 窗合并路（⛔ 只打日志吞掉——丢失批次＝前端停旧态的正主）。table_hit 保守
                // 抬起：丢的事件摸没摸表不知道，宁多刷一发 bindingsChanged ⛔ 漏表拍。
                eprintln!("[vv-host] watch 事件读错（可能丢了变更——按一发工程变更处理）: {e}");
                table_hit = true;
            }
            Err(_) => return, // sender 掉了＝watcher 没了（换根 stop 正走这条）：收工
        }
        if !window.open(std::time::Instant::now()) {
            continue;
        }
        // 开了新窗：等到点（窗内事件只并账——连串保存/构建只发一发）；到点发一发。
        loop {
            let now = std::time::Instant::now();
            if window.closed(now) {
                break;
            }
            match rx.recv_timeout(window.remaining(now)) {
                Ok(Ok(ev)) => {
                    // N1：窗内后续事件不再囫囵吞——别的档照常并账，摸表的照攒。
                    if watched_event_is_change(&ev.kind) {
                        table_hit |= ev
                            .paths
                            .iter()
                            .any(|p| !watched_path_is_noise(p) && is_table_overlay_path(p));
                    }
                }
                // E11 同病同修：窗内 Err＝窗里也可能丢了事件——table_hit 保守抬起（内容未知）。
                Ok(Err(_)) => table_hit = true,
                Err(_) => {
                    window.close();
                    break;
                } // 到点/通道断——收尾关窗
            }
        }
        on_change();
        // N1 的专推腿：只在窗内真摸过表（或丢了不知内容的批次）时才响（⛔ 每拍都发＝给没改表的工程白刷折叠视图）。
        if table_hit {
            table_hit = false;
            on_table();
        }
    }
}

/// §6-B：工程 watcher 的拥有权壳（watcher 本体＋收账线程）。**drop 这颗＝stop**：
/// notify watcher 一收，回调里的 sender 随之 drop＝收账线程 `rx.recv()` 出错收工——
/// ⛔ 另起停止旗标/停止通道（第二颗说明书迟早只在一头修）。
struct ProjectWatcher {
    _watcher: notify::RecommendedWatcher,
    /// 收账线程句柄——**只在测试里读**（生产侧 drop＝随结构体收工，无需显式 join）。
    /// `#[cfg(test)]` 钉死"测试用"边界：⛔ 接线到生产（那是另一颗设计），也⛔ 删除（测试证人靠这颗）。
    #[cfg(test)]
    thread: std::thread::JoinHandle<()>,
}

impl ProjectWatcher {
    /// 收账线程还活着＝监视还在（换根回滚「旧 watcher 重起成功」的断言点）。
    #[cfg(test)]
    fn is_alive(&self) -> bool {
        !self.thread.is_finished()
    }
}

/// 起工程文件 watcher：递归整棵工程；事件重整为一句「工程变了」→ 调 `on_change`
/// （生产接线＝emit `{vvh:'push',op:'fsChanged'}`，与 push_desktop_op 的 configChanged
/// 同通道同形——前端照 R367 面板/doc 通道的过滤形状接；单测注空哨免 AppHandle）。
/// 起不来/挂不上＝Err（换根那一枪要据此回滚——文件服务不能失去自动刷新还冒充成功）；
/// setup 那枪照旧宽容（eprintln＋自动刷新缺席，其余功能不受影响）。
/// watcher 必须活着监视才有效——拥有权随 ProjectWatcher 交回调用方（AppState.project_watcher）。
/// N1（卷八十 第五掘）：表拍另腿——事件路径里命中 `.verilogviz.json`（绑定表本体）时，
/// 除通用 `on_change` 那一发外另点 `on_table`（生产接线＝emit bindingsChanged）：doc 窗折叠视图
/// 只认专推拍不认通用拍，手编表保存缺这条腿＝"改得动看不见"（卷七十三 N1 的病）。
fn spawn_project_watcher(
    root: PathBuf,
    on_change: impl Fn() + Send + 'static,
    on_table: impl Fn() + Send + 'static,
) -> Result<ProjectWatcher, String> {
    let (tx, rx) = std::sync::mpsc::channel::<Result<notify::Event, notify::Error>>();
    let mut watcher =
        notify::recommended_watcher(move |res: Result<notify::Event, notify::Error>| {
            let _ = tx.send(res);
        })
        .map_err(|e| format!("recommended_watcher 起不来: {e}"))?;
    watcher
        .watch(&root, RecursiveMode::Recursive)
        .map_err(|e| format!("watch 挂不上 {}: {e}", root.display()))?;
    let _thread = std::thread::spawn(move || {
        run_watch_loop(rx, on_change, on_table);
    });
    Ok(ProjectWatcher {
        _watcher: watcher,
        #[cfg(test)]
        thread: _thread,
    })
}

/// 工程 watcher 的“当前 .djs 外部改写”一拍：先照旧广播 fsChanged，再让宿主对账当前文档。
/// 没有这一拍时，watcher 只发 fsChanged（前端只刷树），doc revert 只在某些 RPC 后才补算——
/// 外部改写 .djs 在用户下一次操作前完全看不见（真窗复验：改标签后画布仍持旧值）。
fn refresh_current_doc_on_project_change(app: &tauri::AppHandle) {
    let state = app.state::<AppState>();
    protocol::refresh_current_doc_if_changed(app, &state);
}

// ── §6-B：同进程内换根（「在本窗口打开」的真能力）────────────────────────────────
// 设计：docs/archive/RUST_ROOT_SWAP_DESIGN_2026-11-04.md（R666a 起 §2 的「非空校验」已撤——
// 理由见 validate_new_root 头注；本行注释曾指 docs/ 旧路径＝账漂移，一并收）。原子性＝**要么整体成功，要么旧根原样**
// （⛔ 半切换：新根已设但 watcher/缓存还指旧根）。失败全走「代数再 +1＋保留旧根」。

/// 换根成功那一枪的交回件（command 壳据此推 root-swapped／换标题／回包）。
#[derive(Debug)]
struct RootSwapOutcome {
    old_root: PathBuf,
    new_root: PathBuf,
    generation: u64,
    /// 「记住上次工程」写不成不致命（同 spawn_project 的 R200 口径）——但不当面说＝悄悄吞。
    warning: Option<String>,
}

/// 新根校验（R666a 改 §2 原文）：**在盘、是目录、可列**三判封顶——原第三闸「非空」（要顶层
/// 至少一颗 .vv/.vscode/.v/.djs）**整颗撤销**。撤的账（用户 2026-12-02 问责「新建空目录被拒，
/// 你先去了解一下什么是 IDE」·IDE 基线全表审 R666 定罪 D1/D-j/D-k）：
///  ① IDE 语义＝文件夹即容器，打开任意目录（含空）是无条件主线流——「建空目录→打开→初始化/
///     新建」是工作流第一公民，拿「先有工程内容」当开门前提＝容器与内容本末倒置；
///  ② 双标：同目录「新窗口打开」路（spawn_project）从未吃这道闸，只有同窗换根拦——一拒一通；
///  ③ 名册分家：闸只认顶层 `.v/.djs`，产品自己的文件模型正本（shared/projectScan exts=v/sv/vh
///     ＋子目录布局）里，只有 .sv 的工程、.v 全在 src/ 下的标准课设布局都会被误判 root-empty。
/// 空根换入＝合法，空态引导由壳侧兜（换根重置序列补的 welcome 格 Home：初始化 .vv 骨架/新建文件）。
/// 可读探针保留（root-not-readable 的权限腿）：列不了盘的根换过去是死根，该拦还是拦。
/// 拒单小码打头＋可读文案（诚实信封：前端拿小码分支，⛔ 只给一串字——Lingxi 同款）。
fn validate_new_root(root: &Path) -> Result<(), String> {
    if !root.exists() {
        return Err(format!(
            "root-not-readable: 那颗目录不在盘上：{}",
            root.display()
        ));
    }
    if !root.is_dir() {
        return Err(format!(
            "root-not-directory: 那不是一颗目录：{}",
            root.display()
        ));
    }
    std::fs::read_dir(root)
        .map_err(|e| format!("root-not-readable: 目录读不开（权限不足？）：{e}"))?;
    Ok(())
}

/// §6-B 正主（纯芯——spawn_watcher／save_last 由调用方注入，单测免真 notify／免真配置目录）。
/// 顺序（设计 §2 八步）：锁根＋代数+1 → 校验（失败＝零副作用，代数再+1 放走在途旧句柄）→
/// 停旧 watcher → 起新 watcher（起不来＝回滚：旧 watcher 重起、根不写、代数再+1）→
/// 写新根 → 记「上次工程」。设置/recent/.vv/logs 无缓存可失效（每枪现读／跨根共享，设计 §3）。
/// 锁序：`project_dir` → `project_watcher`（全程持根锁＝换根期间文件服务要么旧根要么新根，⛔ 半路）。
fn swap_root_core(
    state: &AppState,
    new_root: &Path,
    spawn_watcher: &dyn Fn(&Path) -> Result<ProjectWatcher, String>,
    save_last: &dyn Fn(&Path) -> Result<(), String>,
) -> Result<RootSwapOutcome, String> {
    let mut root = state.project_dir.lock().unwrap();
    let old_root = root.clone();
    state.project_generation.fetch_add(1, Ordering::SeqCst);
    if let Err(why) = validate_new_root(new_root) {
        // 此刻什么都没动——「写回旧根／重启 watcher」是未发生操作的空转，省掉；只放代数。
        state.project_generation.fetch_add(1, Ordering::SeqCst);
        return Err(why);
    }
    let old_watcher = state.project_watcher.lock().unwrap().take();
    drop(old_watcher); // stop：sender 随 watcher 收＝收账线程收工（ProjectWatcher 注）。
    let new_watcher = match spawn_watcher(new_root) {
        Ok(w) => w,
        Err(e) => {
            // 回滚：旧 watcher 重起。连这也失败＝旧根还在、自动刷新缺席——照实留痕（⛔ 冒充完好）。
            let restarted = spawn_watcher(&old_root);
            if let Err(again) = &restarted {
                eprintln!("[vv-host] 换根回滚：旧 watcher 重起也失败（自动刷新缺席，旧根其余功能不受影响）: {again}");
            }
            *state.project_watcher.lock().unwrap() = restarted.ok();
            state.project_generation.fetch_add(1, Ordering::SeqCst);
            return Err(format!(
                "watcher-failed: 新根 watcher 起不来，已回滚保留旧根：{e}"
            ));
        }
    };
    *state.project_watcher.lock().unwrap() = Some(new_watcher);
    *root = new_root.to_path_buf();
    let generation = state.project_generation.load(Ordering::SeqCst);
    let warning = save_last(new_root)
        .err()
        .map(|e| format!("这次已经换过去了，但下次启动不会记得这颗目录：{e}"));
    Ok(RootSwapOutcome {
        old_root,
        new_root: new_root.to_path_buf(),
        generation,
        warning,
    })
}

/// R455／backlog §6-B 欠账收口：给 TS 一颗「挑目录把路径带回」的选框命令。旧状态：open_project 的
/// 框住宿主异步回调里、TS 查无路径 ⇒「在本窗口打开文件夹」永远走诚实回退新窗——同窗换根
/// （swap_project_root）明明已落地却拿不到原料。blocking 挑跑在 async 命令线程（N9 收口：旧状
/// `#[tauri::command]` 同步＝框开着的那段主线程事件泵停摆——本仓纪律 protocol.rs:75-78「不带
/// async 的命令在主线程执行」，标记口径同 `vvh_request` 那颗 `#[tauri::command(async)]`）。
/// ⛔ set_parent：R336 的 rfd 异线程跨线程 owner 永挂坑（open_project 头注同一句纪律）——
/// blocking_pick_folder 无 parent 直挑（SpawnFx.pick_export 同款：插件 blocking_fn 内部把对话框
/// 派上主线程起线程，本线程只等信道）；取消＝None＝调用方自己摆诚实脸。
#[tauri::command(async)]
fn pick_project_folder(app: tauri::AppHandle) -> Option<String> {
    let root = app.state::<AppState>().project_dir.lock().ok()?.clone();
    app.dialog()
        .file()
        .set_directory(root)
        .set_title("在本窗口打开工程——挑一颗目录")
        .blocking_pick_folder()
        .and_then(|p| p.into_path().ok())
        .map(|p| p.to_string_lossy().to_string())
}

/// §6-B 桌面通道（设计 §4 签名）。⚠ command 面 ⛔ 进 vvh_request 的 RPC 名册——扩展壳无换根能力，
/// 同 `vvh_open_project` 那颗判（设计 §8 原拟落 protocol.rs；按 §4 的 command 形状与仓库
/// command 面先例落 main.rs，protocol.rs 在途零触碰）。诚实信封：Err＝`小码: 文案`，旧根完好。
/// N9 收口：整颗跑 async 命令线程（标记口径同 `vvh_request`／`pick_project_folder`）——换根的重活
/// （canonicalize 校验＋watcher 重起＋mcpserver::ensure〔含 1s 退役 probe〕＋term::close_all＋
/// user_tools 重装）全是线程安全件（fs/Mutex/emit），挪线程零行为差（ensure 的非主线程先例＝
/// protocol.rs async 路 `ensure(cwd)`）。唯一 window 件（set_title）派回主线程做，见 Ok 臂。
#[tauri::command(async)]
fn swap_project_root(
    window: tauri::WebviewWindow,
    app: tauri::AppHandle,
    new_root: String,
) -> Result<serde_json::Value, String> {
    let state = window.state::<AppState>();
    // 归一化（canonicalize＋剥 verbatim）——标题/status/管道名三处吃普通路径，同 setup 那颗 norm。
    let new_root = norm(Path::new(&new_root));
    let config_dir = app.path().app_config_dir().ok();
    let app_for_watcher = app.clone();
    let outcome = swap_root_core(
        &state,
        &new_root,
        &move |root| {
            let app = app_for_watcher.clone();
            spawn_project_watcher(
                root.to_path_buf(),
                move || {
                    let _ = app.emit(
                        "vvh-message",
                        serde_json::json!({ "vvh": "push", "op": "fsChanged" }),
                    );
                    refresh_current_doc_on_project_change(&app);
                },
                {
                    let app2 = app_for_watcher.clone();
                    move || {
                        let _ = app2.emit(
                            "vvh-message",
                            serde_json::json!({ "vvh": "push", "op": "bindingsChanged" }),
                        );
                    }
                },
            )
        },
        &move |root| match &config_dir {
            Some(dir) => save_last_project(dir, root),
            None => Err("app_config_dir 拿不到".to_string()),
        },
    );
    match outcome {
        Ok(done) => {
            // 窗口标题是 Rust 持有的那一半（setup 同款 set_title）——换根即换，⛔ 等前端重拉。
            // 本命令 async＝跑在命令线程池，全函数唯一的 window 件派回主线程做（tauri 标准
            // run_on_main_thread）：主线程只付一次派发开销、泵不停摆；回包形状零变（N9 纯搬家）。
            let title = format!("{} — Verilog Visualizer", done.new_root.display());
            let _ = app.run_on_main_thread(move || {
                let _ = window.set_title(&title);
            });
            // panic 留痕落点根跟工程走（设计 §3 未列此项：.vv/logs 旧档不动，新 panic 记新根）。
            protocol::note_panic_root(&done.new_root);
            // R666b（D4 随动）：出处账跟换根走——旧形开机判据焊死（OnceLock），换根后 status 照念
            // lastProject／noProjectChosen＝出处谎（正主修：本颗根明明是「本会话换进来的」）。
            *STARTUP_ROOT_SOURCE.lock().unwrap() = Some(RootSource::SwappedIn);
            // R499／R498-B：换根＝审计活柄让位——旧根名下 LIVE 柄整颗摘掉（File drop＝OS 放柄），
            // 旧根 .vv/audit 目录从此删得掉（真机证人目录被活柄锁死＝r498 探针五跑实证）；
            // 换回时现开新柄＋链尾现认，链不断。
            audit::drop_root_handles(&done.old_root);
            // R499／R498-B 后半：换根＝旧根的 opencode sidecar 整树让位——真机第二颗
            // 持柄者（杀树 A/B：树押着旧根目录，树死柄放；cwd／fs.watch 两说已排除，
            // 归因详见 46 号档）。「换根后旧 sidecar 必须重建」是既有裁断，ensure 只是
            // 惰性重建（下一轮发话才杀旧）——这里把收树提前到换根当场，同根不作废。
            agent_oc::retire_sidecar_if_root_differs(&done.new_root);
            // 换根＝桥换服务根（2026-11-08 裁断同批）：ensure 幂等键按根——旧根服务环戳醒退役，
            // 新根按三道闸重判（契约关的新工程＝桥不起，CUR 落 None）。
            mcpserver::ensure(done.new_root.clone(), app.clone());
            // #13 P3-e：换根＝user.* 名册换根——旧根的册清掉，按新根装回（坏行逐颗 eprintln）。
            user_tools::clear_registry();
            // P5-7：换根＝终端会话整册收（旧根的 shell 不跟到新根——杀进程在先、ClosePseudoConsole 在后）。
            term::close_all();
            let r = user_tools::load_project_tools(&done.new_root, &mcpserver::desktop_tool_ids());
            for s in r["skipped"].as_array().cloned().unwrap_or_default() {
                eprintln!(
                    "[user.*] 换根装载跳过 {}：{}",
                    s["name"].as_str().unwrap_or("?"),
                    s["why"].as_str().unwrap_or("")
                );
            }
            let _ = app.emit(
                "vvh-message",
                serde_json::json!({
                    "vvh": "push", "op": "fsChanged", "kind": "root-swapped",
                    "old": done.old_root, "new": done.new_root, "generation": done.generation,
                }),
            );
            Ok(serde_json::json!({
                "generation": done.generation,
                "root": done.new_root,
                // 配置出处：get_config 每枪现读新根 .vscode/settings.json（⛔ 缓存），
                // 这颗键只报「有没有项目级档」——出处明细行由前端重拉 getConfig 自问。
                "configProvenance": if done.new_root.join(".vscode").join("settings.json").is_file() { "vscode-settings" } else { "default" },
                "warning": done.warning,
            }))
        }
        Err(why) => {
            let kept = state.project_dir.lock().unwrap().clone();
            let _ = app.emit(
                "vvh-message",
                serde_json::json!({
                    "vvh": "push", "op": "fsChanged", "kind": "root-swap-failed",
                    "why": why, "kept": kept,
                }),
            );
            Err(why)
        }
    }
}

fn main() {
    // panic 兜底·留痕层（任务二）：所有线程的 panic 都落 `.vv/logs/panic-<本地日>.jsonl`＋stderr；
    // RPC 路的信封层兜底在 protocol.rs::rpc_reply 的 catch_unwind（HOST_PANIC）。
    protocol::install_panic_hook();
    let started_at =
        normalize_launch_cwd(std::env::current_dir().unwrap_or_else(|_| PathBuf::from(".")));
    // #13 P3-e：启动装回工程级 user.*（.vv/tools/）——坏行逐颗 eprintln（⛔ 静默吞）；会话级那批随进程生灭。
    {
        let r = user_tools::load_project_tools(&started_at, &mcpserver::desktop_tool_ids());
        for s in r["skipped"].as_array().cloned().unwrap_or_default() {
            eprintln!(
                "[user.*] 装载跳过 {}：{}",
                s["name"].as_str().unwrap_or("?"),
                s["why"].as_str().unwrap_or("")
            );
        }
    }

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        // 任务三：窗口尺寸/位置/最大化态持久化（档落 app_config_dir/.window-state.json，
        // 关窗落盘・建窗还原——1280×800 那份配置从此只是**首次启动**的默认脸）。
        // ⛔ 还原面剔 VISIBLE（测试窗纪律 2026-11-08 第二令——可见性只能由配置说了算）：
        // 上次关窗存的状态 ⛔ 反写本拍可见性。红队零窗＝worktree 本地补丁 visible:false
        // （SECURITY_ATTACK_SUITE §二-B/§三-9 在案）⛔ 进主仓配置——R453 教训：主仓
        // 配置 visible:false＋全仓无人调 show() ⇒ 产品窗建了永隐（pnpm app 零弹窗报障）。
        // R666c（D-n）：tauri-plugin-window_state 摘除——它的账是**全局一颗档**：A 工程调好的
        // 窗尺寸/位置带进 B 工程（VS Code 基线＝窗几何 per-workspace 记忆）。自家账本补位
        // （window_state_key/restore/capture——按生效根分档，与前端 layoutKeyFor 同根同源），
        // 读写缝在 setup 尾（恢复）与 run 回调 CloseRequested（落盘）。
        .manage(AppState {
            project_dir: Mutex::new(started_at.clone()),
            project_generation: AtomicU64::new(0),
            project_watcher: Mutex::new(None),
            open_doc: Mutex::new(None),
            doc_revision: AtomicU64::new(0),
            doc_write: Mutex::new(()),
            doc_disk_hash: Mutex::new(None),
            last_export: Mutex::new(None),
        })
        .setup(move |app| {
            // 启动根＝"这颗进程被怎么叫起来的"那颗判断（R200／#157）：
            // 双击 `.exe` 时 cwd 就是 exe 那颗目录，里面⛔ 用户的工程——用上次挑过的那颗顶上。
            let config_dir = app.path().app_config_dir().ok();
            agent_config::init(config_dir.clone());
            // R666b（D3 消费臂）：`vvh_new_window` 起的净窗见旗即**不**恢复上次工程——VS Code
            // New Window 语义＝空窗（恢复了＝假净窗，且会把上次工程的 dev 账再裸奔一遍）。
            let blank = std::env::var_os("VV_STARTUP_BLANK").is_some();
            let saved = if blank {
                None
            } else {
                config_dir.as_deref().and_then(load_last_project)
            };
            let (root, source) = resolve_startup_root(
                &norm(&started_at),
                &norm(&exe_dir_of_this_process()),
                saved.as_deref(),
            );
            *STARTUP_ROOT_SOURCE.lock().unwrap() = Some(source);
            *app.state::<AppState>().project_dir.lock().unwrap() = root.clone();
            // panic 兜底·留痕层的落点根（§6-B 起 project_dir 进程内可变——换根成功那一枪随之更新，
            // 见 swap_project_root）。
            protocol::note_panic_root(&root);
            // P5-7：终端事件面的 AppHandle 锚（读线程推 term-data 走它）＋换根/退出收口在册。
            term::attach_app_handle(&app.handle());
            // R371／#202：工程文件 watcher（外部改盘 → fsChanged 推送 → 壳自动刷新）。
            // §6-B 起根可变：watcher 持有点落 AppState.project_watcher，换根＝停旧起新
            // （swap_root_core 同这颗 spawn）。setup 这枪起不来照旧宽容（自动刷新缺席，其余照跑）。
            match spawn_project_watcher(
                root.clone(),
                {
                    let app = app.handle().clone();
                    move || {
                        let _ = app.emit(
                            "vvh-message",
                            serde_json::json!({ "vvh": "push", "op": "fsChanged" }),
                        );
                        refresh_current_doc_on_project_change(&app);
                    }
                },
                {
                    let app = app.handle().clone();
                    move || {
                        let _ = app.emit(
                            "vvh-message",
                            serde_json::json!({ "vvh": "push", "op": "bindingsChanged" }),
                        );
                    }
                },
            ) {
                Ok(watcher) => {
                    *app.state::<AppState>().project_watcher.lock().unwrap() = Some(watcher)
                }
                Err(e) => eprintln!(
                    "[vv-host] 工程 watcher 起不来（自动刷新缺席，其余功能不受影响）: {e}"
                ),
            }
            // 2026-11-08 裁断（MCP 桥懒起收口）：setup 暖桥——旧形 ensure 唯一调用点在 run_agent 闭包，
            // 外部 agent 在第一次桌面 agent 跑之前直连＝吃「管道不存在」。三道闸逐字对齐扩展壳
            // startMcpBridge：env VV_MCP=off／契约 mcp 关（两颗内建在 mcpserver::ensure）＋未选工程
            // （NoProjectChosen⇒不调，扩展壳「无工作区文件夹」同义）。换根由 swap_project_root 重 ensure。
            if source != RootSource::NoProjectChosen {
                mcpserver::ensure(root.clone(), app.handle().clone());
            }
            // R359／#202：原生菜单（Menu/SubmenuBuilder）整段退役——decorations off 后窗口没有
            // 系统框给原生菜单住，菜单栏改自绘（标题栏「文件/查看」下拉，真功能）；「在新窗口打开
            // 工程…」那颗的功能由自绘菜单顶上（发 vvh_open_project 无 root＝弹目录框，同路）。
            if let Some(window) = app.get_webview_window("main") {
                // 未选择工程时停在欢迎页：⛔ 开机自动弹「在新窗口打开工程」选框——首启迎面一颗
                // 模态框＝劫持；「打开工程文件夹…」入口本来就在欢迎页左侧「开始」区。
                let title_root = if source == RootSource::NoProjectChosen {
                    "未选择工程".to_string()
                } else {
                    root.display().to_string()
                };
                window.set_title(&format!("{title_root} — Verilog Visualizer"))?;
                // R666c（D-n）：按工程档恢复窗几何（A 工程尺寸不串 B 工程；净窗＝'none' 档）。
                if let Some(dir) = config_dir.as_deref() {
                    let key = window_state_key(if source == RootSource::NoProjectChosen {
                        None
                    } else {
                        Some(&root)
                    });
                    restore_window_geometry(&window, dir, &key);
                }
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            // R666c（D-n）：关窗把几何落**按工程**档（替已退役的 window-state 插件；⛔ 写不成拦关窗）。
            // 分档＝换根后的生效根（换根关窗落新根档——VS Code per-workspace 同款）；
            // 开机即净态且没换过根 ⇒ 'none' 档（同 setup 恢复那颗键的主人）。
            if let tauri::WindowEvent::CloseRequested { .. } = event {
                let Some(dir) = window.app_handle().path().app_config_dir().ok() else {
                    return;
                };
                let blank = matches!(
                    *STARTUP_ROOT_SOURCE.lock().unwrap(),
                    Some(RootSource::NoProjectChosen)
                );
                let swapped = matches!(
                    *STARTUP_ROOT_SOURCE.lock().unwrap(),
                    Some(RootSource::SwappedIn)
                );
                let root = if blank && !swapped {
                    None
                } else {
                    Some(
                        window
                            .state::<AppState>()
                            .project_dir
                            .lock()
                            .unwrap()
                            .clone(),
                    )
                };
                if let Err(e) = save_window_state(&dir, &window_state_key(root.as_deref()), window)
                {
                    eprintln!("[vv-host] 窗几何落账没写成: {e}");
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            protocol::vvh_request,
            vvh_open_project,
            vvh_new_window,
            vvh_recent_projects,
            vvh_window_control,
            swap_project_root,
            pick_project_folder,
            agent_oc::agent_oc_reply,
            agent_oc::agent_oc_abort,
            agent_oc::agent_oc_run_state,
            agent_oc::agent_oc_checkpoints,
            agent_oc::agent_oc_rewind,
            agent_oc::agent_oc_branch,
            agent_oc::agent_oc_fork_thread,
            agent_oc::agent_oc_delete_thread,
            agent_oc::agent_oc_models,
            agent_oc::agent_oc_test_connection,
            agent::agent_test_connection
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| {
            if let tauri::RunEvent::ExitRequested {
                code: None, api, ..
            } = event
            {
                // P5-7：退出路径＝终端整册收（Job Object 已是保险丝，这一发是正常序——先收再死）。
                term::close_all();
                // tauri dev 监管此进程；仅关原窗时为新工程保留 Vite，显式退出仍放行。
                if cfg!(debug_assertions)
                    && PROJECT_LAUNCHES.load(Ordering::SeqCst) > 0
                    && app.webview_windows().is_empty()
                {
                    api.prevent_exit();
                }
            }
        });
}

#[cfg(test)]
mod project_tests {
    use super::*;

    /// 长跑面③（2026-11-08 队列④）：watcher churn 二十轮——起-停重复句柄不爬（换根/连开关工程的
    /// 慢爬面：notify 柄＋收账线程，停了必须真收——收账线程的退出条件＝sender 随 watcher 落）。
    /// 反向自证：收账环忘了 break（通道断照转）＝20 轮后柄数翻倍爬＝本格红。
    #[cfg(windows)]
    #[test]
    fn watcher_churn_twenty_rounds_no_handle_creep() {
        let root = std::env::temp_dir().join(format!("vv-watch-churn-{}", audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        let handles = || unsafe {
            let mut n = 0u32;
            windows_sys::Win32::System::Threading::GetProcessHandleCount(
                windows_sys::Win32::System::Threading::GetCurrentProcess(),
                &mut n,
            );
            n
        };
        // 暖机一颗再落基线（notify 首起把驱动面热了）
        let warm = spawn_project_watcher(root.clone(), || {}, || {}).expect("watcher 起不来");
        drop(warm);
        std::thread::sleep(std::time::Duration::from_millis(300));
        let base = handles();
        for _ in 0..20 {
            let w = spawn_project_watcher(root.clone(), || {}, || {}).expect("watcher 起不来");
            drop(w);
        }
        // 回收判定＝**收敛**而⛔ 固定一觉：ReadDirectoryChanges 的在飞完成包让柄晚收一拍（负载下
        // 800ms 睡死＝抖动假红）——轮询到回基线（≤base+8）为止，5s 收不回来才算真漏。
        let mut after = handles();
        for _ in 0..25 {
            if after <= base + 8 {
                break;
            }
            std::thread::sleep(std::time::Duration::from_millis(200));
            after = handles();
        }
        assert!(
            after <= base + 8,
            "20 轮 watcher churn 后句柄爬了 {base} → {after}（5s 收不回＝真漏）"
        );
        let _ = std::fs::remove_dir_all(&root);
    }

    /// R666c（D-n）：窗账分档——同根同档・没根 'none'・大小写归一（Windows 盘符漂）。
    #[test]
    fn window_state_keys_bucket_by_effective_root() {
        assert_eq!(window_state_key(None), "none");
        let a = window_state_key(Some(Path::new(r"D:\proj\alpha")));
        assert_eq!(
            a,
            window_state_key(Some(Path::new(r"d:\proj\ALPHA"))),
            "大小写漂移⛔ 串档"
        );
        assert_ne!(
            a,
            window_state_key(Some(Path::new(r"D:\proj\beta"))),
            "两工程同档＝D-n 原罪"
        );
        assert!(
            a.chars().all(|c| c.is_ascii_hexdigit()) && a.len() == 16,
            "档名走哈希（⛔ 路径字符直进档名）"
        );
    }

    /// R666c：账本落盘-读回闭环（形状＝restore 吃的四键＋两旗）。
    #[test]
    fn window_state_file_roundtrips_the_shape_restorer_reads() {
        let dir = std::env::temp_dir().join(format!("vv-winst-{}", std::process::id()));
        let _ = std::fs::create_dir_all(&dir);
        let f = window_state_file(&dir, "deadbeefdeadbeef");
        std::fs::write(&f, serde_json::json!({"x": 10, "y": 20, "width": 1280, "height": 800, "maximized": false, "fullscreen": true}).to_string()).unwrap();
        let raw = std::fs::read_to_string(&f).unwrap();
        let v: serde_json::Value = serde_json::from_str(&raw).unwrap();
        assert_eq!(
            (
                v["x"].as_i64(),
                v["y"].as_i64(),
                v["width"].as_u64(),
                v["height"].as_u64()
            ),
            (Some(10), Some(20), Some(1280), Some(800))
        );
        assert_eq!(v["fullscreen"].as_bool(), Some(true));
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// 另存腿防注入：不经 shell・不吃 argv 继承・cwd＝工程根（既有测试头随 R666c 插刀复位）。
    #[test]
    fn project_command_does_not_use_a_shell_or_inherit_arguments() {
        let executable = std::env::current_exe().unwrap();
        let root = std::env::temp_dir().join("工程 with spaces & symbols");
        let command = project_command(&executable, &root);
        assert_eq!(command.get_program(), executable.as_os_str());
        assert_eq!(command.get_current_dir(), Some(root.as_path()));
        assert_eq!(command.get_args().count(), 0);
    }

    /// R357／#202：最近工程清单的四条口径——环形去重提最前・越界裁帽・消失的颗滤掉・读不到＝空。
    #[test]
    fn recent_projects_ring_dedupes_caps_and_prunes_missing() {
        let dir = std::env::temp_dir().join(format!("vv-recent-{}", audit::trace_id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        // 真目录三颗（load 的 is_dir 过滤要吃得到）＋一颗「会消失的」。
        let a = dir.join("proj-a");
        let b = dir.join("proj-b");
        let c = dir.join("proj-c");
        let ghost = dir.join("proj-ghost");
        for p in [&a, &b, &c, &ghost] {
            std::fs::create_dir_all(p).unwrap();
        }
        // 环形：a→b→a（去重提最前）→c。
        for p in [&a, &b, &a, &c] {
            push_recent_project(&dir, p).unwrap();
        }
        let list = load_recent_projects(&dir);
        assert_eq!(
            list,
            vec![
                c.to_string_lossy().to_string(),
                a.to_string_lossy().to_string(),
                b.to_string_lossy().to_string()
            ],
            "最近＝最前，重复颗提位而⛔ 双记"
        );
        // 消失的颗再读时滤掉。
        std::fs::remove_dir_all(&ghost).unwrap();
        push_recent_project(&dir, &ghost).unwrap(); // 推一颗刚删的：落盘了但下次读要滤。
        std::fs::remove_dir_all(&dir.join("recent-projects.json")).unwrap_or(()); // ⚠ ghost 那次已带进档——重推一颗真颗让档回来再看过滤。
        push_recent_project(&dir, &b).unwrap();
        let list = load_recent_projects(&dir);
        assert!(
            list.iter().all(|p| PathBuf::from(p).is_dir()),
            "清单里每颗都得真在盘上"
        );
        assert!(!list.iter().any(|p| p.contains("ghost")), "消失的颗滤掉");
        // 帽：RECENT_PROJECTS_CAP 颗封顶（多推几颗真目录压过去）。
        for i in 0..(RECENT_PROJECTS_CAP + 3) {
            let p = dir.join(format!("cap-{}", i));
            std::fs::create_dir_all(&p).unwrap();
            push_recent_project(&dir, &p).unwrap();
        }
        assert_eq!(
            load_recent_projects(&dir).len(),
            RECENT_PROJECTS_CAP,
            "清单长度压在帽上"
        );
        // 读不到档＝空清单（⛔ 编历史）。
        let empty = std::env::temp_dir().join(format!("vv-recent-missing-{}", audit::trace_id()));
        assert_eq!(load_recent_projects(&empty), Vec::<String>::new());
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn project_launch_uses_selected_root_without_changing_parent() {
        const CHILD_ROOT: &str = "VV_TEST_PROJECT_CHILD_ROOT";
        if let Some(expected) = std::env::var_os(CHILD_ROOT) {
            assert_eq!(
                std::env::current_dir().unwrap().canonicalize().unwrap(),
                PathBuf::from(expected).canonicalize().unwrap()
            );
            return;
        }
        let before = std::env::current_dir().unwrap();
        let test_dir = std::env::temp_dir().join(format!("vv-project-{}", audit::trace_id()));
        let root = test_dir.join("工程 with spaces & symbols");
        std::fs::create_dir_all(&root).unwrap();
        let output = project_command(&std::env::current_exe().unwrap(), &root)
            .args([
                "--exact",
                "project_tests::project_launch_uses_selected_root_without_changing_parent",
                "--nocapture",
            ])
            .env(CHILD_ROOT, &root)
            .output()
            .unwrap();
        std::fs::remove_dir_all(&test_dir).unwrap();
        assert!(
            output.status.success(),
            "{}\n{}",
            String::from_utf8_lossy(&output.stdout),
            String::from_utf8_lossy(&output.stderr)
        );
        assert!(String::from_utf8_lossy(&output.stdout).contains("1 passed"));
        assert_eq!(std::env::current_dir().unwrap(), before);
    }

    /// R1037：`pnpm app` 的 cargo cwd 是 `src-tauri`——启动根必须回到仓库根；
    /// 没有仓库根的普通 `src-tauri` 目录（用户真拿它当工程）⛔ 被误抬一级。
    #[test]
    fn dev_launcher_normalizes_tauri_cli_src_tauri_cwd() {
        let base = std::env::temp_dir().join(format!("vv-launch-cwd-{}", audit::trace_id()));
        let src_tauri = base.join("src-tauri");
        std::fs::create_dir_all(&src_tauri).unwrap();
        std::fs::write(src_tauri.join("tauri.conf.json"), "{}").unwrap();
        std::fs::write(base.join("package.json"), "{}").unwrap();
        assert_eq!(
            normalize_launch_cwd(src_tauri.clone()),
            base,
            "有仓库根的 src-tauri 要回到父目录"
        );

        let plain = base.join("plain").join("src-tauri");
        std::fs::create_dir_all(&plain).unwrap();
        std::fs::write(plain.join("tauri.conf.json"), "{}").unwrap();
        assert_eq!(
            normalize_launch_cwd(plain.clone()),
            plain,
            "父目录没有 package.json 时保持原 cwd"
        );

        let project = base.join("my-project");
        std::fs::create_dir_all(&project).unwrap();
        assert_eq!(
            normalize_launch_cwd(project.clone()),
            project,
            "普通工程 cwd 原样通过"
        );
        std::fs::remove_dir_all(&base).ok();
    }

    /// R200／#157：双击 `.exe` 那一档的启动根——四颗问法都在这一格里，缺一颗就是给用户留一颗"为什么看不到我的工程"。
    #[test]
    fn double_click_reopens_the_last_picked_project_and_never_overrides_an_explicit_root() {
        let base = std::env::temp_dir().join(format!("vv-last-{}", audit::trace_id()));
        let exe_dir = base.join("bin");
        let project = base.join("我的 工程");
        let other = base.join("other");
        let config = base.join("config");
        for d in [&exe_dir, &project, &other, &config] {
            std::fs::create_dir_all(d).unwrap();
        }
        // ① 记住→读回：同一颗目录，中间不过任何壳（⛔ 注册表・⛔ 环境变量＝换机器不用搬东西）。
        save_last_project(&config, &project).unwrap();
        assert_eq!(
            load_last_project(&config).as_deref(),
            Some(project.as_path()),
            "写下去的读不回来＝下次启动等于没记"
        );
        // ② 双击（cwd == exe 目录）＋有上次那颗 ⇒ 用上次那颗，并且要说得出"用的是上次"。
        assert_eq!(
            resolve_startup_root(&exe_dir, &exe_dir, Some(&project)),
            (project.clone(), RootSource::LastProject)
        );
        // ③ 显式给的 cwd 永远优先：⛔ 让"上次工程"顶掉 `pnpm app`／新窗 spawn 那颗（否则换窗就串根）。
        assert_eq!(
            resolve_startup_root(&other, &exe_dir, Some(&project)),
            (other.clone(), RootSource::LaunchedWith)
        );
        // ④ 什么都没记住 ⇒ 仍是 exe 目录，但下落要说"还没选工程"（界面与那颗自动摆出的选目录框都吃这颗字）。
        assert_eq!(
            resolve_startup_root(&exe_dir, &exe_dir, None),
            (exe_dir.clone(), RootSource::NoProjectChosen)
        );
        // ⑤ 记住的那颗已经不在盘上／档是半截／键是空串 ⇒ 一律当作没记住（⛔ 拿一颗消失的工程启动）。
        let ghost = base.join("gone");
        std::fs::create_dir_all(&ghost).unwrap();
        let config2 = base.join("config2");
        std::fs::create_dir_all(&config2).unwrap();
        save_last_project(&config2, &ghost).unwrap();
        std::fs::remove_dir_all(&ghost).unwrap();
        assert!(
            load_last_project(&config2).is_none(),
            "那颗目录已经没了还说得出＝拿消失的工程启动"
        );
        std::fs::write(last_project_file(&config2), r#"{"projectDir": "#).unwrap();
        assert!(
            load_last_project(&config2).is_none(),
            "半截档要读成『没记住』，⛔ 抛出去把启动打断"
        );
        std::fs::write(last_project_file(&config2), r#"{"projectDir": ""}"#).unwrap();
        assert!(
            load_last_project(&config2).is_none(),
            "空串那颗键⛔ 算一颗目录"
        );
        assert!(
            load_last_project(&base.join("nowhere")).is_none(),
            "档不在＝没记住，⛔ 报错"
        );
        std::fs::remove_dir_all(&base).ok();
    }

    #[test]
    fn missing_project_cannot_launch_in_the_old_root() {
        let before = std::env::current_dir().unwrap();
        let root = std::env::temp_dir().join(format!("vv-missing-project-{}", audit::trace_id()));
        assert!(!root.exists());
        assert!(project_command(&std::env::current_exe().unwrap(), &root)
            .arg("--list")
            .output()
            .is_err());
        assert_eq!(std::env::current_dir().unwrap(), before);
    }

    /// capabilities 只许发到**webview 真按得到**的那几颗，两个方向都钉。
    /// 为什么这颗尺问的是前端而不是 Rust（本批改口，被自家编译的那版插件源码现读否掉）：
    /// `window.dialog()` 走宿主内那条路——`tauri-plugin-dialog 2.8.3` 的 `src/desktop.rs:172 pick_folder`
    /// 把 rfd 直接扔进 `run_on_main_thread`，全程⛔ 进 IPC、⛔ 查授权（同 crate 的 `lib.rs`／`desktop.rs`
    /// 现读 0 处 acl／ipc 引用；权限只在 `commands.rs` 那一面生效＝只有 JS 侧调用会撞）。
    /// 所以给「工程 → 在新窗口打开工程…」补 `dialog:default` ⛔ 保不住那一下，反而把 allow-open／allow-save／
    /// allow-message 整扇交给 webview＝#167d 那一族（agent 在用户脸上弹原生模态）想关的正是这扇门。
    /// 真需要的是 `core:default`：三张入口都按了 `tauri.event.listen`，事件面吃 ACL。
    #[test]
    fn capabilities_grant_exactly_what_the_webview_can_reach() {
        let manifest = Path::new(env!("CARGO_MANIFEST_DIR"));
        let root = manifest.join("..");
        // 射程＝webview 侧原文：仓库根**所有** html 入口 + `src/` 下全部 ts/tsx。
        // ⛔ 写死名册（`tauriMirror` 那颗闸已经有一份三入口名册，这里再抄一份＝第四份说明书，
        // 而且新增入口时会**静默不扫**）；按目录现读，Rust 侧则整面排除（它按不动 ACL）。
        let mut text = String::new();
        for entry in std::fs::read_dir(&root).unwrap() {
            let path = entry.unwrap().path();
            if path.extension().and_then(|e| e.to_str()) == Some("html") {
                text.push_str(&std::fs::read_to_string(&path).unwrap());
            }
        }
        let mut stack = vec![root.join("src")];
        while let Some(dir) = stack.pop() {
            for entry in std::fs::read_dir(&dir).unwrap() {
                let path = entry.unwrap().path();
                if path.is_dir() {
                    stack.push(path);
                    continue;
                }
                match path.extension().and_then(|e| e.to_str()) {
                    Some("ts") | Some("tsx") => {
                        text.push_str(&std::fs::read_to_string(&path).unwrap())
                    }
                    _ => {}
                }
            }
        }
        // 只数**调用形状** `tauri.<模块>.<方法>(`：注释里提一嘴、以及 `!tauri.core` 那种存在性检查⛔ 算按到。
        let mut used: Vec<String> = Vec::new();
        for prefix in ["tauri.", "__TAURI__."] {
            let mut from = 0usize;
            while let Some(rel) = text[from..].find(prefix) {
                let rest = &text[from + rel + prefix.len()..];
                let module: String = rest
                    .chars()
                    .take_while(|c| c.is_ascii_alphanumeric() || *c == '_')
                    .collect();
                let tail = &rest[module.len()..];
                let called = !module.is_empty() && tail.starts_with('.') && {
                    let t = &tail[1..];
                    let method: String = t
                        .chars()
                        .take_while(|c| c.is_ascii_alphanumeric() || *c == '_')
                        .collect();
                    !method.is_empty() && t[method.len()..].starts_with('(')
                };
                if called && !used.contains(&module) {
                    used.push(module);
                }
                from += rel + prefix.len();
            }
        }
        // 正件（尺⛔ 聋）：这两颗此刻真在入口 html 里；读不到＝扫描空跑，⛔ 让"全绿"替我编故事。
        assert!(
            text.contains("core.invoke('vvh_request'"),
            "扫描⛔ 读到 `core.invoke('vvh_request'＝入口那张的形状变了或射程漏了"
        );
        assert!(
            text.contains("event.listen('vvh-message'"),
            "扫描⛔ 读到 `event.listen('vvh-message'＝同上"
        );
        assert!(
            !used.is_empty(),
            "扫描⛔ 读到任何 `tauri.<模块>.<方法>(`＝这颗尺在空跑"
        );

        let mut needed: Vec<String> = Vec::new();
        for module in &used {
            let grant = match module.as_str() {
                // core 家族（含 event）本壳统一发 `core:default`；要换成更窄的集合得同批改这道对账并在档里写凭什么。
                "core" | "event" | "window" | "webview" | "path" => "core:default".to_string(),
                other => format!("{other}:default"),
            };
            if !needed.contains(&grant) {
                needed.push(grant);
            }
        }

        let conf: serde_json::Value = serde_json::from_str(
            &std::fs::read_to_string(manifest.join("tauri.conf.json")).unwrap(),
        )
        .unwrap();
        let mut granted: Vec<String> = Vec::new();
        for name in conf["app"]["security"]["capabilities"].as_array().unwrap() {
            let file = manifest
                .join("capabilities")
                .join(format!("{}.json", name.as_str().unwrap()));
            let cap: serde_json::Value =
                serde_json::from_str(&std::fs::read_to_string(&file).unwrap()).unwrap();
            for p in cap["permissions"].as_array().unwrap() {
                granted.push(p.as_str().unwrap().to_string());
            }
        }
        for want in &needed {
            let plugin = want.split(':').next().unwrap();
            let covered = granted.iter().any(|g| g == want)
                || granted
                    .iter()
                    .any(|g| g.starts_with(&format!("{plugin}:allow")));
            assert!(covered, "webview 按了 `{plugin}` 那一面的 API，而 capabilities 只发到 {granted:?}＝真机那一下会被 ACL 拒掉");
        }
        for got in &granted {
            let plugin = got.split(':').next().unwrap();
            if plugin == "core" {
                continue;
            }
            assert!(used.iter().any(|m| m == plugin),
                "capabilities 发了 `{got}`，而 webview 侧⛔ 按得到 `{plugin}.`＝白给前端开一扇门（宿主内调用不吃 ACL，补发⛔ 等于加固）");
        }
    }
}

/// R371／#202 的单测（照 file_op_tests 的形：纯函数×真临时目录；⏱ 由调用方注入——⛔ 真睡）。
#[cfg(test)]
mod fs_watch_tests {
    use super::*;

    // ── norm／strip_verbatim：verbatim・UNC・普通三案 ──────────────────────────

    #[test]
    fn strip_verbatim_yields_plain_windows_and_unc_paths() {
        // verbatim 盘形 → 普通盘形（窗口标题/status.projectRoot/管道名回普通路径的正主）。
        assert_eq!(
            strip_verbatim(PathBuf::from(r"\\?\D:\工程 x\v")),
            PathBuf::from(r"D:\工程 x\v")
        );
        // UNC verbatim → 普通 UNC（同族剥法——网络盘的 canonicalize 交的就是这形）。
        assert_eq!(
            strip_verbatim(PathBuf::from(r"\\?\UNC\server\share\a.v")),
            PathBuf::from(r"\\server\share\a.v")
        );
        // 普通两案原样通过（Windows 盘形与 posix 绝对路径——剥错＝把好路径咬坏）。
        assert_eq!(
            strip_verbatim(PathBuf::from(r"D:\plain\path")),
            PathBuf::from(r"D:\plain\path")
        );
        assert_eq!(
            strip_verbatim(PathBuf::from(r"\\server\share\a.v")),
            PathBuf::from(r"\\server\share\a.v")
        );
        assert_eq!(
            strip_verbatim(PathBuf::from("/home/u/p")),
            PathBuf::from("/home/u/p")
        );
    }

    #[test]
    fn norm_falls_back_to_the_original_when_it_cannot_canonicalize() {
        // 不在盘上的路径＝原样落回（canonicalize 失败分支）；带 verbatim 的原串照样剥（纯半颗吃两头）。
        let ghost = PathBuf::from(format!(r"D:\vv-norm-ghost-{}", audit::trace_id()));
        assert_eq!(norm(&ghost), ghost);
        assert_eq!(
            norm(Path::new(r"\\?\D:\vv-no-such")),
            PathBuf::from(r"D:\vv-no-such")
        );
    }

    #[cfg(windows)]
    #[test]
    fn norm_returns_a_plain_path_for_a_real_directory() {
        let dir = std::env::temp_dir().join(format!("vv-norm-{}", audit::trace_id()));
        std::fs::create_dir_all(&dir).unwrap();
        let got = norm(&dir);
        assert!(
            !got.to_string_lossy().starts_with(r"\\?\"),
            "verbatim 前缀必须剥掉: {}",
            got.display()
        );
        assert_eq!(
            got,
            strip_verbatim(dir.canonicalize().unwrap()),
            "剥完应是同一颗目录（verbatim 的普通形）"
        );
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn watch_event_flags_triages_table_overlay_from_generic_change() {
        // N1/卷八十：表拍与通用拍分诊——relevant 旧语义逐字不动，多出的比特只认表名。
        let mk = |segs: &[&str]| segs.iter().map(|s| Path::new(s)).collect::<PathBuf>();
        let ev = |paths: Vec<PathBuf>, kind: EventKind| notify::Event {
            kind,
            paths,
            attrs: Default::default(),
        };
        let change = EventKind::Modify(notify::event::ModifyKind::Data(
            notify::event::DataChange::Content,
        ));
        assert_eq!(
            watch_event_flags(&ev(vec![mk(&["a.v"])], change.clone())),
            (true, false),
            "源码变更＝通用拍，不是表拍"
        );
        assert_eq!(
            watch_event_flags(&ev(vec![mk(&[".verilogviz.json"])], change.clone())),
            (true, true),
            "表本体＝两闸全开"
        );
        assert_eq!(
            watch_event_flags(&ev(vec![mk(&["sub", ".VerilogViz.JSON"])], change.clone())),
            (true, true),
            "大小写不区（noise 过滤同款口径）"
        );
        assert_eq!(
            watch_event_flags(&ev(
                vec![mk(&["node_modules", "x", ".verilogviz.json"])],
                change.clone()
            )),
            (false, false),
            "噪声目录的表⛔ 惊动任何腿"
        );
        assert_eq!(
            watch_event_flags(&ev(
                vec![mk(&["a.v"]), mk(&[".verilogviz.json"])],
                change.clone()
            )),
            (true, true),
            "混合事件＝通用+表各攒"
        );
        assert_eq!(
            watch_event_flags(&ev(
                vec![mk(&["a.v"])],
                EventKind::Access(notify::event::AccessKind::Read)
            )),
            (false, false),
            "读拍⛔ 报读（掐环闸同颗）"
        );
    }

    // ── 过滤 helpers ──────────────────────────────────────────────────────────

    #[test]
    fn noise_filter_covers_build_and_dependency_dirs() {
        // R394：target/node_modules/dist 的搅动＝fsChanged 风暴源（审计账实测每秒 3-4 行连发）——
        // 三颗显式入册；.vscode/.gitignore 照旧**不是**噪声（settings 重载与真用户档要触发刷新）。
        let mk = |segs: &[&str]| segs.iter().map(|s| Path::new(s)).collect::<PathBuf>();
        assert!(watched_path_is_noise(&mk(&["target", "debug", "foo.rs"])));
        assert!(watched_path_is_noise(&mk(&["node_modules", "x", "y.js"])));
        assert!(watched_path_is_noise(&mk(&["dist", "app.html"])));
        assert!(
            !watched_path_is_noise(&mk(&[".vscode", "settings.json"])),
            "settings 重载要能触发刷新"
        );
        assert!(!watched_path_is_noise(&mk(&[".gitignore"])));
        assert!(!watched_path_is_noise(&mk(&["src", "main.rs"])));
    }

    #[test]
    fn noise_filter_matches_whole_segments_only() {
        // .vv/.git 任一层都算噪（自家账目与版本控制——自写自触发死循环的正主）。
        for p in [
            ".vv/audit/trace.jsonl",
            ".git/objects/ab/cd",
            "sub/.vv/x",
            "a/b/.git/config",
        ] {
            assert!(watched_path_is_noise(Path::new(p)), "{p} 该算噪");
        }
        // 段相等才咬：.gitignore/.vvc/普通源码都⛔ 陪葬（前缀 indexOf 形会把这批误杀）。
        for p in [
            ".gitignore",
            ".vvc",
            "top.v",
            ".gitmodules",
            "docs/.github.md",
        ] {
            assert!(!watched_path_is_noise(Path::new(p)), "{p} ⛔ 算噪");
        }
    }

    #[test]
    fn change_filter_admits_write_families_and_denies_reads() {
        use notify::event::{AccessKind, CreateKind, DataChange, ModifyKind, RemoveKind};
        assert!(watched_event_is_change(&EventKind::Create(
            CreateKind::File
        )));
        assert!(watched_event_is_change(&EventKind::Modify(
            ModifyKind::Data(DataChange::Any)
        )));
        assert!(watched_event_is_change(&EventKind::Remove(
            RemoveKind::File
        )));
        assert!(
            !watched_event_is_change(&EventKind::Access(AccessKind::Read)),
            "读事件⛔ 过（读→刷新→再读死循环）"
        );
        assert!(
            !watched_event_is_change(&EventKind::Other),
            "Other（溢出/杂）⛔ 过"
        );
    }

    // ── 合并窗（固定尾窗；now 注入免真睡） ────────────────────────────────────

    #[test]
    fn merge_window_opens_once_per_burst_and_emits_once() {
        let t0 = std::time::Instant::now();
        let mut w = MergeWindow { opened_at: None };
        assert_eq!(
            w.remaining(t0),
            std::time::Duration::ZERO,
            "没开窗＝零（recv_timeout(0) 立刻超时收尾）"
        );
        // 首事件开窗；连串后续事件只并账（⛔ 每事件续窗——滑窗饿死形）。
        assert!(w.open(t0));
        assert_eq!(w.remaining(t0), FS_MERGE_WINDOW, "窗刚开 remaining＝窗宽");
        assert!(!w.open(t0 + std::time::Duration::from_millis(1)));
        assert!(!w.open(t0 + std::time::Duration::from_millis(399)));
        // 未到点⛔ 放行。
        assert!(!w.closed(t0 + std::time::Duration::from_millis(399)));
        // 到点放行一发并清台；再来的事件能开下一窗（台不干净＝永远开不了窗的死锁案）。
        assert!(w.closed(t0 + std::time::Duration::from_millis(400)));
        assert!(w.open(t0 + std::time::Duration::from_millis(401)));
        assert!(w.closed(t0 + std::time::Duration::from_millis(801)));
        assert_eq!(
            w.remaining(t0 + std::time::Duration::from_millis(801)),
            std::time::Duration::ZERO,
            "关窗后 remaining＝零"
        );
    }

    #[test]
    fn merge_window_stays_inside_the_300_500ms_contract() {
        let ms = FS_MERGE_WINDOW.as_millis();
        assert!(
            (300..=500).contains(&ms),
            "合并窗钉在 300–500ms 契约内，现读 {ms}ms"
        );
    }

    // ── E11（19 号档·fs 事件链批）：Err 支（溢出＝丢事件）也发 fsChanged ──────────
    //  手搓同款 mpsc 通道直喂（生产通道只在 notify 回调里有人发——真 watcher 的溢出
    //  不可指令复现）；窗 400ms 用轮询等到点（⏱ 上限 2s，⛔ 睡死）。

    #[test]
    fn watch_loop_lost_event_err_still_emits_fschanged_and_table() {
        // E11 正身：ReadDirectoryChangesW 缓冲溢出走 Err（「事件已丢」）——旧形只 eprintln，
        // 丢失批次没有任何 fsChanged 出门（前端清单/符号/搜索全停旧盘面）。
        let (tx, rx) = std::sync::mpsc::channel::<Result<notify::Event, notify::Error>>();
        let changes = std::sync::Arc::new(std::sync::atomic::AtomicUsize::new(0));
        let tables = std::sync::Arc::new(std::sync::atomic::AtomicUsize::new(0));
        let (c2, t2) = (
            std::sync::Arc::clone(&changes),
            std::sync::Arc::clone(&tables),
        );
        let handle = std::thread::spawn(move || {
            run_watch_loop(
                rx,
                move || {
                    c2.fetch_add(1, Ordering::SeqCst);
                },
                move || {
                    t2.fetch_add(1, Ordering::SeqCst);
                },
            );
        });
        tx.send(Err(notify::Error::generic(
            "ReadDirectoryChangesW 缓冲溢出（测试直喂）",
        )))
        .unwrap();
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(2);
        while changes.load(Ordering::SeqCst) == 0 && std::time::Instant::now() < deadline {
            std::thread::sleep(std::time::Duration::from_millis(20));
        }
        drop(tx); // 通道断＝收账线程收工（确定性 join——计数落定后才断言）
        handle.join().unwrap();
        assert_eq!(
            changes.load(Ordering::SeqCst),
            1,
            "Err（溢出＝丢事件）必须发一发 fsChanged（E11：⛔ 只打日志吞掉）"
        );
        assert_eq!(
            tables.load(Ordering::SeqCst),
            1,
            "丢的批次内容未知——表拍保守按摸过算（⛔ 漏发）"
        );
    }

    #[test]
    fn watch_loop_err_inside_open_window_keeps_single_change_and_raises_table() {
        // E11 窗内脸：开着的合并窗里来 Err（窗内也丢事件）——通用拍还是恰一发（窗合并语义
        // ⛔ 破）；表拍被 Err 保守抬起（真事件本身没摸表，但丢的批次内容未知）。
        let (tx, rx) = std::sync::mpsc::channel::<Result<notify::Event, notify::Error>>();
        let changes = std::sync::Arc::new(std::sync::atomic::AtomicUsize::new(0));
        let tables = std::sync::Arc::new(std::sync::atomic::AtomicUsize::new(0));
        let (c2, t2) = (
            std::sync::Arc::clone(&changes),
            std::sync::Arc::clone(&tables),
        );
        let handle = std::thread::spawn(move || {
            run_watch_loop(
                rx,
                move || {
                    c2.fetch_add(1, Ordering::SeqCst);
                },
                move || {
                    t2.fetch_add(1, Ordering::SeqCst);
                },
            );
        });
        let ev = |paths: Vec<PathBuf>, kind: EventKind| notify::Event {
            kind,
            paths,
            attrs: Default::default(),
        };
        let change = EventKind::Modify(notify::event::ModifyKind::Data(
            notify::event::DataChange::Content,
        ));
        tx.send(Ok(ev(vec![PathBuf::from("a.v")], change))).unwrap();
        tx.send(Err(notify::Error::generic("窗内溢出（测试直喂）")))
            .unwrap();
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(2);
        while changes.load(Ordering::SeqCst) == 0 && std::time::Instant::now() < deadline {
            std::thread::sleep(std::time::Duration::from_millis(20));
        }
        drop(tx);
        handle.join().unwrap();
        assert_eq!(
            changes.load(Ordering::SeqCst),
            1,
            "窗合并语义不破：真事件＋Err 同窗＝还是恰一发 fsChanged"
        );
        assert_eq!(
            tables.load(Ordering::SeqCst),
            1,
            "窗内 Err 也保守抬起表拍（旧形 Ok(Err(_)) 空臂吞掉＝丢表拍）"
        );
    }
}

/// §6-B 换根的单测：spawn_watcher／save_last 注入（纯芯免 AppHandle／免真配置目录），
/// watcher 用真 notify（跨平台零成本），不可读那颗用 icacls 真拒绝（⛔ 假场景冒充）。
#[cfg(test)]
mod root_swap_tests {
    use super::*;

    fn state_with_root(root: &Path) -> AppState {
        AppState {
            project_dir: Mutex::new(root.to_path_buf()),
            project_generation: AtomicU64::new(0),
            project_watcher: Mutex::new(None),
            open_doc: Mutex::new(None),
            doc_revision: AtomicU64::new(0),
            doc_write: Mutex::new(()),
            doc_disk_hash: Mutex::new(None),
            last_export: Mutex::new(None),
        }
    }

    #[test]
    fn current_doc_disk_fingerprint_only_advances_on_real_change() {
        let (base, root, _) = temp_pair("doc-fingerprint");
        std::fs::write(root.join("a.djs"), "{\"cells\":[]}").unwrap();
        std::fs::write(root.join("b.djs"), "{\"cells\":[{}]}").unwrap();
        let state = state_with_root(&root);
        *state.open_doc.lock().unwrap() = Some("a.djs".to_string());

        let (content, first_revision) = crate::protocol::take_current_doc_disk_change(&state)
            .unwrap()
            .unwrap();
        assert_eq!(content, "{\"cells\":[]}");
        assert_eq!(first_revision, 1);
        assert!(
            crate::protocol::take_current_doc_disk_change(&state)
                .unwrap()
                .is_none(),
            "盘上没变不能重复刷新"
        );

        std::fs::write(root.join("a.djs"), "{\"cells\":[{}]}").unwrap();
        let (content, second_revision) = crate::protocol::take_current_doc_disk_change(&state)
            .unwrap()
            .unwrap();
        assert_eq!(content, "{\"cells\":[{}]}");
        assert_eq!(
            second_revision,
            first_revision + 1,
            "旁路改写必须废掉旧画布版本"
        );
        let late_save = serde_json::json!({ "docName": "a.djs", "baseRevision": first_revision, "content": "旧画布正文" });
        let (reason, _) =
            crate::protocol::doc_edit_revision_error(&late_save, "a.djs", second_revision).unwrap();
        assert_eq!(reason, "staleEdit", "外部改写后的迟到自动保存必须被拒");
        assert!(
            crate::protocol::take_current_doc_disk_change(&state)
                .unwrap()
                .is_none(),
            "同一份新正文只前进一次"
        );

        *state.open_doc.lock().unwrap() = Some("b.djs".to_string());
        assert!(
            crate::protocol::take_current_doc_disk_change(&state)
                .unwrap()
                .is_some(),
            "换档要重新认指纹"
        );
        std::fs::write(root.join("a.djs"), "{\"cells\":[]}").unwrap();
        assert!(
            crate::protocol::take_current_doc_disk_change(&state)
                .unwrap()
                .is_none(),
            "非当前文档改写不能扰动活画布"
        );
        drop(state);
        let _ = std::fs::remove_dir_all(base);
    }

    #[test]
    fn unreadable_current_doc_never_becomes_an_empty_graph() {
        let (base, root, _) = temp_pair("doc-unreadable");
        let original = "{\"cells\":[{\"id\":\"base\"}]}";
        let changed = "{\"cells\":[{\"id\":\"next\"}]}";
        std::fs::write(root.join("a.djs"), original).unwrap();
        let state = state_with_root(&root);
        *state.open_doc.lock().unwrap() = Some("a.djs".to_string());

        let (content, first_revision) = crate::protocol::take_current_doc_disk_change(&state)
            .unwrap()
            .unwrap();
        assert_eq!(content, original);
        let first_hash = state.doc_disk_hash.lock().unwrap().clone();
        std::fs::write(root.join("a.djs"), [0xff, 0xfe]).unwrap();
        let invalid = crate::protocol::take_current_doc_disk_change(&state);
        assert_eq!(
            state.doc_revision.load(Ordering::SeqCst),
            first_revision,
            "坏 UTF-8 不许前进版本"
        );
        assert_eq!(
            *state.doc_disk_hash.lock().unwrap(),
            first_hash,
            "坏 UTF-8 不许记住一份假指纹"
        );
        assert!(
            invalid.unwrap_err().contains("读不出"),
            "坏 UTF-8 不许折成空图变化"
        );

        std::fs::write(root.join("a.djs"), original).unwrap();
        assert!(
            crate::protocol::take_current_doc_disk_change(&state)
                .unwrap()
                .is_none(),
            "恢复成上一份真值不许多刷新"
        );
        std::fs::remove_file(root.join("a.djs")).unwrap();
        let missing = crate::protocol::take_current_doc_disk_change(&state);
        assert_eq!(
            state.doc_revision.load(Ordering::SeqCst),
            first_revision,
            "文件缺席不许前进版本"
        );
        assert_eq!(
            *state.doc_disk_hash.lock().unwrap(),
            first_hash,
            "文件缺席不许记住空图指纹"
        );
        assert!(
            missing.unwrap_err().contains("读不出"),
            "文件缺席不许折成空图变化"
        );

        std::fs::write(root.join("a.djs"), changed).unwrap();
        let (content, second_revision) = crate::protocol::take_current_doc_disk_change(&state)
            .unwrap()
            .unwrap();
        assert_eq!(content, changed);
        assert_eq!(
            second_revision,
            first_revision + 1,
            "失败后第一次真读成功只前进一次"
        );
        drop(state);
        let _ = std::fs::remove_dir_all(base);
    }

    fn temp_pair(tag: &str) -> (PathBuf, PathBuf, PathBuf) {
        let base = std::env::temp_dir().join(format!("vv-swap-{tag}-{}", audit::trace_id()));
        let old_root = base.join("old");
        let new_root = base.join("new");
        std::fs::create_dir_all(&old_root).unwrap();
        std::fs::create_dir_all(&new_root).unwrap();
        (base, old_root, new_root)
    }

    #[test]
    fn validate_new_root_accepts_any_readable_directory() {
        // R666a 撤闸回归钉：校验只剩「在盘・是目录・可列」三判——**空目录与纯 readme 目录从红转绿**
        // （旧闸把 IDE 主线的「新建空目录→打开→初始化」拦死，且只认顶层 .v/.djs 与文件模型
        // projectScan(v/sv/vh) 分家——只有 .sv 的工程、src/ 布局课设都被误杀）。
        let base = std::env::temp_dir().join(format!("vv-swap-validate-{}", audit::trace_id()));
        for (name, marker) in [("has-v", "top.v"), ("has-djs", "ui.djs")] {
            let dir = base.join(name);
            std::fs::create_dir_all(&dir).unwrap();
            std::fs::write(dir.join(marker), "x").unwrap();
            assert!(validate_new_root(&dir).is_ok(), "{name} 该开绿灯");
        }
        for name in [".vv", ".vscode"] {
            let dir = base.join(name.trim_start_matches('.'));
            std::fs::create_dir_all(&dir).unwrap();
            std::fs::create_dir_all(dir.join(name)).unwrap();
            assert!(validate_new_root(&dir).is_ok(), "{name}/ 该开绿灯");
        }
        // 撤闸后的绿灯族（一颗都不许回红）：全空・纯 readme・只有 .sv・只有嵌套工程档。
        let empty = base.join("empty");
        std::fs::create_dir_all(&empty).unwrap();
        assert!(
            validate_new_root(&empty).is_ok(),
            "空目录＝合法新根（R666a 撤闸本体）"
        );
        std::fs::write(empty.join("readme.txt"), "x").unwrap();
        assert!(
            validate_new_root(&empty).is_ok(),
            "纯 readme 也该开——有没有工程内容是**进来之后**的事"
        );
        let sv_only = base.join("sv-only");
        std::fs::create_dir_all(&sv_only).unwrap();
        std::fs::write(sv_only.join("design.sv"), "module m; endmodule").unwrap();
        assert!(
            validate_new_root(&sv_only).is_ok(),
            "只有 .sv 的工程⛔ 再被旧名册误杀"
        );
        let nested = base.join("nested");
        std::fs::create_dir_all(nested.join("src")).unwrap();
        std::fs::write(nested.join("src/top.v"), "module m; endmodule").unwrap();
        assert!(
            validate_new_root(&nested).is_ok(),
            "顶层只有 src/ 的课设布局＝合法（旧闸只看顶层）"
        );
        // 红灯只剩真安全两档：不在盘上／不是目录（＋可列探针见 ④ 权限钉）。
        let ghost = base.join("ghost");
        assert!(validate_new_root(&ghost)
            .unwrap_err()
            .starts_with("root-not-readable"));
        let a_file = base.join("a-file");
        std::fs::write(&a_file, "x").unwrap();
        assert!(validate_new_root(&a_file)
            .unwrap_err()
            .starts_with("root-not-directory"));
        std::fs::remove_dir_all(&base).ok();
    }

    /// ① 正常换根：根写新值・代数 +1・新 watcher 活・「上次工程」记新根。
    #[test]
    fn swap_happy_path_switches_root_watcher_and_generation() {
        let (base, old_root, new_root) = temp_pair("ok");
        std::fs::write(new_root.join("top.v"), "module m; endmodule").unwrap();
        let state = state_with_root(&old_root);
        *state.project_watcher.lock().unwrap() =
            Some(spawn_project_watcher(old_root.clone(), || {}, || {}).unwrap());
        let saved: Mutex<Vec<PathBuf>> = Mutex::new(Vec::new());
        let done = swap_root_core(
            &state,
            &new_root,
            &|r| spawn_project_watcher(r.to_path_buf(), || {}, || {}),
            &|r| {
                saved.lock().unwrap().push(r.to_path_buf());
                Ok(())
            },
        )
        .unwrap();
        assert_eq!(done.old_root, old_root);
        assert_eq!(done.new_root, new_root);
        assert_eq!(done.generation, 1, "成功一枪＝代数 +1");
        assert!(done.warning.is_none());
        assert_eq!(*state.project_dir.lock().unwrap(), new_root, "根已写新值");
        assert!(
            state
                .project_watcher
                .lock()
                .unwrap()
                .as_ref()
                .unwrap()
                .is_alive(),
            "新 watcher 活着"
        );
        assert_eq!(
            saved.lock().unwrap().as_slice(),
            &[new_root.clone()],
            "上次工程记的是新根"
        );
        std::fs::remove_dir_all(&base).ok();
    }

    /// ② 新根不存在：root-not-readable・根原样・旧 watcher 没动・代数 +2（尝试+1 回滚+1）。
    #[test]
    fn swap_denies_missing_root_and_keeps_old_root() {
        let (base, old_root, _new_root) = temp_pair("missing");
        let ghost = base.join("ghost");
        let state = state_with_root(&old_root);
        *state.project_watcher.lock().unwrap() =
            Some(spawn_project_watcher(old_root.clone(), || {}, || {}).unwrap());
        let why = swap_root_core(
            &state,
            &ghost,
            &|_| panic!("校验失败不该动 watcher"),
            &|_| panic!("校验失败不该记档"),
        )
        .unwrap_err();
        assert!(why.starts_with("root-not-readable"), "{why}");
        assert_eq!(*state.project_dir.lock().unwrap(), old_root, "旧根原样");
        assert_eq!(
            state.project_generation.load(Ordering::SeqCst),
            2,
            "失败＝尝试+1＋回滚+1"
        );
        assert!(
            state
                .project_watcher
                .lock()
                .unwrap()
                .as_ref()
                .unwrap()
                .is_alive(),
            "旧 watcher 没被动过"
        );
        std::fs::remove_dir_all(&base).ok();
    }

    /// ③ 新根为空＝**合法换入**（R666a 撤闸反转钉，旧语义是 root-empty 拒＋零副作用）：
    /// 根写新值・新 watcher 起・「上次工程」照记・代数 +1——空态引导归壳侧 welcome 格。
    #[test]
    fn swap_allows_empty_root() {
        let (base, old_root, new_root) = temp_pair("empty-ok");
        let state = state_with_root(&old_root);
        *state.project_watcher.lock().unwrap() =
            Some(spawn_project_watcher(old_root.clone(), || {}, || {}).unwrap());
        let saved: Mutex<Vec<PathBuf>> = Mutex::new(Vec::new());
        let done = swap_root_core(
            &state,
            &new_root,
            &|r| spawn_project_watcher(r.to_path_buf(), || {}, || {}),
            &|r| {
                saved.lock().unwrap().push(r.to_path_buf());
                Ok(())
            },
        )
        .expect("R666a：空目录换根应成功（IDE 主线流）");
        assert_eq!(done.old_root, old_root);
        assert_eq!(done.new_root, new_root);
        assert_eq!(
            *state.project_dir.lock().unwrap(),
            new_root,
            "根应写成空目录"
        );
        assert_eq!(state.project_generation.load(Ordering::SeqCst), 1);
        assert_eq!(
            *saved.lock().unwrap(),
            vec![new_root.clone()],
            "空根也记「上次工程」"
        );
        std::fs::remove_dir_all(&base).ok();
    }

    /// ④ 新根不可读（权限）：icacls 真 deny（⛔ 假场景——先自检 read_dir 真报错再换）。
    #[cfg(windows)]
    #[test]
    fn swap_denies_unreadable_root_and_keeps_old_root() {
        let (base, old_root, _new_root) = temp_pair("deny");
        let locked = base.join("locked");
        std::fs::create_dir_all(&locked).unwrap();
        // SID 写法（*S-1-1-0＝Everyone）免系统本地化炸；deny RD＝拒列目录。
        let deny = std::process::Command::new("icacls")
            .arg(&locked)
            .args(["/deny", "*S-1-1-0:(RD)"])
            .output()
            .unwrap();
        assert!(
            deny.status.success(),
            "icacls deny 没打成：{}",
            String::from_utf8_lossy(&deny.stderr)
        );
        assert!(
            std::fs::read_dir(&locked).is_err(),
            "拒绝没生效＝场景是假的（自检，⛔ 拿假场景充数）"
        );
        let state = state_with_root(&old_root);
        *state.project_watcher.lock().unwrap() =
            Some(spawn_project_watcher(old_root.clone(), || {}, || {}).unwrap());
        let got = swap_root_core(&state, &locked, &|_| panic!("不该动 watcher"), &|_| {
            panic!("不该记档")
        });
        // 先复位再断言——断言炸了也不留一颗锁死的目录在 temp。
        let reset = std::process::Command::new("icacls")
            .arg(&locked)
            .args(["/reset"])
            .output()
            .unwrap();
        assert!(
            reset.status.success(),
            "icacls reset 没复位：{}",
            String::from_utf8_lossy(&reset.stderr)
        );
        let why = got.unwrap_err();
        assert!(why.starts_with("root-not-readable"), "{why}");
        assert_eq!(*state.project_dir.lock().unwrap(), old_root);
        assert_eq!(state.project_generation.load(Ordering::SeqCst), 2);
        assert!(state
            .project_watcher
            .lock()
            .unwrap()
            .as_ref()
            .unwrap()
            .is_alive());
        std::fs::remove_dir_all(&base).ok();
    }

    /// ⑤ 换根中途失败回滚（注入：新 watcher 起不来）：watcher-failed・根写回旧值・
    /// 旧 watcher 重起・代数 +2・⛔ 记档（根没换成不该写「上次工程」）。
    #[test]
    fn swap_rolls_back_when_new_watcher_fails() {
        let (base, old_root, new_root) = temp_pair("rollback");
        std::fs::write(new_root.join("top.v"), "module m; endmodule").unwrap();
        let state = state_with_root(&old_root);
        *state.project_watcher.lock().unwrap() =
            Some(spawn_project_watcher(old_root.clone(), || {}, || {}).unwrap());
        let calls = AtomicUsize::new(0);
        let spawner = |r: &Path| {
            if calls.fetch_add(1, Ordering::SeqCst) == 0 {
                Err("注入：新 watcher 起不来".to_string())
            } else {
                spawn_project_watcher(r.to_path_buf(), || {}, || {})
            }
        };
        let why =
            swap_root_core(&state, &new_root, &spawner, &|_| panic!("回滚枪不该记档")).unwrap_err();
        assert!(why.starts_with("watcher-failed"), "{why}");
        assert_eq!(
            *state.project_dir.lock().unwrap(),
            old_root,
            "根写回旧值＝⛔ 半切换"
        );
        assert_eq!(
            state.project_generation.load(Ordering::SeqCst),
            2,
            "失败＝尝试+1＋回滚+1"
        );
        assert!(
            state
                .project_watcher
                .lock()
                .unwrap()
                .as_ref()
                .unwrap()
                .is_alive(),
            "旧 watcher 已重起（自动刷新不失联）"
        );
        assert_eq!(calls.load(Ordering::SeqCst), 2, "新根一枪＋旧根回滚一枪");
        std::fs::remove_dir_all(&base).ok();
    }

    /// ⑥ 连续两次换根：代数逐枪 +1，落点＝最后那颗，watcher 始终活着。
    #[test]
    fn swap_twice_in_a_row_lands_on_the_last_root() {
        let (base, old_root, new_root) = temp_pair("twice");
        let third = base.join("third");
        std::fs::create_dir_all(&third).unwrap();
        for dir in [&new_root, &third] {
            std::fs::write(dir.join("top.v"), "module m; endmodule").unwrap();
        }
        let state = state_with_root(&old_root);
        *state.project_watcher.lock().unwrap() =
            Some(spawn_project_watcher(old_root.clone(), || {}, || {}).unwrap());
        let saved: Mutex<Vec<PathBuf>> = Mutex::new(Vec::new());
        let spawn = |r: &Path| spawn_project_watcher(r.to_path_buf(), || {}, || {});
        let save = |r: &Path| {
            saved.lock().unwrap().push(r.to_path_buf());
            Ok(())
        };
        let first = swap_root_core(&state, &new_root, &spawn, &save).unwrap();
        let second = swap_root_core(&state, &third, &spawn, &save).unwrap();
        assert_eq!(first.generation, 1);
        assert_eq!(second.generation, 2, "代数逐枪 +1");
        assert_eq!(second.old_root, new_root);
        assert_eq!(*state.project_dir.lock().unwrap(), third, "落点＝最后那颗");
        assert!(state
            .project_watcher
            .lock()
            .unwrap()
            .as_ref()
            .unwrap()
            .is_alive());
        assert_eq!(
            saved.lock().unwrap().as_slice(),
            &[new_root.clone(), third.clone()]
        );
        std::fs::remove_dir_all(&base).ok();
    }

    /// 附带档：「记住上次工程」写不成不致命（同 spawn_project 的 R200 口径）——
    /// 根照换、警告当面交回（⛔ 悄悄吞）。
    #[test]
    fn swap_survives_save_last_failure_with_a_warning() {
        let (base, old_root, new_root) = temp_pair("savewarn");
        std::fs::write(new_root.join("top.v"), "module m; endmodule").unwrap();
        let state = state_with_root(&old_root);
        *state.project_watcher.lock().unwrap() =
            Some(spawn_project_watcher(old_root.clone(), || {}, || {}).unwrap());
        let done = swap_root_core(
            &state,
            &new_root,
            &|r| spawn_project_watcher(r.to_path_buf(), || {}, || {}),
            &|_| Err("配置目录写不进去（注入）".to_string()),
        )
        .unwrap();
        assert_eq!(
            *state.project_dir.lock().unwrap(),
            new_root,
            "记档失败⛔ 拖累换根本体"
        );
        assert!(done.warning.unwrap().contains("不会记得"), "警告要当面说");
        std::fs::remove_dir_all(&base).ok();
    }

    /// R499／R498-B 源码锚②：换根 Ok 臂要摘旧根审计活柄（`audit::drop_root_handles`）。
    /// 真机病＝r498 探针五跑 witnessRemoved=false（换根后旧根 `.vv/audit/trace-*.jsonl`
    /// 活柄锁死证人目录，壳停才放）。swap_root_core 是纯芯（注入件），根辖全局件
    /// （桥根／user.* 名册／终端册）都在命令 Ok 臂换——审计活柄同一族，接线锚在这里。
    /// 先切 `mod project_tests` 再 contains（include_str 连本格都吃进来——agent.rs:888 那课）。
    #[test]
    fn swap_ok_arm_releases_old_root_audit_handles() {
        let src = include_str!("main.rs");
        let body = src.split("mod project_tests").next().unwrap_or("");
        assert!(
            body.contains("audit::drop_root_handles(&done.old_root)"),
            "换根 Ok 臂要摘旧根审计活柄（R498-B）"
        );
    }

    /// R499／R498-B 源码锚③：换根 Ok 臂要让位旧根的 opencode sidecar——真机第二颗
    /// 持柄者（r499 杀树前后对照：sidecar 整树押着证人目录，壳停才放 → 换根当场收；
    /// cwd／fs.watch 两说已排除，归因详见 46 号档）。「换根后旧 sidecar 必须重建」是
    /// agent_oc 的既有裁断——ensure 只是惰性重建（下一轮发话才杀旧），换根主动收＝
    /// 把重建提前，语义不变。
    #[test]
    fn swap_ok_arm_retires_old_root_sidecar() {
        let src = include_str!("main.rs");
        let body = src.split("mod project_tests").next().unwrap_or("");
        assert!(
            body.contains("agent_oc::retire_sidecar_if_root_differs(&done.new_root)"),
            "换根 Ok 臂要收旧根 sidecar（第二颗持柄者）"
        );
    }
}
