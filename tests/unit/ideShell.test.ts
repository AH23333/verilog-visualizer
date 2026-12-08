/**
 * R362／#202 闸：桌面壳推翻重做——app.html 直启 IDE 框架（IdeShell・VS Code Dark/Light Modern）。
 * 本尺**取代并承接** R355–R361 六尺（welcomeOpenProject／recentProjects／welcomeVscodeLayout／
 * workbenchChrome／workbenchSkeleton／workbenchSideInteract——双态路由那批判据随形态一起退役，
 * 存活钉一颗不丢）。钉七面：
 *  ① 四颗 Tauri command 的 Rust 面（本体・generate_handler 名册・⛔ RPC 名册）＋原生菜单退役反钉；
 *  ② 最近工程真存储（recent-projects.json 环形 10・与 last-project.json 分档）＋cargo 口径测试在场；
 *  ③ spawn_project 单主人（恰 2 调用点・记住工程恰 1 处）；
 *  ④ 欢迎格（Home）数据链与锚一颗不少（四颗 list/status 桥读数・data-home-* 全锚・最近工程区）；
 *  ⑤ IDE 框架六区＋侧栏交互（可拖 170–480・默认 300・localStorage 记住・折叠节・刷新/折叠全部＝真功能）；
 *  ⑥ R362 新判：无双态路由（Workbench.tsx ⛔回流）・双主题令牌表＋'vvh.ide.theme' 档位・
 *    图标＝@vscode/codicons（app 壳 ⛔ lucide）・app.html 垫片字节原样・scrollable 退役。
 *  ⑦ R367 扩钉：壳内画布/文档面板（CanvasApp/DocApp 进 dockview・CanvasPanel 渲染体同步 setSrcOverride・
 *    DocPanel effect 调 bridgeOpenDoc 带失败脸）＋事件总线 ideBus（'vvh-ide-open'・src/app/*.tsx 可执行码
 *    ⛔ location.href）＋面板单实例（canvas/doc id 恒定・retarget＝updateParameters＋setTitle）＋惰性全局
 *    （globals.ts・app.html ⛔ 背 8.6MB・index/doc 标签在场）＋欢迎页壳内导航（Home 卡片 preventDefault＋
 *    requestIdeOpen・#sb 废案已撤・HomeLink 两态）＋主题类统一（documentElement/body 的 vscode-dark/light＋
 *    body[data-ide-shell] 壳标记）＋.ide-panel-host（contain: layout）。
 *  ⑧ R368 扩钉：explorer 层级树（侧栏平铺假树→真层级）——explorerTree.ts 前端合成器在场＋IdeShell 真吃它
 *    （useMemo 数据链）・平铺 map 形回潮反钉・叶子 id 前缀契约（激活分流原样）＋文件夹 id 先行分流・
 *    排序行为钉（真跑 buildExplorerTree：文件夹优先・大小写不敏感）・防御跳过・树收放
 *    （openByDefault＋remount）・truncated 诚实注（data-workbench-truncated＋复用 Home 同款措辞键）。
 *    ⑤ 随形态改判四处（平铺 map 钉→合成器钉・节头计数列出数→真 total・'更多'→'更多…'・
 *    状态栏 .length→.sources.length），改判 why 都在 ⑤ 内原地注。
 *  ⑨ R369 扩钉：explorer 文件操作（VS Code explorer 对表——R368 四颗 RPC 的消费端正主）——
 *    树行右键菜单（新建/重命名/删除/复制路径）＋节头动作钮（空节/空态也有真入口）＋四颗 bridge fn
 *    真调用点＋菜单按节点种类分流（文件夹四项/叶子三项・R241 稳定锚）＋⛔ window.confirm/prompt/alert
 *    负钉＋删除确认诚实措辞（快照真话・无恢复入口・目录颗数「至少」口径）＋错误脸（6s 自退）＋
 *    展开态保持（openDirs 台账 Set・onToggle 记账・initialOpenState 铺底・换代 ref 幂等重放）＋
 *    复制路径（projectRoot 拼绝对路径・剪贴板双路・失败进错误脸）。
 *    ⑤ 随形态再改判一处（节头单颗 button→div＋动作钮——折叠钮降为 .ide-sec-head-toggle），原地注 why。
 *  ⑩ R370 扩钉：源码写链（审查 P0-2「IDE 连 Ctrl+S 都没有」的正主）——脏标记（savedVersionId 基线
 *    ＝model 版本号唯一真源＋onDidChangeModelContent 对比＋tab 标题 `● ` 前缀＋存干净回基名＋
 *    ⛔ React state 拼 dirty 布尔）＋Ctrl+S（window keydown 照 CanvasApp Ctrl+F 挂法・输入面让路・
 *    活动 tab 才接枪・干净 no-op）＋存盘链（bridgeWriteTextFile 覆盖写・snapshot 回执 transient・
 *    失败错误脸＋失败路径⛔ 碰基线/洗标题）＋先存后编（requestIdeOpen 前的保存分支——⛔ 静默编旧文）
 *    ＋改名联动（ExplorerOps onSourceRenamed 回调→IdeShell retarget 源码格/画布格・树去重按
 *    params.path 认格）。
 *    ⑤ 随形态再改判两处（readOnly:true→false＝「只读格」钉改判——why＝R370 写链接通，只读是 R367
 *    的诚实中间态；语言分流抽 langOf 主人），原地注 why。
 *  ⑫ R376 扩钉：AI 面板 assistant-ui 全套（R354 用户裁决②「AI 面板＝assistant-ui 全套：custom
 *    runtime 接现有 agent NDJSON 事件流；流式 markdown/工具调用卡片用现成组件」）——AIPanel.tsx
 *    在场＋IdeShell AI 栏整颗换装（保持瘦）＋assistant-ui 两颗依赖真用上＋runtime 桥形状
 *    （useLocalRuntime＋ChatModelAdapter＋getAgentHost().run＋onEvent 喂块＋NDJSON 六型翻译）＋
 *    流式 markdown（MarkdownTextPrimitive）＋工具卡（tools.Fallback 现成位）＋HITL 边界
 *    （在途审批状态行读 pendingApprovals 指路浮卡＋⛔ 重做审批 UI）＋诚实边界（问不出说问不出・
 *    browser 无 runtime 直说・失败 ⚠ 进流——⛔ 假流式）＋占位句退役反钉（en 键随葬）＋
 *    两张脸注（与画布 ChatPanel 同一 agent 通道）＋en 新键。
 *    ⑤ 随形态再改判一处（R363「AI 栏说出真住处＋通道钮」三钉退役→AIPanel 整颗换装钉），原地注 why。
 *  ⑫ R377 扩钉（本刀，R376 在册两条 P2 尾巴）：后端下拉搬进壳面板（「谁在答」行旁——选项＝名册
 *    真值 status.agent.rows・available 照实标・切换＝getAgentHost().configure 既有通道〔ChatPanel
 *    同款 agentConfig〕・成功后再读一次 status〔⛔ 轮询〕・「下一轮生效」真语义注在场）＋
 *    file_edit 诚实内容卡（全文进 result〔翻译层⛔ 截 600〕＋展开/收起全文 toggle＋isVerilogPath
 *    域界门槛的「在源码格打开」）＋ideBus 第四档 kind:'src'（IdeShell 抽 openSource 主人——侧栏
 *    激活与总线来件同一颗）＋⛔ 伪造 diff 反钉（file_edit 事件只有新内容没有旧文，对照卡是下一刀
 *    agent 事件扩形的事）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { publishConfigProblems, clearConfigProblems, snapshotConfigProblems, subscribeConfigProblems } from '../../src/app/configProblems';   // R417：活账单例真跑（用完收尾——⛔ 留脏账给别家 describe）
import { panelRelPath } from '../../src/app/TabMenu';   // B5a：复制路径族的路径分流纯函数（真跑）
import { formatWindowTitle } from '../../src/app/TitleBar';   // B5c：窗口标题拼形纯函数（真跑）
import { buildThemeCss, monacoThemeData, THEME_TOKENS, LEGACY_ALIASES } from '../../src/app/themeTokens';   // 批次 A-1：token registry 契约真跑（纯函数——⛔ 依赖 DOM）
import { rustProdDomain } from '../../shared/rustProd';
import { isDomainBridgePath } from '../../shared/verilogDomain';   // 解耦批：读分流域界主人谓词（真跑 + 壳侧⛔私有正则反钉）   // R434／#206：生产域那颗主人（mcpserver／main 那种交错档⛔ 再读没正文）

const REPO = join(__dirname, '..', '..');
const read = (p: string): string => {
  const f = join(REPO, p);
  expect(existsSync(f), `R362 文件缺席：${p}（被重构掉＝要么同步改本闸，要么恢复文件）`).toBe(true);
  // R368 集成对账：autocrlf=true 的 checkout 会把 merge 落地的文件转成 CRLF（E 刀 worktree LF 合并
  // 进主树当场把 ⑤ 的 `\n` 字面钉炸红）——读入口统一归一 CRLF→LF，尺的判据从此与 checkout 形态无关。
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
};
/** 普查只咬**可执行码**（writeSites 尺同一族教训：退役说明的注释里写着那颗名字，反钉把它当回潮红牌）。 */
const stripComments = (src: string): string => src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

describe('R362／#202：桌面壳 IDE 框架（IdeShell・六区・VS Code 观感・推翻重做）', () => {
  const rs = read('src-tauri/src/main.rs');
  const rsProd = rustProdDomain(rs);
  const rsCode = stripComments(rsProd);
  const protoProd = rustProdDomain(read('src-tauri/src/protocol.rs'));
  const conf = JSON.parse(read('src-tauri/tauri.conf.json'));
  const home = read('src/app/Home.tsx');
  const shell = read('src/app/IdeShell.tsx');
  const tb = read('src/app/TitleBar.tsx');
  const mainTsx = read('src/app/main.tsx');
  const appHtml = read('app.html');
  const css = read('src/index.css');
  const ideCss = read('src/app/ide.css');
  const desktop = read('src/lib/host/desktop.ts');
  const pkg = JSON.parse(read('package.json'));

  it('① 四颗 Tauri command 的 Rust 面＋名册＋菜单退役反钉（command 面 ⛔ RPC 名册）', () => {
    expect(conf.app.windows[0].decorations, 'tauri.conf 摘系统框（decorations:false）').toBe(false);
    // R421／批次⑫-A：dragDropEnabled 必须显式 false——Tauri 缺省 true＝webview 关掉自带拖放处理、
    // 改发 Tauri 自己的 drag-drop 事件（本壳⛔ 消费那颗事件，全仓 grep 无 onDragDropEvent），于是
    // 页内 HTML5 拖拽（react-dnd/arborist 的资源管理器移动/复制）在真窗口里整族起不了拖＝用户报
    // "缺最基本的拖拽"的根因。false＝把拖放交回 webview，页内 DnD 复活（浏览器假宿主测不到这颗，
    // 由本配置钉＋r421 产品腿两半合证）。
    expect(conf.app.windows[0].dragDropEnabled, 'tauri.conf 缺 dragDropEnabled:false——缺省 true 会掐死资源管理器页内拖拽（r421 根因）').toBe(false);
    // R453（2026-11-13 用户报障「pnpm app 无任何弹窗」）：主仓配置的窗 ⛔ visible:false——
    // 1c6b66c 把红队低打扰纪律（SECURITY_ATTACK_SUITE §三-9：worktree 本地补丁 visible:false
    // 不入库）越权写进了主仓配置，又同时剔掉 window-state 插件的 VISIBLE 还原（唯一事实上的
    // 亮窗路）⇒ 全仓无人调 show() ⇒ 11-08 22:06 起每次 pnpm app／生产起跑＝窗建了但永隐
    // （进程活、RPC 照跑、用户看不见）。修＝主仓配置回可见（缺省 true）；红队零窗照旧走
    // worktree 本地补丁，纪律不破。
    expect(conf.app.windows[0].visible, '主仓窗口配置 visible:false＝产品窗永隐（R453 报障根因）——红队零窗纪律走 worktree 本地补丁 ⛔ 进主仓配置').not.toBe(false);
    // vvh_open_project：root 缺席＝挑目录框；在场＝直开那颗。R666f（D-h）：带根臂的错走 Err 回执（⛔ 原生框＋静默 void）。
    expect(rsProd, 'command 本体（#[tauri::command] 直接压在 fn 上）').toContain('#[tauri::command]\nfn vvh_open_project');
    expect(rsProd, 'root=None 分支委托给菜单同款 open_project').toMatch(/let Some\(dir\) = root else \{\s*open_project\(window\);\s*return Ok\(\(\)\);\s*\};/);
    expect(rsProd, 'root 在场臂的错误走回执（决策主人 catch 折 openError；⛔ dialog 双脸）').toContain('fn vvh_open_project(window: tauri::WebviewWindow, root: Option<String>) -> Result<(), String>');
    expect(rsProd, '不在盘上的目录当面拒（⛔ 静默无操作）').toContain('if !path.is_dir()');
    // vvh_recent_projects 与 vvh_window_control 两颗 command 本体。
    expect(rsProd, '最近工程 command 本体').toContain('#[tauri::command]\nfn vvh_recent_projects(app: tauri::AppHandle) -> Vec<String>');
    expect(rsProd, '窗口控制 command 本体（原生尺寸与三颗操作各答各的错）').toContain('#[tauri::command]\nfn vvh_window_control(\n    window: tauri::WebviewWindow,\n    op: String,\n    width: Option<f64>,\n    height: Option<f64>,\n) -> Result<(), String> {');
    expect(rsProd, '三颗操作的分发（minimize/maximize[含还原]）').toContain('"minimize" => window.minimize()');
    expect(rsProd, '原生 resize 走窗口主人而不是 Chromium Browser 域').toContain('"resize" =>');
    expect(rsProd).toContain('"close" => window.close()');
    // 挂进 handler 名册那颗⛔ 再钉名单字面（R413 给 DESK_LOCAL_RPC 去化石是同一课，这次轮到自己：
    // Agent 地基线批②添了 checkpoints/rewind/models 三颗，七颗字面尾巴当场变红——而尺本来要问的是
    // 「定义了的名字全挂进名册」，字面把它错变成"名单不许再加东西"，每次加员都得先来改尺）。
    // 两头各问各的：① 三档里每颗 #[tauri::command] 定义都在名册里（漏挂＝那颗入口点了没反应）；
    // ② 名册里每颗名字都真有定义（过期登记）。颗数下限针：⛔ 正则失配⇒两边都空⇒相等⇒绿。
    const cmdNames = (src: string) => [...src.matchAll(/#\[tauri::command(?:\([^\)]*\))?\]\s*(?:pub\s+)?(?:async\s+)?fn\s+([a-z_0-9]+)/g)].map((m) => m[1]);
    const handlerNames = (src: string) => {
      const m = /generate_handler!\[([^\]]*)\]/.exec(src);
      return m ? m[1].split(',').map((x) => x.trim().replace(/^[A-Za-z_0-9]+::/, '')).filter(Boolean) : [];
    };
    const definedCmds = [...cmdNames(rsProd), ...cmdNames(rustProdDomain(read('src-tauri/src/agent.rs'))), ...cmdNames(rustProdDomain(read('src-tauri/src/agent_oc.rs'))), ...cmdNames(protoProd)];
    const handlerList = handlerNames(rsCode);
    expect(handlerList.length, '名册抽取失败（generate_handler 形状变了要同步改本闸）').toBeGreaterThanOrEqual(10);
    expect(definedCmds.length, 'command 定义抽取失败（属性/可见性写法变了要同步改本闸）').toBeGreaterThanOrEqual(10);
    expect(definedCmds.filter((n) => !handlerList.includes(n)), '定义了却⛔ 挂进 handler 名册＝那颗入口点了没反应').toEqual([]);
    expect(handlerList.filter((n) => !definedCmds.includes(n)), '名册挂了⛔ 不存在的 command（过期登记＝这轮名单在说谎）').toEqual([]);
    // command 面 ⛔ 混进 RPC 名册（名册是两壳镜像的对账锁——桌面本地窗操作进名册＝VS Code 那头被迫答"不支持"）。
    for (const c of ['vvh_open_project', 'vvh_recent_projects', 'vvh_window_control', 'agent_oc_reply', 'agent_oc_abort']) {
      expect(protoProd.includes(c), `${c} 混进了 protocol.rs 的 RPC 名册`).toBe(false);
    }
    // 原生菜单退役反钉（decorations off 后没地方住——自绘菜单与原生菜单双栏叠罗汉）。
    expect(rsCode.includes('app.set_menu'), '原生菜单（set_menu）回潮').toBe(false);
    expect(rsCode.includes('on_menu_event'), '菜单事件监听回潮——没有主人的事件').toBe(false);
    expect(rsCode.includes('SubmenuBuilder'), '原生菜单构建器残留（死 import/死码）').toBe(false);
    // UI-01：三颗窗口钮统一走 ctx.windowControl（close 由 IdeShell 落脏格守卫），
    // TitleBar 不再自己摸 desktopInvoke。
    expect(tb, '前端走 ctx 窗口控制（minimize）').toContain("ctx.windowControl('minimize')");
    expect(tb).toContain("ctx.windowControl('maximize')");
    expect(tb).toContain("ctx.windowControl('close')");
    expect(shell, 'close 落脏格守卫（⛔ 直呼宿主 close）').toContain("if (op === 'close') { void requestWindowClose(); return; }");
  });

  it('② 最近工程真存储（环形 10・去重提最前・滤消失）＋与 boot 单值档分档＋cargo 口径在场', () => {
    expect(rsProd, '清单档名（环形 10 颗）').toContain('config_dir.join("recent-projects.json")');
    expect(rsProd, '帽常量').toContain('const RECENT_PROJECTS_CAP: usize = 10;');
    expect(rsProd, '推入＝去重提最前＋裁帽').toContain('list.retain(|p| p != &opened);');
    expect(rsProd, '消失的颗当场滤掉（清单说的每颗都真开得出来）').toContain('.filter(|p| PathBuf::from(p).is_dir())');
    expect(rsProd, 'spawn 主人里单值与清单各落各的档').toMatch(/save_last_project\(&dir, &opened\)\s*\.err\(\)\s*\.or_else\(\|\| push_recent_project\(&dir, &opened\)\.err\(\)\)/);
    expect(rsProd, 'boot 单值档名原样').toContain('config_dir.join("last-project.json")');
    expect(rsProd, 'load_last_project 的 is_dir 防消失口径原样').toContain('path.is_dir().then_some(path)');
    const bootPin = rsProd.match(/fn load_last_project\(config_dir: &Path\) -> Option<PathBuf> \{[\s\S]*?\n\}/)?.[0] ?? '';
    expect(bootPin.includes('recent'), 'load_last_project 被塞进了 recent 的逻辑——分档判被绕开').toBe(false);
    // cargo 侧口径测试在场（环形・去重・帽・滤消失四条一钉）。
    expect(rs, 'cfg(test) 区的口径测试').toContain('fn recent_projects_ring_dedupes_caps_and_prunes_missing()');
    expect(rs, '去重提最前断言').toContain('最近＝最前，重复颗提位而⛔ 双记');
    expect(rs, '帽断言').toContain('清单长度压在帽上');
  });

  it('③ spawn_project 单主人（开新窗那半段恰 2 调用点・记住工程恰 1 处）', () => {
    expect(rsProd, '抽取出的主人本体在场').toMatch(/fn spawn_project\(\s*window: &tauri::WebviewWindow,\s*opened: PathBuf,\s*launch: ProjectLaunch,\s*\)/);
    const calls = rsProd.match(/spawn_project\(&window, /g) ?? [];
    expect(calls.length, `spawn_project 调用点应恰 2 处（直开＋挑目录回调），现读 ${calls.length}`).toBe(2);
    expect(rsProd.match(/save_last_project\(&dir, &opened\)/g)?.length, 'save_last_project 调用应只此 1 处（主人内）').toBe(1);
    expect(rsProd.match(/project_command\(&executable, &opened\)\s*\.spawn\(\)/g)?.length, 'project_command().spawn() 应只此 1 处（主人内）').toBe(1);
  });

  it('④ 欢迎格（Home）数据链与锚一颗不少（四颗桥读数・data-home-* 全锚・最近工程区）', () => {
    // 数据链：清单/状态桥读数（⛔ 硬编码假树＝假权威老病灶）。
    expect(home).toContain('bridgeListSources');
    expect(home).toContain('bridgeListDocs');
    expect(desktop, 'desktopInvoke 的主人（__TAURI__ 访问收口处；带回传）').toContain('export function desktopInvoke<T = void>(name: string, args?: Record<string, unknown>): Promise<T | undefined> {');
    // 主入口两颗（R355→批次⑭）：都走那颗共用开窗决策臂（openProjectWindow 带 root；在哪扇窗＝window.openFoldersInNewWindow 说了算）。
    // R667sh：三口已收进唯一开窗臂 openProject（带忙碌闩/回执/错误脸），JSX 不再直呼决策臂；
    // 决策臂仍在臂内被 await。按「入口只调 openProject ＋ 臂内真调 openProjectWindow」两跳钉。
    expect(home).toContain('void openProject()');
    expect(home).toContain('void openProject(plainPath(rootPath))');
    expect(home).toContain('reportOpen(await openProjectWindow(root))');
    expect(home).toContain('data-home-open-folder');
    expect(home).toContain('data-home-reopen-root');
    expect(home).toContain('isDesktopShell() && (');
    expect(home).toContain('{rootPath && (');
    expect(home).toContain('const [rootPath, setRootPath] = useState<string | null>(null);');
    // 最近工程区（R357：真读数・空清单不画・行点击直开・显示帽 5 颗）。
    expect(home, '清单读数走 command 面').toContain("desktopInvoke<string[]>('vvh_recent_projects')");
    expect(home, '读数守卫（⛔ 拿非数组当清单）').toContain('Array.isArray(r) ? r : []');
    expect(home, '空清单不画（⛔ 编历史）').toContain('{recent && recent.length > 0 && (');
    expect(home, '行点击＝走那颗共用开窗臂（带 root；批次⑭）').toContain('void openProject(plainPath(r))');
    expect(home, '最多列 5 颗（10 颗环形清单的显示帽）').toContain('recent.slice(0, 5)');
    expect(home, 'basename/plainPath 同源 openRecent（B45 收编——「打开最近的工程…」共用⛔ 两份）').toContain("import { plainPath, baseNameOf as baseName } from './openRecent';");
    expect(home).toContain('<span className="recent-name" title={baseName(r)}>{baseName(r)}</span>');
    expect(home).toContain('<span className="recent-path" title={r}>{r}</span>');
    // 两栏结构（R358：左＝开始/最近，右＝内容卡——VS Code Get Started 形）。
    expect(home).toContain('className="welcome-cols" data-home-cols');
    expect(home).toContain('className="welcome-left" data-home-col-start');
    expect(home).toContain('className="welcome-right" data-home-col-content');
    expect(home).toContain('className="welcome-head"');
    // 锚的连续性：data-home-* 全锚（R355–R358 的一颗不少；data-home-workbench 随双态路由退役）。
    for (const anchor of [
      'data-home-cols', 'data-home-col-start', 'data-home-col-content',
      'data-home-hero', 'data-home-open-folder', 'data-home-reopen-root',
      'data-home-init', 'data-home-init-note', 'data-home-init-none',
      // R411（示例画廊）与 R413（工程根那层）的锚补进这份名册：这颗尺保的是"活闸族/tauriMirror
      // 咬着的那颗锚不许被顺手删"——新脸不入册＝改天删掉也没人喊。
      'data-home-examples', 'data-home-example', 'data-home-examples-note',
      'data-home-reveal-dir', 'data-home-reveal-note',
      'data-home-recent', 'data-home-recent-item',
      'data-home-config', 'data-home-root', 'data-home-count', 'data-home-more', 'data-home-truncated', 'data-home-list-error',
    ]) {
      expect(home.includes(anchor), `欢迎格锚被弄丢：${anchor}（活闸族/tauriMirror 咬着）`).toBe(true);
    }
    // 旧形反钉：「应用官网」那套按钮语言⛔ 回潮。
    expect(home.includes('btn-primary'), '旧 .btn-primary 大按钮回潮').toBe(false);
    expect(home.includes('btn-ghost'), '旧 .btn-ghost 回潮').toBe(false);
  });

  it('⑤ IDE 框架六区＋侧栏交互：dockview/arborist 真用上・真数据树・可拖宽・折叠节・真功能钮', () => {
    // 库真用上（⛔ 只装不用）。
    expect(pkg.dependencies['dockview-react'], 'dockview-react 在 deps').toBeTruthy();
    expect(pkg.dependencies['react-arborist'], 'react-arborist 在 deps').toBeTruthy();
    expect(pkg.dependencies['@vscode/codicons'], '@vscode/codicons 在 deps（VS Code 同款图标字体）').toBeTruthy();
    expect(shell, 'DockviewReact 组件真被渲染').toContain('DockviewReact className="dockview-theme-vs"');
    expect(shell, 'dockview 主题样式真被引入').toContain("import 'dockview-react/dist/styles/dockview.css'");
    expect(shell, '虚拟化树用 react-arborist（4-① 后真身在统一树——IdeShell 只挂 UnifiedTree 实例）')
      .not.toContain("from 'react-arborist'");
    expect(read('src/app/UnifiedTree.tsx'), 'react-arborist 消费端（统一树）').toContain("from 'react-arborist'");
    // R421／批次⑫-A③：dnd peer 接线搬家——HTML5Backend 上提 main.tsx 根 DndProvider（拖源与编辑区
    //   落点共用同一 manager，两颗 Provider 的 monitor 互不通信＝拖到编辑区没反应的根因）；壳侧改用
    //   useDrop/useDragDropManager（从 'react-dnd'）。两处各钉各的，⛔ 只看一处漏另一处。
    expect(shell, 'arborist 的 dnd peer 真接上（壳用 useDrop/useDragDropManager）').toContain("from 'react-dnd'");
    expect(mainTsx, 'R421：HTML5Backend 真被根 Provider 引入').toContain("from 'react-dnd-html5-backend'");
    expect(mainTsx, 'R421：DndProvider 真包住 IdeShell').toContain('<DndProvider backend={HTML5Backend}><IdeShell /></DndProvider>');
    // 六区锚（标题栏在 TitleBar・活动栏/侧边栏/编辑区/AI 辅助栏/状态栏在 IdeShell）。
    for (const anchor of ['data-workbench-root', 'data-workbench-activitybar', 'data-workbench-sidebar', 'data-workbench-editor', 'data-workbench-ai', 'data-workbench-statusbar']) {
      expect(shell.includes(anchor), `六区锚缺：${anchor}`).toBe(true);
    }
    // 欢迎格＝Home 整颗复用（欢迎页的锚一颗不少）。
    expect(shell, '欢迎格＝Home 整颗复用').toContain('<Home />');
    // R364：源码格＝Monaco 编辑器本体（VS Code 的编辑器——行号/真语法/minimap 全由真件出，
    // R363 手搓四色权宜退役）。动态 import＝欢迎页首屏零增量（源码格开了才载）。
    expect(pkg.dependencies['monaco-editor'], 'monaco-editor 在 deps').toBeTruthy();
    expect(shell, 'Monaco API 动态载入（首屏零增量）').toContain("await import('monaco-editor/editor/editor.api.js')");
    expect(shell, 'Verilog 语言注册（monaco 0.57 definitions 路径——.v/.sv 双 id 同源 tokenizer）')
      .toContain("await import('monaco-editor/languages/definitions/systemverilog/register.js')");
    expect(shell, 'editor worker 配齐（无 worker＝unicode 高亮那族功能暗病）')
      .toContain("await import('monaco-editor/editor/editor.worker.js?worker'");
    // R370 改判（旧钉「只读格（⛔ 可编辑的假编辑器）」＝readOnly:true）：why＝R370 写链接通（可编辑
    // ＋脏标记＋Ctrl+S 落盘——见 ⑩），只读是 R367 的诚实中间态不是永久需求；「假编辑器」那一半判据
    // 仍由 Monaco 真件钉（语言注册/主题/worker）与手搓词表/切词器负钉承着，只读那一半随形态退役。
    // R415 半格回改（⛔ 当成"只读回潮"）：`.vv` 族那几颗配置档**确实**只读——写侧那颗跳目录闸整棵 `.vv/` 挡着
    // （审计账＋授权档同一棵树，R390 补闸原文），给一张存不下来的可编辑脸＝让人按下 Ctrl+S 才吃错。
    // 判据因此从"⛔ 有 readOnly:true"改成"只读由 isReadonlyConfigDoc 定，别的档一律可编辑"。
    expect(shell, '只读那颗由域界主人定（⛔ 写死 true/false——两处各写一遍会漂）').toContain('readOnly: isReadonlyConfigDoc(path),');
    expect(stripComments(shell).includes('readOnly: true'), '全域只读格回潮（R370 改判后⛔ 复辟；只读只许发给那两颗配置档）').toBe(false);
    // R370 改判：语言分流判据抽成 langOf 主人（建格与改名重指共用一颗——⛔ 两处各写一遍）。
    // 体验走查卷五 U5b：分流扩到"按后缀各归各位"（.md/.json 状态栏不再谎报 Verilog）——
    // 钉形随块体新语，但语义不放宽：sv 分流、verilog 归位、md/json 归位三判据缺一不可。
    expect(shell, '语言分流（.sv/.svh 走 systemverilog 注册——R370 抽 langOf 主人）').toContain("/\\.(sv|svh)$/i.test(p)) return 'systemverilog'");
    expect(shell, '.v 归 verilog（U5b 扩面后旧语义仍在）').toContain("/\\.v$/i.test(p)) return 'verilog'");
    expect(shell, '.md 不再谎报 verilog（U5b）').toContain("/\\.md$/i.test(p)) return 'markdown'");
    expect(shell, '.json 归位 json 高亮（U5c 手工 tokenizer・⛔ 服务件——worker 分流实测咬 r402 钉）').toContain("monaco.languages.register({ id: 'json' })");
    expect(read('src/app/workbenchFocus.ts'), '读数簇缺席的时序缝已补（U13 register 发 notify）').toContain('if (id === activeId) notifyFocus();');
    expect(shell, '其余后缀（含 .json）明文诚实回退（⛔ 谎报 verilog）').toContain("return 'plaintext'");
    expect(shell, 'dockview 面板尺寸跟随（automaticLayout）').toContain('automaticLayout: true,');
    expect(shell, 'Dark+ 对表主题').toContain("defineTheme('vv-dark'");
    expect(shell, 'Light+ 对表主题').toContain("defineTheme('vv-light'");
    expect(read('src/app/themeTokens.ts'), 'Dark+ 注释对表色（批次 A-1：值表迁 registry）').toContain("foreground: '6A9955'");
    expect(read('src/app/themeTokens.ts'), 'Light+ 注释对表色（批次 A-1：值表迁 registry）').toContain("foreground: '008000'");
    expect(shell, '编辑器卸载即销毁（⛔ 挂后台泄漏）').toContain('ed?.dispose();');
    expect(shell, '主题档位跟随（MutationObserver 盯 dataset 切 Monaco 主题）').toContain("attributeFilter: ['data-ide-theme']");
    expect(shell.includes('VERILOG_KEYWORDS'), '手搓 Verilog 词表回潮（Monaco 真语法在位——词表＝假装权威）').toBe(false);
    expect(shell.includes('tokenizeSource'), '手搓切词器回潮').toBe(false);
    expect(shell.includes('vv-srcline'), '手搓行号栏 JSX 回潮').toBe(false);
    // AI 辅助栏＝AIPanel 整颗（R376 改判：assistant-ui 真对话面转正——R363 的占位句「AI 助手住在
    // 电路画布里」与独苗通道钮随裁决②退役；改判 why 与新形全钉移师⑫，⑤ 只钉结构位与整颗换装）。
    expect(stripComments(shell), 'AI 栏＝AIPanel 整颗（R376 改判——占位句/独苗钮退役）').toContain('<AIPanel />');
    expect(shell.includes('AI 面板将从画布的浮动按钮迁入这一栏'), '死占位句回潮（说的迁移没发生＝假话）').toBe(false);
    // R363 两颗层叠根因反钉：下拉被裁（DOM 在场像素缺席的元凶）＋激活 tab 死规则。
    // （负钉只咬**可执行码**——本尺 :24 同族教训：说明注释里写着那名字，反钉把它当回潮红牌。）
    const ideCssCode = stripComments(ideCss);
    expect(ideCssCode.match(/\.ide-titlebar \{[^}]*overflow: hidden/s), '标题栏 overflow:hidden 回潮（下拉又被整块裁掉）').toBe(null);
    // R556（体验轨题库③「设置面⛔ 吃掉 chrome」定案）：让位由**两半**合成——遮罩 inset 让出那 35px・
    // 标题栏层叠位越过遮罩那一档。只钉其一就半坏：inset 放开而 z 仍在遮罩之下＝「文件」下拉画进遮罩
    // 底下开不出来；z 放开而 inset 仍 0＝三颗窗口钮点不动。判据问**关系**（谁压过谁）而⛔ 钉住某颗数字，
    // 档位以后要重排⛔ 逼着回来改这里；旧档 40 另加反钉（退回＝chrome 又被盖，正是本刀治的那颗）。
    const tbZ = Number(ideCssCode.match(/\.ide-titlebar \{[^}]*z-index: (\d+)/s)?.[1] ?? 0);
    const ovZ = Number(ideCssCode.match(/\.ide-settings-overlay \{[^}]*z-index: (\d+)/s)?.[1] ?? 0);
    expect(tbZ, '标题栏层叠位读数拿不到（规则形状变了——本尺与 overflow 那枝同一颗前提）').toBeGreaterThan(0);
    expect(tbZ > ovZ, `标题栏⛔ 浮在设置遮罩之上（现读 tb=${tbZ} overlay=${ovZ}＝下拉与菜单会被遮罩吃掉）`).toBe(true);
    expect(ideCssCode.match(/\.ide-titlebar \{[^}]*z-index: 40;/s), '标题栏档位退回 40（＝又被设置遮罩盖住）').toBe(null);
    expect(ideCssCode, '设置遮罩让出标题栏那 35px（三颗窗口钮＋四颗菜单⛔ 被吃）').toContain('inset: 35px 0 0 0;');
    expect(ideCssCode, '激活 tab 顶线对位覆写（特异性 0,7,0 压过 theme-vs 的隐形顶线族）')
      .toContain('.ide-shell .dockview-theme-vs .dv-groupview.dv-active-group > .dv-tabs-and-actions-container .dv-tab.dv-active-tab { border-top: 1px solid var(--ide-tab-active-top); }');
    expect(ideCssCode.includes('.dv-activegroup-visiblepanel-tab'), '死类回潮（dockview DOM 里没有这类——规则永远不咬）').toBe(false);
    // R364：手搓源码 CSS 退役反钉（死 CSS/死令牌——Monaco 主题接管源码格配色）。
    expect(ideCssCode.includes('.vv-srcline'), '手搓行号 CSS 残留（死 CSS）').toBe(false);
    expect(ideCssCode.includes('--vv-tok-'), '手搓四色令牌残留（死令牌）').toBe(false);
    // 侧栏树数据来自宿主清单桥＋激活分流（src:→只读格/doc:→doc.html 编辑器主人）。
    expect(shell).toContain('bridgeListSources().then((r: SourcesList)');
    expect(shell).toContain('bridgeListDocs().then((r: DocsList)');
    expect(shell).toContain('bridgeReadSource(path)');
    expect(shell).toContain('bridgeOpenDoc(');
    // 4-① 改判：激活分流迁统一树（行双击/激活经 props 回调委 openSource/openDoc——⑤/⑫j 已钉接线）；
    // 旧**树** id 前缀分流（onActivate 的 src:/doc: 截参数族——面板 id 的 src: 域是另一本账，照旧活）
    // 与 buildExplorerTree 平铺合成族随懒加载换代整族退役——负钉咬回潮（⛔ 咬面板 id 域的钝钉）。
    expect(shell.includes('const onActivate'), '旧树激活分流族回潮（统一树 props 回调已替）').toBe(false);
    expect(shell.includes("openSource(id.slice(4)"), '旧树 id 截参数开格族回潮').toBe(false);
    expect(shell.includes('buildExplorerTree'), 'buildExplorerTree 平铺帽族回潮（懒加载换代后已退役）').toBe(false);
    // 可拖宽度：夹紧主人＋localStorage 记住＋pointer capture＋CSS var。
    // R366 校准（VS Code 源码实测值）：min 170＝sidebarPart.ts:48 minimumWidth；默认 300＝layout.ts:2879 持久化缺省。
    expect(shell, '夹紧域常量（min 170＝VS Code sidebarPart.ts:48）').toContain('const SIDE_MIN = 170, SIDE_MAX = 480;');
    expect(shell, '夹宽单主人').toContain('const clampSide = (w: number) => Math.min(SIDE_MAX, Math.max(SIDE_MIN, w));');
    expect(shell, '侧栏默认宽（VS Code layout.ts:2879 默认 300）').toContain('const [sideWidth, setSideWidth] = useState(300);');
    expect(shell.includes('SIDE_MIN = 180'), '旧夹紧下界 180 回潮（VS Code 实测 min 170）').toBe(false);
    expect(shell, '宽度记忆键（UI 临时态——与 last-project.json〔工程态〕分档）').toContain("const SIDE_WIDTH_KEY = 'vvh.wb.sideWidth';");
    expect(shell, '读档夹紧回放').toContain('setSideWidth(clampSide(v));');
    expect(shell, '拖拽手柄锚（pointer capture 跟手）').toContain('data-workbench-side-resizer');
    expect(shell, 'pointer capture（拖出侧栏外也跟手）').toContain('e.currentTarget.setPointerCapture(e.pointerId);');
    // R466⑪ 改判：拖拽换手随位——左位＝宽＝光标−活动栏（48＝活动栏宽）；右位＝侧栏右缘贴窗缘，
    // 宽＝窗宽−光标。旧钉（恒 `clampSide(e.clientX - 48)`）随侧栏可换位退役，判据原地换代。
    expect(shell, '拖拽实时夹紧（换手随位：左位右移加宽/右位左移加宽）').toContain('const delta = sideRight ? st.startX - e.clientX : e.clientX - st.startX;');
    expect(shell, '拖拽实时夹紧（起点宽＋delta，⛔ 再算绝对几何）').toContain('st.nextW = clampSide(st.startW + delta);');
    expect(shell, '拖拽期只改 CSS var（R1041：⛔ 每帧 setState）').toContain("rootRef.current?.style.setProperty('--ide-side', `${Math.round(st.nextW)}px`);");
    expect(shell, '落盘最新值（松手提交真值，⛔ 渲染快照）').toContain('setSideWidth(finalW);');
    expect(shell).toContain('localStorage.setItem(SIDE_WIDTH_KEY, String(Math.round(finalW)));');
    // R592／#30 改判（同上面 R466⑪ 那条先例：判据不变，字面随形换代）：下发的值换成**落位后**那颗——
    // 窄窗下外层侧栏按「宿主保底 239」封顶（`sideColumnFit`），而**用户的档⛔ 动**（`sideWidth` 仍是落盘正本，
    // 上面「读档夹紧／拖拽实时夹紧／落盘最新值」三钉原样守着）。旧字面（吃 sideWidth）在此退役＝⛔ 回潮。
    expect(shell, '宽度经 CSS var 下发（R592：吃 sideFit.width＝落位值）').toContain("rootRef.current?.style.setProperty('--ide-side', `${Math.round(sideFit.width)}px`);");
    expect(shell, '旧形回潮：CSS var 直吃用户的档＝窄窗封顶被绕开').not.toContain("setProperty('--ide-side', `${Math.round(sideWidth)}px`)");
    // 折叠节（VS Code 侧栏 section 形）＋头部动作区（刷新/折叠全部＝真功能；⛔「更多…」假菜单）。
    // R387 改判：两节→**三节**（'u'＝资源管理器全量懒树、缺省展开＝仿装扩展后缺省视图）——
    // secOpen 四键（B6a 起加 'ol' 大纲节），其余判据（节头 toggle/chevron 形）不随形变。
    // 4-① 改判：三节同吃 UnifiedTree 懒加载实例（旧 renderSection＋buildExplorerTree 平铺帽族退役）——
    // 节开合 state（四节各自：R387 三节 u/src/doc，B6a 起 +ol；B82〔56f748a〕起初值改记忆回放——
    //  钉随改判：函数形初值＋readChromeMemory 在引）与折叠全部钮的判据不随形变。
    expect(shell, '节开合 state（四节各自——R387 三节 u/src/doc，B6a 起 +ol）').toContain('const [secOpen, setSecOpen] = useState(() => {');
    expect(shell, '节开合初值＝记忆回放（B82——⛔ 回潮成硬编码全真）').toContain('readChromeMemory().secOpen');
    expect(shell, '三节同吃 UnifiedTree（懒加载同一颗——①全量②编译域过滤③.djs 过滤）').toContain('<UnifiedTree');
    expect(shell, '②编译源码过滤实例（isVerilogPath——域界主人 ⛔ 第二把尺）').toContain('fileFilter={isVerilogPath} sectionName={t(\'编译源码\')} sectionId="src"');
    expect(shell, '③沙盒文档过滤实例').toContain('fileFilter={(rel) => /\\.djs$/i.test(rel)} sectionName={t(\'沙盒文档\')} sectionId="doc"');
    const ut5 = read('src/app/UnifiedTree.tsx');
    expect(ut5, '节头点击折叠/展开').toContain('className="ide-sec-head-toggle" onClick={onToggleOpen}');
    expect(ut5, 'chevron 旋转态').toContain("'ide-chevron' + (open ? ' ide-chevron-open' : '')");
    expect(ut5, '节头计数＝根层列出数（懒树无全仓 total——截断由 note 行说破）').toContain('<span className="ide-sec-count">{rootCount}</span>');
    expect(ut5, '刷新钮锚（清缓存重取根）').toContain('data-workbench-u-refresh');
    expect(ut5, '折叠全部钮锚（R667aj 并入树节头）').toContain('data-workbench-collapse-all');
    // R387 改判：三节同收放（u/src/doc 三键——见上方节开合 state 那颗改判注）。
    expect(shell, '折叠全部＝树 remount（R667aj：节头钮→collapseTree；⛔ 再 toggle 节开合）').toContain('setTreeEpoch((e) => e + 1)');
expect(shell, 'R455：explorer 档只留①全量树一颗（src/doc 从堆叠退役升独立视图）').not.toMatch(/\u5de5\u7a0b\u76ee\u5f55\u91cc\u8fd8\u6ca1\u6709[\s\S]{0,900}sectionId="src"/);
    expect(shell, 'reload 主人（轮询与刷新钮共用——⛔ 两处各拉一遍）').toContain('const reload = () => {');
    expect(shell, '轮询到位走 reload 主人').toContain('clearInterval(poll);\n      reload();');
    expect(shell, '卸载守卫（轮询与刷新共用一颗）').toContain('const alive = useRef(true);');
    // StrictMode 守卫再武装：main.tsx 包着 <StrictMode>，开发态把 effect 走一遍模拟卸载再重挂——
    // 只挂 cleanup 的 ref 守卫会被那次模拟卸载永久关死（桥读数全部静默丢弃、侧栏永远「读取中…」，R362 实测抓到）。
    expect(shell, 'alive 守卫 effect 体里复位（StrictMode 模拟卸载后重挂回来还能活）')
      .toContain('useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);');
    // R368 改判：负钉从 '更多' 收紧到 '更多…'——节尾诚实注（Home 同款措辞键）合法含「更多」二字，
    // 这颗钉咬的是假菜单标签「更多…」（画在那但点不出真东西），⛔ 误伤诚实注。
    expect(shell.includes('更多…'), '「更多…」假菜单（画在那但点不出真东西）').toBe(false);
    // 状态栏左右分区：左＝工程目录句；右＝真颗数读数（⛔ 编静态数字）。
    expect(shell).toContain('data-workbench-status-counts');
    // 批次⑪-a 真实性复核（改判 R368「状态栏念列出数」）：状态栏念宿主 total（帽前真颗数・与节头
    // 同源——帽咬下去⛔ 少报）；null＝盘点中那张脸（⛔ 报 0 充盘过了）。活证＝r369 [s3] 帽真值证人。
    expect(shell).toContain('statusCountsLabel(sources.total, docs.total)');
    expect(shell, '盘点中 pending 脸（两桥未答⛔ 报 0）').toContain("t('正在盘点工程清单…')");
    // r369 [s1] 同源镜像复核（Rust 线修了他们侧——我侧在案且接线完整）：树内文件操作落盘⇒状态栏
    //  颗数这条树外读数跟着刷——reloadCounts 臂＋onFsChanged 三节同接（⛔ bump uReload 白拉——
    //  树那半已精准失效）。⛔ 回潮成「照念 boot 拍」。
    expect(shell, 'reloadCounts 臂在案（r369 [s1] 同源镜像——树外读数跟刷）').toContain('const reloadCounts = () => {');
    expect(shell.match(/onFsChanged=\{reloadCounts\}/g)?.length, 'onFsChanged 消费＝三节同接（u/src/doc）').toBe(3);
    // R436：M12 把「真落定」的判据从 `dirs.size > 0`（dirs 初始化含 target＝恒真）换成 landed 标志——
    // 那颗标志的语义正本住 explorerTree「M12」格；这里只钉状态栏这条链仍被条件看守（⛔ 回潮成恒刷）。
    expect(ut5, '真落定才点（零成功＝⛔ 空刷状态栏）').toMatch(/if \(landed\) \{\s*\n\s*onFsChanged\?\.\(\);/);
  });

  it('⑥ R362 新判：无双态路由・双主题档位・codicons・垫片原样・scrollable 退役', () => {
    // 双态路由死：main.tsx 直挂 IdeShell（Workbench.tsx ⛔回流・hash 路由 ⛔回潮）。
    expect(mainTsx, 'bootLocale 挂着（渲染前问一次宿主语言）').toContain('bootLocale()');
    expect(mainTsx, 'ide.css 真被加载（html 有了令牌而表没被加载＝白挂）').toContain("import './ide.css';");
    expect(mainTsx, 'IdeShell 直挂（欢迎页是编辑区 tab，⛔ 双态）').toContain('<IdeShell />');
    expect(mainTsx.includes('workbench'), 'hash 双态路由回潮（workbench 字样回流 main.tsx）').toBe(false);
    expect(existsSync(join(REPO, 'src/app/Workbench.tsx')), 'Workbench.tsx 落了盘——双态尸块回流').toBe(false);
    expect(read('vite.config.ts').includes('workbench.html'), '⛔ 长出了新 html 入口（vite 入口表）').toBe(false);
    expect(existsSync(join(REPO, 'workbench.html')), '⛔ workbench.html 落了盘').toBe(false);
    // 双主题：ide.css 令牌表（dark 正本＋light 覆写）＋档位主人（IdeShell 写・app.html 先行脚本读）。
    expect(ideCss, 'codicons 字体表真被引入').toContain("@import '@vscode/codicons/dist/codicon.css';");
    expect(read('src/app/themeTokens.ts'), '亮色令牌覆写面（批次 A-1：值表迁 registry——buildThemeCss 产出）').toContain("html[data-ide-theme='light'] {");
    expect(ideCss, '框架度量（标题栏 35px・主体・状态栏 24px＝R967 命中地板）').toContain('grid-template-rows: 35px minmax(0, 1fr) 24px;');
    expect(ideCss, '侧栏宽度列（可拖・默认 300px＝VS Code layout.ts:2879）').toContain('width: var(--ide-side, 300px);');
    // R366 CSS 校准刀（VS Code 源码实测值——docs/VSCODE_SOURCE_STUDY.md 抄表 1-4 项）：
    // pane 节头高/行高・11px bold・大写（paneview.css:25-43；KEEP IN SYNC paneview.ts:40）。
    // R628：22→24＝全窗点击目标地板（幕 r628-sweep A 族），行高随动。
    const secHeadPin = ideCss.match(/\.ide-sec-head \{[^}]*\}/s)?.[0] ?? '';
    expect(secHeadPin, '.ide-sec-head 块在场').not.toBe('');
    expect(secHeadPin, 'pane 节头 24px 高（R628 点击目标地板・原 VS Code --pane-header-size 22）').toContain('height: 24px;');
    expect(secHeadPin, 'pane 节头 24px 行高').toContain('line-height: 24px;');
    expect(secHeadPin, 'pane 节头 11px（⚠ longhand——`font: 700 11px inherit` 那族 shorthand 混 inherit＝整条被浏览器丢弃，字号/字重静默回退，R366 探针实测抓到）').toContain('font-size: 11px;');
    expect(secHeadPin, 'pane 节头 bold').toContain('font-weight: 700;');
    expect(secHeadPin, 'pane 节头标题大写').toContain('text-transform: uppercase;');
    // tab 形：高 35（theme-vs 后位同名块压成 20px 的要覆写回）＋padding-left 10px＋sizing-fit 定宽 120/min fit-content
    // （editorTabsControl.ts:105-115；multieditortabscontrol.css:117-124,211-215）。
    expect(ideCss, 'tab 高 35 覆写（dockview theme-vs 后位块实值 20px——R366 探针实测破案，R362 误读为 35）')
      .toContain('--dv-tabs-and-actions-container-height: 35px;');
    expect(ideCss, 'tab 字号随基底 13px（theme-vs 后位块压成 11px）').toContain('--dv-tabs-and-actions-container-font-size: 13px;');
    expect(ideCss, 'tab padding-left 10px＋fit 定宽 120px（VS Code multieditortabscontrol.css）')
      .toContain('.ide-shell .dockview-theme-vs .dv-tab { padding-left: 10px; width: 120px; min-width: fit-content; }');
    expect(stripComments(ideCss).match(/\bfont:\s*[^;{}]*inherit[^;{}]*;/), 'font shorthand 混 inherit 回潮（整条被浏览器丢弃＝字号/字重静默回退）').toBe(null);
    // statusbar：12px・tabular-nums・首末贴角 label padding 8px（statusbarpart.css:57-64,87-95）。
    const statusbarPin = ideCss.match(/\.ide-statusbar \{[^}]*\}/s)?.[0] ?? '';
    expect(statusbarPin, '.ide-statusbar 块在场').not.toBe('');
    expect(statusbarPin, 'statusbar tabular-nums（数字读数等宽不跳）').toContain('font-variant-numeric: tabular-nums;');
    expect(statusbarPin, 'statusbar 字号 12px').toContain('font-size: 12px;');
    expect(statusbarPin.match(/padding: 0 12px/), 'statusbar 条级 padding 回潮（首末贴角由 label padding 出）').toBe(null);
    expect(ideCss, '首末贴角 label padding 8px（statusbarpart.css:87-95）').toContain('.ide-status-left span, .ide-status-right span { margin: 0; padding: 0 8px; }');
    expect(ideCss.includes('var(--ide-side, 240px)'), '旧侧栏默认 240px 回潮（VS Code 实测默认 300）').toBe(false);
    expect(shell, '主题档位键（app.html 先行脚本读同一颗——⛔ 白闪）').toContain("const THEME_KEY = 'vvh.ide.theme';");
    expect(shell, '亮色档位挂 dataset（令牌表跟着走）').toContain("html.dataset.ideTheme = 'light';");
    expect(shell, '切完即落盘（下次开窗不闪）').toContain('localStorage.setItem(THEME_KEY, next);');
    expect(appHtml, '先行脚本读同一颗档位键').toContain("localStorage.getItem('vvh.ide.theme')");
    // 图标＝codicons（app 壳四文件 ⛔ lucide）；窗口控制/主题/搜索都是真 codicon 类名。
    for (const p of ['src/app/IdeShell.tsx', 'src/app/TitleBar.tsx', 'src/app/Home.tsx', 'src/app/main.tsx']) {
      expect(read(p).includes("from 'lucide-react'"), `${p} 还在混 lucide 图标（app 壳＝codicons 一族）`).toBe(false);
    }
    expect(tb, '窗口控制＝codicons（chrome-*）').toContain('codicon codicon-chrome-minimize');
    expect(tb).toContain('codicon codicon-chrome-close');
    expect(tb, 'command center＝codicon search').toContain('codicon codicon-search');
    expect(shell, '活动栏＝codicons（资源管理器）').toContain('codicon codicon-files');
    expect(shell, '活动栏＝codicons（AI 面板）').toContain('codicon codicon-hubot');
    expect(shell, '活动栏栏底＝codicons（主题切换）').toContain('codicon codicon-color-mode');
    // 标题栏：拖拽＝手动 startDragging（R380 改判——drag-region 只看 e.target 本身，标题栏被三块子件
    // 铺满 ⇒ 可拖面≈0，用户实测拖不动；startDragging 是一次性原生调用，旧「mousedown 自写拖拽丢
    // mouseup」的顾虑不适用于它——那是指自己追 move 的写法）。
    expect(tb, '标题栏拖拽＝startDragging（抓交互件外任意点）').toContain('getCurrentWindow().startDragging()');
    expect(tb, '拖拽排除交互件（closest 门）').toContain("el.closest('button, .tb-menu, .tb-dropdown, [data-titlebar-command-center], a, input, select, textarea')");
    expect(tb, '双击空白 toggle 最大化（经 ctx 守卫）').toContain("ctx.windowControl('maximize')");
    expect(tb, '菜单只有真功能（键带助记符避开共享词表「文件」）').toContain("menu('file', t('文件(F)'), fileMenu)");
    expect(tb, '查看菜单（真 toggle＋切换主题）').toContain("menu('view', t('查看(V)'), viewMenu)");
    // R381 改判：command center 从死 div 变真钮——点击开命令面板（R359「⛔ 假可点」的历史随 cmdk 落地翻案）。
    expect(tb, 'command center＝真钮开命令面板（R381）').toContain("onClick={onOpenPalette}");
    expect(tb.includes('命令面板在 P1 接入 cmdk 后可用'), '死占位 title 退役（⛔ 回潮）').toBe(false);
    // 批次 A1：两级菜单不再手写数组——TitleBar＝注册表投影（项/勾态/分节线住名册 definitions.ts）。
    expect(tb, '「文件」菜单＝注册表派生').toContain("toMenuEntries('file', ctx)");
    expect(tb, '「查看」菜单＝注册表派生').toContain("toMenuEntries('view', ctx)");
    // 2026-11-06（DT-2 C 路实锤的修）：TitleBar 工程名必须订 root-swapped 事件腿——起手 poll-once
    // 只管「桥亮那拍」，换根后不订＝永远念旧根名（用户裁决的缺陷③）。摘掉订阅支＝本钉红。
    expect(tb, '换根订阅在场（root-swapped ⇒ bridgeStatus 重读＋setRootPath）').toContain("d.kind !== 'root-swapped'");
    expect(tb, '换根后重读桥（⛔ 靠整页 reload 掩盖）').toMatch(/root-swapped'[\s\S]{0,200}bridgeStatus\(\)/);
    const defsMenu = stripComments(read('src/app/commands/definitions.ts'));
    expect(defsMenu, '打开工程入口在册（file 组真 RPC 走 ctx）').toContain("run: (ctx) => ctx.openProject()");
    expect(defsMenu, '资源管理器 toggle 勾态咬 ctx.sideOpen').toContain('isChecked: (ctx) => ctx.sideOpen');
    expect(defsMenu, 'AI 面板 toggle 勾态咬 ctx.auxOpen').toContain('isChecked: (ctx) => ctx.auxOpen');
    expect(defsMenu, '主题入口在册（view 组尾段）').toContain("run: (ctx) => ctx.toggleTheme()");
    // app.html：垫片字节原样（tauriMirror 闸②逐字钉同一块）＋scrollable 退役（IDE 全视口，面板内滚）。
    expect(appHtml, '垫片 vvh_request 桥未动').toContain("invoke('vvh_request'");
    expect(appHtml, '垫片 vvh-message 监听未动').toContain("listen('vvh-message'");
    expect(appHtml.includes('class="scrollable"'), 'scrollable 类回潮（滚动已收进 .vv-welcome 面板）').toBe(false);
    expect(css.includes('html.scrollable'), 'scrollable 分流规则残留在 index.css（死 CSS）').toBe(false);
    expect(css.includes('.workbench {'), '旧工作台样式残留在 index.css（死 CSS——现居 ide.css 的 .ide-* 作用域）').toBe(false);
    expect(css.includes('.titlebar {'), '旧标题栏样式残留在 index.css（死 CSS）').toBe(false);
    expect(css.includes('body.wb-full'), '旧 wb-full 形态类残留（死 CSS）').toBe(false);
  });
});

/**
 * R367／#202 扩钉（钉七面之⑦）：壳内画布/文档面板＋事件总线＋惰性全局。
 * 四把并行刀的对账尺——判据照 R367 契约写，实现落地后主控对账跑绿：
 *   a 壳内面板（CanvasApp/DocApp 进 dockview）・b 事件总线 ideBus・c location.href 反钉・
 *   d 面板单实例・e 惰性全局・f 欢迎页壳内导航・g 主题类统一・h .ide-panel-host。
 */
describe('R367／#202：壳内画布/文档面板・事件总线・惰性全局（钉七面之⑦）', () => {
  const shell = read('src/app/IdeShell.tsx');
  const shellCode = stripComments(shell);
  const home = read('src/app/Home.tsx');
  const homeCode = stripComments(home);
  const homeLinkCode = stripComments(read('src/components/HomeLink.tsx'));
  const appHtml = read('app.html');
  const indexHtml = read('index.html');
  const docHtml = read('doc.html');
  const ideCss = read('src/app/ide.css');
  const verilog = read('src/lib/verilog.ts');
  // ⚠ 两颗 R367 新文件（ideBus.ts/globals.ts）**懒读**——缺席只红消费它的那一格（对账单要逐格红，
  //   ⛔ describe 层读档一刀切死整份尺）；缺席句报 R367 的名字（read 助手的缺席句还是 R362 口径）。

  it('⑦a 壳内画布/文档面板：CanvasApp/DocApp 进 dockview（components 两键・setSrcOverride 同步缝・DocPanel bridgeOpenDoc＋失败脸）', () => {
    expect(shell, "import CanvasApp（../canvas/CanvasApp——画布本体进壳）").toContain("import CanvasApp from '../canvas/CanvasApp'");
    expect(shell, "import DocApp（../doc/DocApp——文档本体进壳）").toContain("import DocApp from '../doc/DocApp'");
    expect(shellCode, 'components 表含 canvas 键（CanvasPanel）').toMatch(/canvas:\s*CanvasPanel/);
    expect(shellCode, 'components 表含 doc 键（DocPanel）').toMatch(/doc:\s*DocPanel/);
    // CanvasPanel：渲染体内**同步**调 setSrcOverride（嵌进面板的窗改不了自己的 location.search，
    // 编译目标由宿主塞内存覆盖值交——必须早于子件首帧/effect，塞进 effect＝覆盖值晚一拍，首帧拿到旧 src）。
    const cpStart = shellCode.indexOf('function CanvasPanel');
    expect(cpStart, 'CanvasPanel 在场（components 的 canvas 键指着它）').toBeGreaterThan(-1);
    // 面板函数体切片：到下一个顶层 function 或 components 表为止（⛔ 把 IdeShell 本体的 effect 算进来）。
    const panelBody = (start: number) => {
      const ends = ['\nfunction ', '\nconst components', '\nexport default function']
        .map((m) => shellCode.indexOf(m, start + 1))
        .filter((n) => n > start);
      return shellCode.slice(start, ends.length === 0 ? shellCode.length : Math.min(...ends));
    };
    const cpBody = panelBody(cpStart);
    const soIdx = cpBody.indexOf('setSrcOverride(');
    expect(soIdx, 'CanvasPanel 调 setSrcOverride（?src= 的免 URL 覆盖缝）').toBeGreaterThan(-1);
    const effIdx = cpBody.indexOf('useEffect');
    expect(effIdx === -1 || soIdx < effIdx, 'setSrcOverride 在渲染体（早于任何 useEffect——塞进 effect＝首帧旧 src）').toBe(true);
    expect(cpBody, "CanvasApp 以 key={src ?? ''} 重挂（src 换＝旧画布整颗卸，⛔ 复用旧实例残图）").toContain("<CanvasApp key={src ?? ''}");
    // DocPanel：effect 调 bridgeOpenDoc（宿主装载文档的原通道收进格内）且失败有错误句脸（⛔ 静默白格）。
    const dpStart = shellCode.indexOf('function DocPanel');
    expect(dpStart, 'DocPanel 在场').toBeGreaterThan(-1);
    const dpBody = panelBody(dpStart);
    expect(dpBody, 'DocPanel effect 调 bridgeOpenDoc').toContain('bridgeOpenDoc(');
    expect(dpBody, 'DocPanel 失败错误句脸（失败落 state 上屏，⛔ 静默白格）').toMatch(/set\w*Err\(/);
    // host.openDoc 对同一路径重开时 updateParameters({path}) 是同值，effect 不会重跑；
    // nonce 是每次显式开档的重载信号（否则 DocApp 停在旧/空文档，sim.* 报 not ready）。
    expect(dpBody, 'DocPanel 读 params.nonce（同路径重开也要重载）').toContain('openNonce');
    expect(dpBody, 'DocPanel effect 依赖 path＋nonce').toMatch(/\}, \[path, openNonce\]\)/);
    expect(shellCode, 'openDoc retarget 带 nonce（同路径重开也强制重载）').toContain('existing.api.updateParameters({ path, nonce: Date.now() })');
    expect(shellCode, 'openDoc 新格 params 带 nonce（首次开档也走同一重载语义）').toContain('params: { path, nonce: Date.now() }');
    // 2026-12-08 真机：宿主每次 init 都重新拨 nonce → DocPanel 重发 bridgeOpenDoc → init 刷屏，
    // 脏文档每拍被当换档、点 X 也被下一拍重开。同路径 init 必须幂等；关格后的迟到 init 要吞。
    expect(shellCode, '宿主 init 同路径幂等（⛔ 每次 init 都 retarget）').toContain('if (fromHostInit && currentPath === path) {');
    expect(shellCode, '关格后的迟到 init 抑制（同路径 1.5s 窗）').toContain('docClosedRef.current');
    expect(shellCode, 'onIdeOpen 把 fromHostInit 透传给 openDoc').toContain('openDoc(d.path, d.name, d.focus !== false, d.fromHostInit === true)');
  });

  it('⑦b 事件总线：ideBus.ts（IDE_OPEN_EVENT・requestIdeOpen・onIdeOpen・IdeOpenDetail 三档）＋壳主订阅', () => {
    expect(existsSync(join(REPO, 'src/app/ideBus.ts')), 'R367 新文件缺席：src/app/ideBus.ts（并行刀未落盘＝对账不过）').toBe(true);
    const bus = stripComments(read('src/app/ideBus.ts'));
    expect(bus, "IDE_OPEN_EVENT 常量＝'vvh-ide-open'").toMatch(/export\s+const\s+IDE_OPEN_EVENT\s*=\s*['"]vvh-ide-open['"]/);
    expect(bus, 'requestIdeOpen 出口（发＝Home/HomeLink/AI 栏的应用内打开通道）').toMatch(/export\s+(async\s+)?(function|const)\s+requestIdeOpen/);
    expect(bus, 'onIdeOpen 出口（收＝壳主订阅面）').toMatch(/export\s+(async\s+)?(function|const)\s+onIdeOpen/);
    expect(bus, 'IdeOpenDetail 类型出口').toMatch(/export\s+(type|interface)\s+IdeOpenDetail/);
    for (const k of ["'canvas'", "'doc'", "'welcome'"]) {
      expect(bus.includes(k), `IdeOpenDetail 三档缺一：${k}`).toBe(true);
    }
    expect(shellCode, '壳主订阅 onIdeOpen（发的那头有人收货开格——⛔ 无人订阅的死总线）').toContain('onIdeOpen(');
  });

  it('⑦c 反钉：src/app/*.tsx 可执行码 ⛔ location.href・IdeShell ⛔ index.html 跳页（格进壳后整页跳＝拆壳回潮）', () => {
    // 只咬可执行码（stripComments）——退役说明的注释里写着那名字不算回潮（本尺 :24 同族守则）。
    // 现有两处（IdeShell AI 按钮→index.html・Home createDoc→doc.html）R367 全灭；「doc.html#sb」
    // 独立卡是 <a href> 锚点不是赋值，不在禁列。
    for (const p of ['src/app/IdeShell.tsx', 'src/app/Home.tsx', 'src/app/TitleBar.tsx', 'src/app/main.tsx']) {
      expect(stripComments(read(p)).includes('location.href'), `${p} 可执行码 location.href 回潮（壳内导航＝ideBus 事件，⛔ 整页跳拆壳）`).toBe(false);
    }
    expect(shellCode.includes('index.html'), "IdeShell ⛔ 'index.html' 跳页回潮（画布格已进壳）").toBe(false);
  });

  it('⑦d 面板单实例：canvas/doc 面板 id 恒定・retarget＝panel.api.updateParameters＋setTitle（⛔ 变化 id 多 doc tab）', () => {
    expect(shellCode, "canvas 面板 id 恒定（'canvas' 字面量；变化 id＝多 canvas tab 回潮）").toContain("id: 'canvas'");
    expect(shellCode, "doc 面板 id 恒定（'doc' 字面量；变化 id＝多 doc tab 回潮）").toContain("id: 'doc'");
    // R367 集成对账：dockview 8.8 的原位换参真名＝updateParameters（setParameters 不存在于 DockviewPanelApi——契约笔误随实现纠正，判据语义不变）
    expect(shellCode, 'retarget＝原位换参数（panel.api.updateParameters——面板不重开）').toContain('updateParameters(');
    expect(shellCode, 'retarget＝tab 名跟着换（setTitle）').toContain('setTitle(');
    expect(shell, '单 current 语义注释在场（id 恒定・retarget 不重开——防后续刀用变化 id 造成多 doc tab）').toContain('单 current');
  });

  it('⑦e 惰性全局：globals.ts（ensureYosys/ensureDigitalJS）・verilog.ts 进口拦・三入口一律⛔ 背 8.6MB', () => {
    expect(existsSync(join(REPO, 'src/lib/globals.ts')), 'R367 新文件缺席：src/lib/globals.ts（并行刀未落盘＝对账不过）').toBe(true);
    const globals = read('src/lib/globals.ts');
    expect(globals, 'ensureYosys 出口').toMatch(/export\s+(async\s+)?function\s+ensureYosys/);
    expect(globals, 'ensureDigitalJS 出口').toMatch(/export\s+(async\s+)?function\s+ensureDigitalJS/);
    expect(verilog, 'verilog.ts 进 globals 的 ensureYosys').toContain("import { ensureYosys } from './globals'");
    const eyIdx = verilog.indexOf('await ensureYosys(');
    const wyIdx = verilog.indexOf('window.Yosys');
    expect(eyIdx, 'verilog.ts 在场 await ensureYosys()（用到才注——惰性纪律）').toBeGreaterThan(-1);
    expect(eyIdx < wyIdx, 'ensureYosys 在 window.Yosys 检查之前（先注入后检查——倒挂＝注入永远不生效）').toBe(true);
    // 惰性纪律＝三个入口都不背 8.6MB（咬 script 标签——注释里提那名字不算回潮）。
    // R456 契约改口（R367 旧形：独立页保留 eager）；现在独立页也走 globals.ts 的按需注入——
    // Canvas/SandboxCanvas/useHostCompile 与 verilog.ts 进口都有 ensure*()，且注入借页上 nonce
    // 过扩展壳 CSP。三件一起钉在 tests/unit/lazyEngines.test.ts（含变异自证）。
    for (const [name, html] of [['app.html', appHtml], ['index.html', indexHtml], ['doc.html', docHtml]] as const) {
      expect(/<script[^>]*digitaljs\.js/.test(html), `${name} ⛔ 背 digitaljs.js script 标签（≈2.4MB）`).toBe(false);
      expect(/<script[^>]*yosys\.browser\.js/.test(html), `${name} ⛔ 背 yosys.browser.js script 标签（≈6.2MB）`).toBe(false);
    }
  });

  it('⑦f 欢迎页壳内导航：Home 卡片 preventDefault＋requestIdeOpen・本地草稿 #sb 废案已撤・HomeLink 两态', () => {
    expect(homeCode, 'Home 出现 requestIdeOpen（卡片/新建改发应用内打开事件）').toContain('requestIdeOpen');
    expect(homeCode, '卡片点击 preventDefault（href 只喂中键/回退面）').toContain('preventDefault()');
    // R1039：`doc.html#sb` 独立草稿页没有宿主桥，点进去永远「正在载入电路文档…」——入口与锚点一起退役。
    expect(homeCode, '「doc.html#sb」废案入口回潮').not.toContain('doc.html#sb');
    expect(read('doc.html'), 'doc.html 仍留 #sb 无桥分支').not.toContain("location.hash.indexOf('sb')");
    // R473（#202 用户报障③）：壳内⛔ 渲染——fixed 角标（left:10 top:10 z:4000）在壳里压 dockview
    // 标签条/画布工具条＝遮挡（真窗实测 (296,81)）；回欢迎三路正主＝活动栏/标签格/命令面板。
    // R939：判据搬进 `homeLinkVisible()`（R935 为工具条让位取实宽而抽的同一条壳内外判据）——
    // 断言仍钉「壳内 null、壳外锚」两态，只是不再按旧内联写法。
    expect(homeLinkCode, '壳内 return null（浮标退役——⛔ 压标签条）').toMatch(/if \(!homeLinkVisible\(\)\) return null/);
    expect(homeLinkCode, '壳内外判据仍在（桌面壳且非壳内）').toContain("return isDesktopShell() && document.body.dataset.ideShell !== '1'");
    expect(homeLinkCode, '壳外保持 href="app.html"（独立页没有壳可回，真跳）').toContain('href="app.html"');
  });

  it('⑦g 主题统一：IdeShell 同步 documentElement/body 的 vscode-dark/light 类＋body[data-ide-shell] 壳标记', () => {
    expect(shellCode, "主题类字面量 'vscode-dark' 在场").toContain("'vscode-dark'");
    expect(shellCode, "主题类字面量 'vscode-light' 在场").toContain("'vscode-light'");
    expect(shellCode, 'documentElement 挂主题类（dockview 面板/子件跟壳主题走）').toContain('html.classList');
    expect(shellCode, 'body 也同步主题类（app.html 垫片同款口径——子件/样式认 body）').toContain('document.body.classList');
    expect(shellCode, '壳标记挂 body（挂载置 1——HomeLink/样式认壳：body[data-ide-shell]）').toMatch(/document\.body\.dataset\.ideShell\s*=\s*['"]1['"]/);
  });

  it('⑦h 面板容器：ide.css 有 .ide-panel-host 且含 contain: layout（面板内容不外溢重排整壳）', () => {
    const hostPin = ideCss.match(/\.ide-panel-host\s*\{[^}]*\}/s)?.[0] ?? '';
    expect(hostPin, '.ide-panel-host 块在场（画布/文档格的宿主容器）').not.toBe('');
    expect(hostPin, '.ide-panel-host 含 contain: layout').toContain('contain: layout');
  });
});

/**
 * R368／#202 扩钉（钉八面之⑧）：explorer 层级树——桌面壳侧栏「平铺假树」→真层级树。
 * 宿主清单桥仍交平铺 relpath（本轮⛔ 新增宿主 RPC），层级由 explorerTree.ts 在前端合成：
 *   a 合成器在场且导出（buildExplorerTree／ExplorerNode／排序 comparator）＋IdeShell 真吃它（useMemo）・
 *   b 平铺回潮反钉＋叶子 id 前缀契约（激活分流原样）＋文件夹 id 先行分流・
 *   c 行为钉（真跑 buildExplorerTree：层级合成/文件夹优先排序/叶子 id 逐字契约/防御跳过）・
 *   d 树收放（openByDefault＋remount）＋truncated 诚实注（锚＋复用 Home 同款措辞键）。
 * ⑤ 随形态改判四处（平铺 map 钉→合成器钉・节头计数列出数→真 total・'更多'→'更多…'・
 *   状态栏 .length→.sources.length），改判 why 都在 ⑤ 内原地注。
 */
describe('R368／#202：⑧ explorer 层级树（侧栏平铺假树→真层级——前端合成）', () => {
  const shell = read('src/app/IdeShell.tsx');
  const shellCode = stripComments(shell);
  // R368 新文件**懒读**（⑦ 同族守则：缺席只红消费它的 it——⛔ describe 层一刀切死整份尺）。
  const readTree = () => read('src/app/explorerTree.ts');

  it('⑧a 4-① 懒加载换代：三节同吃 UnifiedTree（fileFilter 过滤文件、目录恒显示）＋派生/计数同滤', () => {
    const u = read('src/app/UnifiedTree.tsx');
    const uCode = stripComments(u);
    // 三节同一颗（①全量②编译域③.djs——IdeShell 接线钉见 ⑤）；过滤 prop 的形状。
    expect(uCode, 'fileFilter prop 在场（只滤文件——目录恒显示＝往下钻的路不断）').toContain('fileFilter?: (rel: string) => boolean');
    expect(uCode, '派生滤文件（childrenOf 回包逐颗过判据）').toContain('if (fileFilter && !fileFilter(f.rel)) continue;');
    expect(uCode, '根层计数同滤（⛔ 念出看不见的颗数）').toContain('root.files.filter((f) => !fileFilter || fileFilter(f.rel)).length');
    expect(uCode, '节名/节锚可换（三节各挂各的脸——锚缺省回 u）').toContain('data-workbench-section={sectionId ?? \'u\'}');
    expect(uCode, '目录恒显示（build 的 dirs 支无过滤判据——⛔ 把空目录夹整支滤没＝钻路断）').toContain('for (const d of c.dirs) out.push({ id: `dir:u:${d.rel}`');
  });

  it('⑧b 平铺回潮反钉＋统一树 id 三族契约（u:/dir:u:/note:——激活分流与注伪行守卫）', () => {
    const u = read('src/app/UnifiedTree.tsx');
    const uCode = stripComments(u);
    const tree = stripComments(readTree());
    // 负钉：旧平铺帽族的数据链（buildExplorerTree 消费 sources.sources/docs.docs）⛔ 回潮。
    expect(shellCode.includes('buildExplorerTree'), 'buildExplorerTree 回潮（懒加载换代后它已退役）').toBe(false);
    expect(shellCode.includes('sources.map((s) => ({ id: `src:'), '源码侧平铺假树回潮').toBe(false);
    // id 三族：叶子 u:<rel>／目录 dir:u:<dir>／截断注伪行 note:<dir>——三族互不撞（判据见 explorerTree.ts 注）。
    for (const frag of ["id: `u:${f.rel}`", "id: `dir:u:${d.rel}`", "id: `note:${rel}`"]) {
      expect(uCode, `id 族 ${frag}`).toContain(frag);
    }
    // 分流判据同颗主人（relOfUnifiedLeaf/relOfUnifiedDir/relOfUnifiedId 住在 explorerTree.ts）。
    for (const fn of ['relOfUnifiedLeaf', 'relOfUnifiedDir', 'relOfUnifiedId']) {
      expect(tree, `${fn} 出口`).toMatch(new RegExp(`export\\s+function\\s+${fn}\\s*\\(`));
    }
    // 注伪行守卫：不可选/不可拖/不可落（onMove 拿 note: id 截目录路径的旧洞 R421 堵死）。
    expect(uCode, '注伪行渲染（截断目录如实标注还有多少）').toContain("t('此目录的清单被截断——只列出前 {n} 项。'");
    expect(uCode, '注伪行禁选禁拖守卫').toContain('const noteGuard');
  });

  it('⑧d 树收放＝remount（treeEpoch——openByDefault 恒 false 全收）＋截断注伪行（旧节尾注族退役）', () => {
    const u = read('src/app/UnifiedTree.tsx');
    const uCode = stripComments(u);
    // 「全部折叠/展开」＝节开合＋remount 回全收（openByDefault 恒 false——4-① 后 treeOpen/台账族退役）。
    expect(uCode, 'openByDefault 恒 false（VS Code explorer 缺省全收）').toContain('openByDefault={false}');
    expect(uCode, 'Tree remount（key=treeEpoch——缓存不动不重拉）').toContain('key={treeEpoch}');
    expect(shellCode, '折叠全部拨 remount').toContain('setTreeEpoch((e) => e + 1);');
    expect(shellCode.includes('setTreeOpen'), 'treeOpen 族回潮（4-① 已退役）').toBe(false);
    expect(shellCode.includes('setOpenDirs'), 'openDirs 台账族回潮（懒加载换代后退役）').toBe(false);
    // 截断诚实注＝注伪行（note:<dir>——只咬真 truncated 的目录，⛔ 恒显；旧节尾注族退役）。
    expect(uCode, 'truncated 目录出注伪行').toContain('if (c.truncated) out.push({ id: `note:${rel}`');
    expect(uCode, '注伪行计数＝该目录列出的项数（noteCount——渲染期 t() 现算）').toContain('noteCount: c.dirs.length + c.files.length');
    // 旧节尾注锚退役（data-workbench-truncated——它的措辞键随 4-① 直达版留在 Home/快开引导位）。
    expect(shellCode.includes('data-workbench-truncated'), '节尾诚实注族回潮（注伪行已替）').toBe(false);
  });
});

/**
 * R369／#202 扩钉（钉九面之⑨）：explorer 文件操作——侧栏层级树配上 VS Code 式右键菜单
 * （新建/重命名/删除/复制路径），接 R368 宿主落的四颗 RPC（bridgeCreateFile／bridgeCreateFolder／
 * bridgeRenamePath／bridgeDeletePath）。这是「explorer 右键那一半能力」的正主修复：
 *   a 四颗 bridge fn 真调用点＋ExplorerOps 组装进两节（IdeShell 只递触发信封——保持瘦）・
 *   b 菜单按节点种类分流（文件夹四项/叶子三项）＋R241 稳定锚＋ContextMenu/对话框复用＋
 *     ⛔ window.confirm/prompt/alert 负钉（对话框/菜单全是应用内件）・
 *   c 删除＝确认框＋诚实措辞（快照真话——⛔ 夸大可恢复性；目录颗数「至少」口径；空夹没有
 *     可留档内容）＋错误脸（data-workbench-op-error・6s 自退——DocApp flashNote 同形）・
 *   d 展开态保持（本刀 UX 硬指标：操作完树塌了＝不符合 VS Code 使用习惯）——openDirs 台账
 *     Set＋onToggle 记账（arborist 真开合后回调）＋initialOpenState 铺底（dist 实读：只在挂载读）
 *     ＋换代 ref 幂等重放＋收起全部清台账・
 *   e 复制路径（projectRoot 拼绝对路径・Windows 分隔・剪贴板双路・失败进错误脸）・
 *   f 节头动作钮（新建文件/新建文件夹——codicon-new-file/new-folder・空节/空态都在场）＋样式配套。
 * 锚纪律（R204）：本刀新锚一律走 data-workbench-* 结构锚（本文件自钉，⛔ title= 文案锚）；
 * 未新增 data-testid（TID_PIN ③-c 要求活闸 .cjs 引用，本刀是 unit 静态尺——硬注册＝死钉红）。
 */
describe('R369／#202：⑨ explorer 文件操作（树行右键菜单・新建/重命名/删除/复制路径——R368 四颗 RPC 消费端）', () => {
  const shell = read('src/app/IdeShell.tsx');
  const shellCode = stripComments(shell);
  const ops = read('src/app/ExplorerOps.tsx');
  const opsCode = stripComments(ops);
  const ideCss9 = read('src/app/ide.css');
  const ideCss9Code = stripComments(ideCss9);
  const en = read('src/i18n/en.ts');

  it('⑨a 四颗 RPC 桥有真调用点＋ExplorerOps 进统一树（4-① 后组装器自含在树内）', () => {
    for (const fn of ['bridgeCreateFile(', 'bridgeCreateFolder(', 'bridgeRenamePath(', 'bridgeDeletePath(']) {
      expect(opsCode, `${fn} 调用点（R368 桥面的消费端正主——⛔ 只落桥面没人用＝假修）`).toContain(fn);
    }
    expect(opsCode, '文档节「新建文件」＝既有 newDoc 通道（分工：createFile ⛔ .djs）').toContain('bridgeNewDoc(');
    const uCode = stripComments(read('src/app/UnifiedTree.tsx'));
    expect(uCode, '统一树 import ExplorerOps（4-① 后组装器随树走——三节同吃同一套操作面）').toContain("from './ExplorerOps'");
    expect(uCode, 'ExplorerOps 挂载（kind u——触发信封/失效链递入）').toContain('<ExplorerOps kind="u"');
    expect(uCode, '触发信封的主人（统一树自持这一颗触发态）').toContain('useState<ExplorerOpRequest | null>(null)');
    expect(uCode, '树行右键递枪').toContain('onContextMenu={(e: RMouseEvent<HTMLDivElement>) =>');
    expect(uCode, '节头动作钮直开输入框（direct 枪）').toContain("direct: 'new-file'");
    expect(uCode, '节头动作钮直开输入框（direct 枪）').toContain("direct: 'new-folder'");
    expect(uCode, '操作成功后的失效链（invalidateDirs——可见目录保持可见）').toContain('invalidateDirs(');
    expect(uCode, '工程根下传（复制路径拼绝对路径用）').toContain('projectRoot={projectRoot}');
    expect(shellCode.includes('ExplorerOps'), 'IdeShell 直接持 ExplorerOps 回潮（4-① 已收进统一树）').toBe(false);
  });

  it('⑨b 菜单一颗（unifiedMenuItems 三节唯一正主）＋R241 稳定锚＋对话框走 QuickInput 服务层＋⛔ window.confirm/prompt/alert', () => {
    expect(opsCode, '菜单复用画布现成件（ContextMenu——fixed 定位，.ide-sidebar 非 fixed 包含块）').toContain('<ContextMenu x={menu.x}');
    expect(opsCode, '输入框走 QuickInput 服务层（showInput——主干预选白得）').toContain('showInput(');
    expect(opsCode, '确认框走 QuickInput 服务层（showConfirm——data-vv-ok/cancel 锚白得）').toContain('showConfirm(');
    expect(opsCode, '菜单身份锚（data-menu-id——按它认「弹的是哪张菜单」）').toContain('menuId="explorer-ops"');
    // R452／#221（低③）：R369 两节菜单（menuItems）死分支整删——三节全统一树后没人挂它
    // （统一树菜单 unifiedMenuItems 是唯一正主；行/空白同一颗组装，nodeId=null＝空白/节头）。
    expect(opsCode.includes('const menuItems'), 'R369 两节菜单（menuItems）回潮——死分支已随 R452／低③ 删').toBe(false);
    // 统一树菜单项 id 五颗正钉（R241 稳定锚——`data-vv-item` 渲染链由 ContextMenu.tsx 钉住，
    // 活闸/尺都按它认项，⛔ 按上屏文案认）。任务矩阵：R387 行菜单升满（VS Code explorer 对表）——
    // 新建×2／重命名／删除／复制路径全在行菜单（旧「文件夹⛔ 复制路径」分节口径随死分支退役）。
    for (const id of ['explorer-new-file', 'explorer-new-folder', 'explorer-rename', 'explorer-delete', 'explorer-copy-path']) {
      expect(opsCode, `统一树菜单项 ${id}`).toContain(`id: '${id}'`);
    }
    // ⛔ 原生三件套（window.confirm/prompt/alert 以及裸 confirm(/prompt(/alert(——应用内对话框/菜单
    //   才接得住主题与 R241 锚；成员调用 .confirm( 与 ConfirmDialog( 标识符不咬）。
    for (const p of ['src/app/IdeShell.tsx', 'src/app/ExplorerOps.tsx', 'src/app/Home.tsx', 'src/app/TitleBar.tsx', 'src/app/main.tsx']) {
      expect(stripComments(read(p)), `${p} 原生 confirm/prompt/alert 回潮`).not.toMatch(/(?<![.\w])(confirm|prompt|alert)\s*\(/);
    }
  });

  it('⑨c 删除＝确认框＋诚实措辞（快照真话・目录颗数「至少」口径・空夹真话）＋错误脸 6s 自退', () => {
    expect(opsCode, '确认框标题（永久删除 X？）').toContain("t('永久删除 {name}？'");
    expect(opsCode, '快照真话（R666g F4：恢复入口已接「从快照恢复…」——措辞跟着事实走）').toContain('删除前宿主会留一版快照档，事后可以从空白右键「从快照恢复…」逐颗拿回。');
    expect(opsCode, '目录项数讲清（childrenOf 直读清单——R452／低③ 起所有节同一口径）').toContain('文件夹会连里面的 {n} 项一起删掉（直读清单）。');
    expect(opsCode, '帽下项数＝「至少」口径（⛔ 把下界念成全数）').toContain('文件夹会连里面的至少 {n} 项一起删掉（达到读取上限，数不全）');
    expect(opsCode, '空夹真话（宿主 snapshotWhy 同款——没有可留档的内容）').toContain('这是个空文件夹——整夹删除，没有可留档的内容。');
    expect(opsCode, '错误脸锚（data-workbench-op-error）').toContain('data-workbench-op-error');
    expect(opsCode, 'transient 收编进 useTransientNote（R424 批次①——⛔ 手搓计时器回潮）').toContain('useTransientNote()');
    const hookCode9 = stripComments(read('src/hooks/useTransientNote.ts'));
    expect(hookCode9, '6s 自退唯一实现住 hook').toContain('setTimeout(() => setNote(null), timeoutMs)');
    expect(hookCode9, '卸载摘计时器唯一实现住 hook').toContain('useEffect(() => cancel, [cancel])');
    // 样式块与错误色令牌（双主题各一颗——Dark Modern/Light Modern 的 errorForeground 实值）。
    expect(ideCss9Code, '.ide-op-error 样式块在场').toMatch(/\.ide-op-error\s*\{/);
    expect(read('src/app/themeTokens.ts'), '错误色令牌两档实值（R667pv 起 light 改 #c42b1c：AA 5.33:1）').toContain("'--vv-error': { dark: '#f14c4c', light: '#c42b1c' },");
    // en.ts 新键（i18n 完备性闸双向咬着——缺键/缺译都红）。
    for (const k of [
      '复制路径',
      '文件没能新建',
      '没能问到工程目录，复制不了绝对路径。',
      '没能写进剪贴板：{msg}',
      '永久删除 {name}？',
      '删除前宿主会留一版快照档，事后可以从空白右键「从快照恢复…」逐颗拿回。',
      '文件夹会连里面的 {n} 项一起删掉（直读清单）。删除前宿主会留一版快照档，事后可以从空白右键「从快照恢复…」逐颗拿回。',
      '文件夹会连里面的至少 {n} 项一起删掉（达到读取上限，数不全）。删除前宿主会留一版快照档，事后可以从空白右键「从快照恢复…」逐颗拿回。',
      '这是个空文件夹——整夹删除，没有可留档的内容。',
    ]) {
      expect(en.includes(`'${k}':`), `en.ts 缺键：${k}`).toBe(true);
    }
  });

  it('⑨d 展开态保持（4-① 改判）：统一树开合态自持＋缓存失效链（可见目录保持可见）＋remount 不重拉', () => {
    // 旧四件套（openDirs 台账/onToggle 记账/initialOpenState 铺底/换代重放）随懒加载换代整族退役——
    // 统一树的开合态住在 arborist store（数据换代 update() 不清 open），失效走目录缓存摘除＋已载层
    // 重取（r421 在案：「操作后开着的文件夹行内容凭空消失」的病就是这套治的）。
    const uCode = stripComments(read('src/app/UnifiedTree.tsx'));
    expect(uCode, '失效链主人（目录前缀摘除——段界对齐 sub ⛔ 咬 subx）').toContain('const invalidateDirs = useCallback((dirs: string[]) => {');
    expect(uCode, '已载层重取（可见目录保持可见——⛔ 只重取根＝开着的目录被清成空白）').toContain('for (const k of had) if (k !== \'\') fetchDir(k, true);');
    expect(uCode, '前缀摘除（段界对齐）').toContain("k.startsWith(pfx)");
    expect(uCode, 'ExplorerOps onChanged＝失效链汇点（文件操作/拖拽同落一颗）').toContain('onChanged={(dirs) => { if (dirs) onFsChanged?.(); invalidateDirs(dirs ?? []); }}');
    // remount 回全收但缓存不动（重挂不重拉——treeEpoch 换代不引爆 fetchDir 风暴）。
    expect(uCode, 'remount 计数进 Tree key（缓存活在 Tree 外——重挂不重拉）').toContain('key={treeEpoch}');
    // 台账族负钉（旧 IdeShell 台账三件套回潮即红）。
    expect(shellCode.includes('setOpenDirs'), 'openDirs 台账族回潮').toBe(false);
    expect(shellCode.includes('initialOpenState'), 'initialOpenState 铺底族回潮').toBe(false);
  });

  it('⑨e 复制路径：projectRoot 拼绝对路径（Windows 分隔）＋剪贴板双路＋失败进错误脸', () => {
    // 绝对路径主人：根去尾＋反斜杠拼接＋rel 的 `/` 统一折 `\`（桌面壳正本＝Windows）。
    expect(opsCode, '拼接符（Windows 分隔）').toContain("+ '\\\\' + ");
    expect(opsCode, 'rel 折反斜杠').toContain("rel.split('/').join('\\\\')");
    expect(opsCode, 'async Clipboard 先行').toContain('navigator.clipboard.writeText');
    expect(opsCode, 'execCommand 兜底（非安全上下文/被拒）').toContain("document.execCommand('copy')");
    expect(opsCode, '两路全败＝抛（错误脸接——⛔ 静默装成功）').toContain("throw new Error('execCommand(\"copy\") 被拒')");
    expect(opsCode, '工程根缺席＝错误脸（⛔ 静默）').toContain('没能问到工程目录，复制不了绝对路径。');
    expect(opsCode, '写剪贴板失败＝错误脸').toContain('没能写进剪贴板：');
    expect(opsCode, '复制路径只长在叶子菜单').toContain("id: 'explorer-copy-path'");
  });

  it('⑨f 节头动作钮（新建文件/新建文件夹・空节空态都在场）＋codicon＋样式配套＋空态重构', () => {
    const uCode = stripComments(read('src/app/UnifiedTree.tsx'));
    expect(uCode, '节头新建文件钮锚').toContain('data-workbench-op-new-file');
    expect(uCode, '节头新建文件夹钮锚').toContain('data-workbench-op-new-folder');
    expect(uCode, 'codicon-new-file（VS Code 同款图标字体）').toContain('codicon codicon-new-file');
    expect(uCode, 'codicon-new-folder').toContain('codicon codicon-new-folder');
    expect(shellCode, '空态也有入口（节照画——动作钮长在节头上）').toContain('data-workbench-empty');
    expect(shellCode, '空态消息句保留').toContain('工程目录里还没有可列的文件。');
    // 样式配套（⑥ 的 font-shorthand 负钉咬全档——新块只能 longhand）。
    expect(ideCss9Code, '.ide-sec-head-toggle 样式块在场').toMatch(/\.ide-sec-head-toggle\s*\{/);
    expect(ideCss9Code, '.ide-sec-act 样式块在场').toMatch(/\.ide-sec-act\s*\{/);
    expect(ideCss9Code.match(/\.ide-sec-head-toggle\s*\{[^}]*font-family:\s*inherit;/s), 'toggle 钮逐 longhand 接回字体（R366 教训）').not.toBeNull();
  });
});

/**
 * R370／#202 扩钉（钉十面之⑩）：源码写链——审查 P0-2（「IDE 连 Ctrl+S 都没有」）的正主修复：
 *   a 脏标记＝savedVersionId 基线（model 版本号唯一真源——⛔ React state 拼 dirty 布尔）＋
 *     onDidChangeModelContent 对比＋tab 标题 `● ` 前缀（panel.api.setTitle——props.api）＋
 *     存干净回基名＋标题主人单颗（syncDirtyTitle）・
 *   b Ctrl+S＝window keydown（照 CanvasApp Ctrl+F 挂法：INPUT/SELECT 让路＋非 Monaco textarea
 *     让路——Monaco 输入面本身是 textarea，认 .monaco-editor 放行）＋活动 tab 才接枪（多源码格
 *     并存——⛔ 一键存两份）＋干净 no-op（写同文＝白留一版快照）・
 *   c 存盘链＝bridgeWriteTextFile(path, content, true) 覆盖写（保存到既有文件——「新建」才是
 *     createFile 的枪）＋成功 snapshot 回执 transient（「已保存（留档第 N 版）」6s 自退）＋失败
 *     错误脸上屏＋失败路径⛔ 碰基线/洗标题（洗白＝编谎）・
 *   d 先存后编：工具条「编译并查看电路」脏则先走同一存盘链再 requestIdeOpen（编译吃盘上版本——
 *     ⛔ 静默编旧文），存败不叫画布・
 *   e 改名联动（收 H 刀已知局限）：ExplorerOps onSourceRenamed 回调（仅源码节挂）→ IdeShell
 *     retarget 已开源码格（params.path 前缀折行——夹带文件夹改名）＋画布格 params.src retarget
 *     （⛔ 留死路径）＋树去重按 params.path 认格（面板 id 只读，改名≠重开）・
 *   f en.ts 新键（i18n 完备性闸双向咬着）＋外部改写检测留话（＝R371 watch 事件链——本刀⛔ 做）。
 * readOnly:false 改判钉落 ⑤（旧钉「只读格」原地改判留 why）。锚纪律同 R369：新锚一律
 * data-workbench-* 结构锚（本文件自钉），未新增 data-testid。
 */
describe('R370／#202：⑩ 源码写链（可编辑・脏标记・Ctrl+S 存盘・先存后编・改名联动）', () => {
  const shell = read('src/app/IdeShell.tsx');
  const shellCode = stripComments(shell);
  const ops = read('src/app/ExplorerOps.tsx');
  const opsCode = stripComments(ops);
  const en = read('src/i18n/en.ts');
  // SourcePanel 函数体切片（⑦ panelBody 同形——⛔ 把 IdeShell 本体的 effect 算进来）。
  const spStart = shellCode.indexOf('function SourcePanel');
  const spBody = (() => {
    const ends = ['\nfunction ', '\nconst components', '\nexport default function']
      .map((m) => shellCode.indexOf(m, spStart + 1))
      .filter((n) => n > spStart);
    return shellCode.slice(spStart, ends.length === 0 ? shellCode.length : Math.min(...ends));
  })();

  it('⑩a 脏标记：savedVersionId 基线（model 版本号唯一真源）＋onDidChangeModelContent 对比＋tab 标题 ● 前缀', () => {
    expect(spStart, 'SourcePanel 在场（components 的 source 键指着它）').toBeGreaterThan(-1);
    expect(spBody, '已存基线（上次落盘那一刻的 model 版本号——脏真源唯一）').toContain('savedVersionIdRef');
    expect(spBody, '基线＝建格那一刻 getVersionId（正文刚从盘上读进来＝干净）')
      .toContain('savedVersionIdRef.current = model ? model.getVersionId() : null;');
    expect(spBody, '内容一动对基线重算（onDidChangeModelContent；B6a 起同枪给大纲发刷新拍——⛔ 第二处订阅；B76 起同枪驱日记防抖；B77 同枪驱自动保存防抖）').toContain('ed.onDidChangeModelContent(() => { syncDirtyTitle(); notifyFocus(); bumpCursor(); scheduleJournalSync(); scheduleAutoSave(); })');   // B19：同枪顺带面包屑符号段
    expect(spBody, '脏＝tab 标题加 ● 前缀（panel.api.setTitle——拿 props.api）').toContain("(dirty ? '● ' : '') + baseTitleRef.current");
    expect(spBody, '标题主人单颗（syncDirtyTitle——⛔ 两处各写 setTitle）').toContain('const syncDirtyTitle = useCallback(');
    expect(spBody.match(/props\.api\.setTitle\(/g)?.length, 'setTitle 调用恰 1 处（syncDirtyTitle 内）').toBe(1);
    // ⛔ React state 拼 dirty 布尔（内容一动 setState＝全格抖动，基线与真源两处各说各话）。
    expect(/\bconst \[dirty\b/.test(spBody), 'React state 拼 dirty 布尔回潮（model 版本号是唯一真源）').toBe(false);
    // 存干净回原名＝syncDirtyTitle 的 clean 分支（无前缀）；基名跟 params.path（改名 retarget 后
    // 前缀按新名重算——IdeShell 盲 setTitle＝脏前缀洗白，标题主人只有这格）。
    expect(spBody, '基名跟 params.path').toContain('baseTitleRef.current = tabBaseFor(props.api.id, baseOf(path));');
    // 改名 retarget ⛔ 重挂编辑器（未存改动与光标都在实例上）——创建 effect deps ⛔ path。
    expect(/onDidChangeModelContent[\s\S]*\}, \[body, syncDirtyTitle\]\);/.test(spBody), '编辑器创建 effect deps＝[body, syncDirtyTitle]（⛔ path——retarget 不重挂）').toBe(true);
  });

  it('⑩b Ctrl+S：window keydown（CanvasApp Ctrl+F 挂法）＋输入面让路＋活动 tab 才接枪＋干净 no-op', () => {
    expect(spBody, '挂 window keydown（照 CanvasApp Ctrl+F 的挂法）').toContain("window.addEventListener('keydown', onKey)");
    expect(spBody, '卸载摘监听').toContain("window.removeEventListener('keydown', onKey)");
    expect(spBody, 'Ctrl/Cmd+S 判据').toContain("e.key.toLowerCase() !== 's'");
    expect(spBody, '对话框输入面让路（⛔ 双层 preventDefault 炸输入）').toContain("tgt.tagName === 'INPUT'");
    expect(spBody, '非 Monaco 的 textarea 让路（Monaco 输入面本身是 textarea——认 .monaco-editor 放行）')
      .toContain("!tgt.closest('.monaco-editor')");
    expect(spBody, '活动 tab 才接枪（多源码格并存——⛔ 别格的枪这格接＝一键存两份）').toContain('props.api.isActive');
    expect(spBody, 'preventDefault（拦浏览器默认行为）').toContain('e.preventDefault()');
    expect(spBody, '干净 no-op（VS Code 同款没改不写——写同文＝白留一版快照）')
      .toContain('getVersionId() === savedVersionIdRef.current');
  });

  it('⑩c 存盘链：bridgeWriteTextFile 覆盖写＋成功 snapshot 回执 transient＋失败错误脸（基线不动）', () => {
    expect(spBody, '覆盖写＝保存到既有文件（overwrite:true——⛔ createFile 顶替，那是「新建」的枪）')
      .toContain('bridgeWriteTextFile(path, content, true)');
    expect(spBody, '成功基线落存盘那一刻的版本号（在途新敲＝仍脏——前缀不洗白）')
      .toContain('savedVersionIdRef.current = versionAtSave;');
    expect(spBody, '成功回执 transient（回包 snapshot 一句话带过）').toContain("t('已保存（留档第 {n} 版）。'");
    expect(spBody, 'transient 收编进 useTransientNote（R424 批次①）').toContain('useTransientNote()');
    // 五颗手搓收编防回潮：四文件可执行码⛔ 再手搓「setTimeout(() => set…(null), 6000)」计时器。
    for (const p of ['src/app/IdeShell.tsx', 'src/app/ExplorerOps.tsx', 'src/doc/DocApp.tsx', 'src/app/AIPanel.tsx']) {
      expect(stripComments(read(p)), `${p} 手搓 transient 回潮`).not.toMatch(/setTimeout\(\(\) => set\w+\(null\), 6000\)/);
    }
    expect(spBody, '失败错误脸锚（data-workbench-source-save-error）').toContain('data-workbench-source-save-error');
    expect(spBody, '失败诚实话（编辑器里这份还在——DocApp saveErr 同款）').toContain("title={t('没能保存（编辑器里这份还没落盘）')}");
    // 失败路径⛔ 碰基线/洗标题（保存失败把 tab 标题洗白＝编谎）：catch 块切片只许 setSaveErr＋return false。
    // R423 改锚：saveDirtyNow 之前多了「落盘前对账」的 catch（读腿炸＝明说一句再照旧写）——
    // 切片锚从**写盘调用之后**找第一个 catch（那才是存盘失败脸），⛔ 拿全文件第一个 catch 当它。
    const catchIdx = spBody.indexOf('catch (e) {', spBody.indexOf('bridgeWriteTextFile(path, content, true)'));
    expect(catchIdx, '存盘 try/catch 在场').toBeGreaterThan(-1);
    const catchBlock = spBody.slice(catchIdx, spBody.indexOf('return false;', catchIdx));
    expect(catchBlock.includes('savedVersionIdRef'), '失败路径⛔ 碰基线（没保住就是没保住——脏标记保留）').toBe(false);
    expect(catchBlock.includes('setTitle'), '失败路径⛔ 洗 tab 标题').toBe(false);
  });

  it('⑩d 先存后编：「编译并查看电路」脏则先走同一存盘链再 requestIdeOpen（⛔ 静默编旧文）', () => {
    // 用户反馈⑤（2026-11-16）改判：存盘成功分支块内多了「底面板伴开」一枪（vv-panel-focus-output
    // ——编译输出进 Output tab 的伴开事件）后，邻接正则从 `saveDirtyNow()) requestIdeOpen` 改判为
    // 分支块内两钉（存盘成功才开臂＋开画布主人原样）——先存后编语义一颗没动。
    expect(spBody, '存盘成功才往下走（saveDirtyNow 分支臂——⛔ 块外裸开画布）').toMatch(/await saveDirtyNow\(\)\) \{/);
    expect(spBody, '开画布主人（requestIdeOpen canvas——伴开枪之后同拍）').toContain("requestIdeOpen({ kind: 'canvas', src: path, name: path });");
    expect(spBody, '旧形回潮反钉（脏不存直开画布＝静默编旧文——「编译为什么不是我刚改的」那族谎）')
      .not.toMatch(/onClick=\{\(\) => requestIdeOpen\(/);
    expect(spBody, '存盘主人单颗（Ctrl+S 与先存后编共用 saveDirtyNow）').toContain('const saveDirtyNow = useCallback(');
    // R666m（c10）加第 7 消费者＝台账 entry.save（菜单/palette 直呼臂）——**同一颗主人**语义不变，⛔ 第 8 处另写落盘链。
    expect(spBody.match(/saveDirtyNow\(\)/g)?.length, 'saveDirtyNow 调用恰 7 处（Ctrl+S＋先存后编＋B68 差异视图保存覆盖磁盘＋B77 自动保存两档〔afterDelay/onFocusChange〕＋窗口失焦＋c10 菜单直呼臂——同一颗保存臂）').toBe(7);
  });

  it('⑩e 改名联动：ExplorerOps onSourceRenamed 回调→IdeShell retarget 源码格/画布格（⛔ 留死路径）', () => {
    expect(opsCode, '改名成功回调出口（ExplorerOps——H 刀已知局限收口）').toContain('onSourceRenamed?.(');
    // R387 改判：run 第三参多了一颗可选的失效目录提示（统一树的增量失效链——src/doc 缺席照旧），
    // 正则尾从 `\}\)` 放宽到 `\}`（回调链本体判据不变——宿主拒单⛔ 走的口径原样）。
    expect(opsCode, '回调只在成功后调（run 的 onOk 路径——宿主拒单⛔ 走）')
      .toMatch(/bridgeRenamePath\(d\.from, to\), \(\) => \{ onDirChange\?\.\(d\.from, to\); onSourceRenamed\?\.\(d\.from, to\); \}/);
    expect(shellCode, 'IdeShell 回调主人（onSourceRenamed）').toContain('const onSourceRenamed = (from: string, to: string) => {');
    expect(shellCode, '已开源码格 retarget（updateParameters——⛔ 重开丢脏）').toContain('panel.api.updateParameters({ path: next })');
    expect(shellCode, '画布格 retarget（正编译该源 params.src 命中——⛔ 留死路径）').toContain('panel.api.updateParameters({ src: next })');
    expect(shellCode, '前缀折行（文件夹改名＝其下已开格随迁——remapDirs 同套段界）').toContain('p.startsWith(fp)');
    expect(shellCode, '回调三节全挂（4-① 后统一树三实例同传——改名联动不分节）').toContain('onSourceRenamed={onSourceRenamed}');
    // 树去重按 params.path 认格（面板 id 只读——改名 retarget 后 id 仍是旧 src:<from>，改名≠重开）。
    expect(shellCode, '树去重按 params.path 认格').toContain("(p.params as { path?: string } | undefined)?.path === path");
    expect(spBody, 'retarget 后基名跟 params.path（标题由格内脏标记链重算）').toContain('baseTitleRef.current = tabBaseFor(props.api.id, baseOf(path));');
  });

  it('⑩f R423 外部改动冲突检测接线＋en.ts 新键（留话「本刀⛔ 做冲突检测」退役——断言搬到真链上）', () => {
    for (const k of ['已保存。', '已保存（留档第 {n} 版）。', '没能保存（编辑器里这份还没落盘）',
      '{name} 在盘上已被外部修改', '保留我的版本', '丢弃我的改动并重新加载', '重新加载当前文件']) {
      expect(en.includes(`'${k}':`), `en.ts 缺键：${k}`).toBe(true);
    }
    // 留话退役（带注释的原文件里判——stripComments 后注释本就不在，假绿判据⛔ 用）；R423 头注随行。
    expect(shell, '「本刀⛔ 做冲突检测」留话退役（R423 后半接通）').not.toContain('本刀⛔ 做冲突检测');
    expect(shell, 'R423 头注条目在场').toContain('R423');
    // 源码格接线钉：基线指纹・watch 拍订阅・保存前摆框・重载保光标/滚动・整写压脏闪。
    expect(spBody, '基线内容指纹 ref 在场（对账真源）').toContain('baselineFpRef');
    expect(spBody, 'watch 拍订阅（onFsTick 消费端）').toContain('onFsTick(');
    expect(spBody, '手动重载订阅（onSourceReload 消费端・只接活动格）').toContain('onSourceReload(');
    expect(spBody, '保存前对账摆三选一（showPick——⛔ 静默盖）').toContain('showPick(conflictPickOptions(');
    expect(spBody, '重载保光标/滚动（saveViewState/restoreViewState）').toContain('ed.saveViewState()');
    expect(spBody, '重载整写期间压脏重算（⛔ 中途闪 ●）').toContain('suppressDirtySyncRef.current = true;');
    // 批次④：同判据加宽——closeGuard dialog 在场也走「标需再核实」让路（两套模态⛔ 同时出）。
    expect(spBody, '弹窗在显不叠第二张（标需再核实）').toContain('if (askOpenRef.current || isCloseGuardDialogOpen()) { recheckRef.current = true; return; }');
    // 壳侧：fsChanged 扇出第二腿＋ctx.reloadActiveSource（ack 总线，没人接＝notice）。
    expect(shellCode, 'fsChanged 消费端扇出 notifyFsTick').toContain('notifyFsTick();');
    expect(shellCode, 'ctx.reloadActiveSource＝ack 失败给明确反馈（⛔ 无声失败）').toContain('reloadActiveSource: () => { if (!requestSourceReload()) showNotice(');
  });
});

/**
 * R371／#202 扩钉（钉十一面之⑪）：watch 事件链（外部改盘 → 壳自动刷新——审查 P1-3
 * 「清单无 watcher」的正主修复）＋`\\?\` verbatim 路径正主修（前端两处 plainPath 代擦的同根病灶）：
 *   a Rust：notify 钉 7.x（Cargo.toml 选型 why）＋手写 mpsc＋时间窗（固定尾窗 300–500ms，
 *     ⛔ 滑窗饿死；⛔ debouncer 全家桶）＋监视点＝project_dir（递归・setup 接线）＋emit
 *     `{vvh:'push',op:'fsChanged'}`（推送先例同通道）；
 *   b Rust 过滤：.vv/.git **路径段**过滤（自写自触发死循环的正主——⛔ 前缀 indexOf 误杀
 *     .gitignore）＋写族事件过滤（读事件⛔ 过——读→刷新→再读的环）＋cargo 口径单测在场；
 *   c Rust norm：canonicalize 后剥 verbatim（`\\?\UNC\` 同族）——窗口标题/status.projectRoot/
 *     MCP 管道名（pipe_name_for 的输入）回普通路径；单测三案在场；
 *   d 前端：IdeShell 只认 `{vvh:'push',op:'fsChanged'}` 的 window message 监听（R367 面板/doc
 *     通道同族过滤形状）→ 300ms 防抖调既有 reload 主人（⛔ 第二套清单拉取）＋卸载摘监听/计时器；
 *   e ⛔ 动 doc 通道（revert 语义是 .djs 既有线）・⛔ watcher 里写盘・前端 Home/TitleBar 的
 *     代擦两处⛔ 本刀碰（主控并行在改——正主修后留作防御，后续刀摘）。
 */
describe('R371／#202：⑪ watch 事件链（外部改盘→壳自动刷新）＋\\?\\ verbatim 正主修', () => {
  const rs = read('src-tauri/src/main.rs');
  const rsProd = rustProdDomain(rs);
  const rsCode = stripComments(rsProd);
  const cargoToml = read('src-tauri/Cargo.toml');
  const shell = read('src/app/IdeShell.tsx');
  const shellCode = stripComments(shell);

  it('⑪a Rust：notify 7.x＋手写 mpsc＋时间窗主人＋监视点接线＋fsChanged 推送（推送先例同通道）', () => {
    expect(cargoToml, 'notify 钉 7.x（选型 why 在 Cargo.toml 注释里）').toContain('notify = "7"');
    expect(cargoToml, '防抖二选一的 why（手写 mpsc＋时间窗 vs debouncer 全家桶）').toContain('notify-debouncer');
    expect(cargoToml, '选型注记挂 R371').toContain('R371');
    expect(rsCode, 'watcher 线程主人（§6-B：拥有权随 ProjectWatcher 交回调用方——换根要能据此回滚；N1/卷八十起带 on_table 表拍腿）').toMatch(/fn spawn_project_watcher\(\s*root: PathBuf,\s*on_change: impl Fn\(\) \+ Send \+ 'static,\s*on_table: impl Fn\(\) \+ Send \+ 'static,\s*\) -> Result<ProjectWatcher, String> \{/);
    expect(rsCode, 'N1 分诊主人：一发事件双比特（通用变更, 摸没摸表）——doc 窗折叠视图靠这条腿跟手编表').toContain('fn watch_event_flags(event: &notify::Event) -> (bool, bool) {');
    expect(rsProd, 'N1 专推腿接线：表拍到了也要 emit bindingsChanged（setup 与 swap 两处接线各一发）').toContain('"op": "bindingsChanged"');
    expect(rsCode, '递归 watch（整棵工程；§6-B 起挂不上＝Err 交回调用方据此回滚）').toContain('watcher\n        .watch(&root, RecursiveMode::Recursive)');
    expect(rsProd, 'setup 接线（project_dir 定下就起 watcher——emit 闭包交进 on_change）').toMatch(/match spawn_project_watcher\(\s*root\.clone\(\),/);
    expect(rsProd, '拥有权落 AppState.project_watcher（⛔ 起完就丢——drop＝stop 会当场掐死）').toMatch(/Ok\(watcher\) => \{\s*\*app\.state::<AppState>\(\)\.project_watcher\.lock\(\)\.unwrap\(\) = Some\(watcher\)\s*\}/);
    // 合并窗：固定尾窗常量＋⛔ 滑窗的 why 在场（选型注释密度）。
    expect(rsCode).toMatch(/const FS_MERGE_WINDOW: std::time::Duration = std::time::Duration::from_millis\(\d+\);/);
    expect(rsProd, '窗形 why（⛔ 滑窗——每事件续期＝连写饿死不发）').toContain('⛔ 滑窗');
    expect(rsProd, '线程形状 why（notify 回调线程 → mpsc → 收账线程；emit 线程安全性有出处）').toContain('收账线程');
    expect(rsCode, '推送信封＝推送先例同形（vvh:push／op:fsChanged）').toContain('json!({ "vvh": "push", "op": "fsChanged" })');
    expect(rsCode, '推送通道＝vvh-message（与 configChanged 同一张）').toMatch(/app\.emit\(\s*"vvh-message"/);
  });

  it('⑪b Rust 过滤：噪声段名册（.vv/.git＋R394 构建产物/依赖三颗）过滤＋写族事件过滤＋cargo 口径单测在场', () => {
    expect(rsCode, '过滤主人①（路径段）').toContain('fn watched_path_is_noise(p: &Path) -> bool {');
    expect(rsCode, '过滤主人②（事件族）').toContain('fn watched_event_is_change(kind: &EventKind) -> bool {');
    // 段名册判（.gitignore/.vvc ⛔ 陪葬——前缀 indexOf 形回潮即红）；R394：构建产物/依赖三颗
    // （node_modules/dist/target）入册——cargo/pnpm 搅动＝fsChanged 风暴⇒reload 洪流（R393 取证二）。
    expect(rsCode, '噪声段名册（五颗显式・大小写不敏）').toMatch(/matches!\(\s*name\.to_ascii_lowercase\(\)\.as_str\(\),\s*"\.vv" \| "\.git" \| "node_modules" \| "dist" \| "target"\s*\)/);
    expect(rsProd, '⛔ is_excluded_dir_name 的 why（点前缀全排除会误伤 .vscode/settings.json）').toContain('显式名册（⛔ is_excluded_dir_name');
    // 写族过滤：读事件⛔ 过（读→刷新→再读的环断在事件族上）。
    expect(rsCode, '写族判（Create/Modify/Remove）').toContain('EventKind::Create(_) | EventKind::Modify(_) | EventKind::Remove(_)');
    // cargo 侧口径测试在场（file_op_tests 形——纯函数×真断言，⛔ 永真）。
    expect(rs, '段过滤三案（噪/非噪）').toContain('fn noise_filter_matches_whole_segments_only()');
    expect(rs, 'R394 构建产物/依赖案（三颗入册＋.vscode/.gitignore 照旧非噪）').toContain('fn noise_filter_covers_build_and_dependency_dirs()');
    expect(rs, '读事件反钉在场').toContain('读事件⛔ 过');
    expect(rs, '事件族口径').toContain('fn change_filter_admits_write_families_and_denies_reads()');
    expect(rs, '合并窗口径（开一次・并账・到点一发・清台）').toContain('fn merge_window_opens_once_per_burst_and_emits_once()');
    expect(rs, '窗宽契约钉（300–500ms）').toContain('fn merge_window_stays_inside_the_300_500ms_contract()');
  });

  it('⑪c Rust norm 正主修：剥 verbatim（UNC 同族）＋单测三案——标题/status.projectRoot/MCP 管道名回普通路径', () => {
    // norm 本体＝canonicalize 后过 strip 主人（⛔ 两处各写一遍剥法）。
    expect(rsCode, 'norm 走 strip 主人').toContain('strip_verbatim(path.canonicalize().unwrap_or_else(|_| path.to_path_buf()))');
    expect(rsCode, 'strip 主人在场').toContain('fn strip_verbatim(p: PathBuf) -> PathBuf {');
    expect(rsCode, 'UNC verbatim 分支（\\\\?\\UNC\\ → \\\\server\\share）').toContain('strip_prefix(r"\\\\?\\UNC\\")');
    expect(rsCode, '普通 verbatim 分支').toContain('strip_prefix(r"\\\\?\\")');
    // 单测三案（verbatim/UNC/普通）＋真目录案在场。
    expect(rs, 'verbatim/UNC/普通三案').toContain('fn strip_verbatim_yields_plain_windows_and_unc_paths()');
    expect(rs, '真目录案（Windows canonicalize 后⛔ 带 verbatim）').toContain('fn norm_returns_a_plain_path_for_a_real_directory()');
    expect(rs, 'canonicalize 失败落回案').toContain('fn norm_falls_back_to_the_original_when_it_cannot_canonicalize()');
    // why 注记：管道名那半病灶要点名（verbatim 进哈希＝两壳各算各的管）。
    expect(rsProd, '管名病灶 why 在场').toContain('pipe_name_for');
  });

  it('⑪d 前端：fsChanged 监听（R367 过滤形状字面）→300ms 防抖调既有 reload 主人＋卸载摘干净', () => {
    expect(shellCode, '挂 window message 监听（垫片把 vvh-message 转 window message）').toContain("window.addEventListener('message', onFsChanged)");
    expect(shellCode, '卸载摘监听（⛔ 泄漏）').toContain("window.removeEventListener('message', onFsChanged)");
    // 过滤形状＝R367 面板/doc 通道同族字面（只认这一张——⛔ 万能口）。
    expect(shellCode, "过滤形状字面（只认 vvh:'push'＋op:'fsChanged'）").toContain("d.vvh !== 'push' || d.op !== 'fsChanged'");
    expect(shellCode, '桌面壳才挂（非桌面壳⛔ 空转）').toContain('if (!isDesktopShell()) return;');
    // 防抖链：重入清计时器＋300ms 后调**既有** reload 主人（⛔ 另写第二套清单拉取）。
    // R383 改判：恰 2 处放宽为 ≥2——布局持久化/命令面板每添一颗防抖 effect 都合法 +2（『该清的要清』而非『恰好两处』）。
    expect((shellCode.match(/clearTimeout\(timer\)/g) ?? []).length, '清计时器 ≥2（重入防抖＋卸载收尾，家族只增不减）').toBeGreaterThanOrEqual(2);
    expect(shellCode, '防抖目标＝reload 主人（⛔ 第二套清单拉取回潮）').toContain('timer = setTimeout(reload, 300);');
    // ⛔ 动 doc 通道：监听体只报「工程变了」——revert 语义是 .djs 既有线（切片判，⛔ 全文件误伤）。
    const fsIdx = shellCode.indexOf('const onFsChanged');
    expect(fsIdx, 'onFsChanged 主人在场').toBeGreaterThan(-1);
    const fsBody = shellCode.slice(fsIdx, shellCode.indexOf("}, []);", fsIdx));
    expect(fsBody.includes("'doc'"), 'fsChanged 监听⛔ 摸 doc 通道（revert 语义是 .djs 既有线）').toBe(false);
    // R423：消费端扇出第二腿——清单层照旧防抖刷清单，源码格层 notifyFsTick 广播各自对账。
    expect(fsBody, 'notifyFsTick 在 onFsChanged 监听体内').toContain('notifyFsTick();');
    expect(fsBody, '既有 300ms 防抖 reload 链原样（⛔ 本刀动它）').toContain('timer = setTimeout(reload, 300);');
  });
});

/**
 * R376／#202 扩钉（钉十二面之⑫）：AI 面板 assistant-ui 全套（R354 用户裁决②转正——壳右栏的
 * 假占位换成真 AI 对话面）：
 *   a AIPanel.tsx 在场＋IdeShell AI 栏整颗换装（保持瘦：runtime 桥/事件翻译/状态行都在 AIPanel）＋
 *     占位句「AI 助手住在电路画布里」退役反钉（IdeShell/AIPanel 可执行码⛔ 回潮・en.ts 死键随葬）＋
 *     「打开空白画布」真通道钮随行（搬进 AIPanel 底部——两张脸断链＝红）；
 *   b assistant-ui 两颗依赖真用上（package.json deps＋AIPanel import 面——⛔ 只装不用）；
 *   c runtime 桥形状（useLocalRuntime custom runtime＋ChatModelAdapter＋getAgentHost().run 既有桥面
 *     真调用＋onEvent 事件喂块＋NDJSON 六型翻译——text 增量/tool_use 在途卡/shell 补结果/
 *     file_edit 成卡/error ⚠ 进流/done 收口——ChatPanel 同一套形状＝两张脸一个真源）；
 *   d 流式 markdown（MarkdownTextPrimitive）＋工具卡（MessagePrimitive.Parts tools.Fallback 现成位）
 *     ＋消息/线程/输入三面都是现成 primitive（⛔ 手搓第二套渲染）；
 *   e HITL 边界（在途审批状态行 data-workbench-ai-approvals 读 pendingApprovals 真读数指路浮卡＋
 *     审批刷新照 statusDock 三触发纪律＋⛔ bridgeAgentApproval/data-vv-approval 回潮＝重做审批 UI）；
 *   f 诚实边界（status 问不出照说・宿主没报 agent 段照说・browser 无 runtime 直说＋输入面停用・
 *     失败原句 ⚠ 进流——⛔ 假流式・⛔ 假输入框）；
 *   g 两张脸注在场（与画布浮动 ChatPanel 同一 agent 通道——刻意保留的 why，咬原文）＋en 新键
 *     （完备性闸双向咬着）。
 *   h R377 后端下拉搬进壳面板（「谁在答」行旁）：选项＝名册真值 status.agent.rows（agentBackends.json
 *     真源的宿主读数，⛔ 前端自列第二份名册）・当前值＝宿主真值・available 照实标（disabled＋title
 *     说为什么——R200 同款）・切换＝getAgentHost().configure(id, {}) 既有通道（ChatPanel 同款
 *     RPC agentConfig，⛔ 第二套切换路）・成功后再读一次 status（「谁在答」由真值刷新）・失败脸
 *     （⛔ 吞声）・「下一轮生效」真语义注（agent.rs::run 每轮 spawn 现读 CURRENT——⛔ 热切谎称）。
 *   i R377 file_edit 诚实内容卡：全文进 result（翻译层⛔ 截 600——截了「展开全文」就是假全文）・
 *     卡面默认折 600 照旧＋展开/收起 toggle（展开＝120px 高帽一并摘）・「在源码格打开」门槛＝
 *     isVerilogPath（shared/verilogDomain 域界主人——⛔ 前端自列扩展名第二权威；md/txt/svh 的
 *     readSource 域门不开，按钮给了也只会喂错误脸）＋requestIdeOpen kind:'src'・⛔ 伪造 diff 反钉
 *     （file_edit 事件只有新内容没有旧文——对照卡等下一刀 agent 事件扩形，本刀一张对照线⛔ 画）。
 *   j R377 ideBus 第四档 kind:'src'（{kind:'src'; path}——本刀正当扩形）＋IdeShell 抽 openSource
 *     主人：订阅分流补 src 档・侧栏 onActivate 的 src 分支委派同一颗（H 刀按 params.path 认格/
 *     去重的逻辑只住一颗——⛔ 两处各写格 id 迟早漂成两种开格）。
 * 锚纪律同 R369/R370：新锚一律 data-workbench-ai-* 结构锚（本 describe 自钉）；ide.css 白名单外——
 * 面板样式内联（引用 --ide-* 令牌），⛔ 在 ide.css 长新块。
 */
describe('R376／#202：⑫ AI 面板（assistant-ui 全套——壳右栏真对话面）', () => {
  const shell = read('src/app/IdeShell.tsx');
  const shellCode = stripComments(shell);
  const en = read('src/i18n/en.ts');
  const pkg = JSON.parse(read('package.json'));
  // R376 新文件懒读（⑦/⑧ 同族守则：缺席只红消费它的 it——⛔ describe 层一刀切死整份尺）。
  const readPanel = () => read('src/app/AIPanel.tsx');

  it('⑫a AIPanel 在场＋IdeShell AI 栏整颗换装＋占位句退役反钉（en 死键随葬）＋通道钮随行', () => {
    const panelCode = stripComments(readPanel());
    expect(shellCode, "IdeShell import AIPanel（./AIPanel——AI 栏本体出这颗新文件）").toContain("import AIPanel from './AIPanel'");
    expect(shellCode, 'AI 栏渲染 AIPanel 整颗（ IdeShell 保持瘦）').toContain('<AIPanel />');
    // R407／I5 归位改判：切换主人从固定列 state（setAuxOpen）换成 dockview 面板开关（toggleAux
    // ——活动栏/「查看」菜单/命令面板三路同一颗；详钉在尾 describe「R407／I5」）。
    expect(shellCode, 'AI 栏切换钮照旧同一颗主人（toggleAux）').toContain('const toggleAux = () =>');
    // 占位句退役反钉（只咬可执行码——⑨ 同族守则：退役 why 的注释里写着那串不算回潮）。
    expect(panelCode.includes('住在电路画布里'), '占位句回潮（AIPanel 可执行码——那句已随 assistant-ui 转正退役）').toBe(false);
    expect(en.includes("'AI 助手住在电路画布里：画布上的浮动按钮。':"), 'en.ts 死键随葬失败（留着＝孤儿键，完备性闸同罪）').toBe(false);
    // 通道钮搬进 AIPanel 底部（同一 agent 通道两张脸之间的真通道——⛔ 从面板里消失＝断链）。
    expect(panelCode, '去画布的真通道钮（data-workbench-open-canvas——R363 锚随行）').toContain('data-workbench-open-canvas');
    expect(panelCode, '通道钮＝requestIdeOpen 开壳内画布格（ideBus 同一颗主人——⛔ location.href 跳页）').toMatch(/requestIdeOpen\(\{\s*kind:\s*'canvas'/);
    // R579（真窗量到底部那颗钮）：文案「打开空白画布（AI 助手在线）」里那截括号＝**没有状态来源的断言**
    // ——agent 没连上时它照样念「在线」。钮只说自己确定的事（去画布），通道含义进 title（⛔ 猜状态）。
    expect(panelCode, '通道钮⛔ 再挂无状态来源的「在线」断言（R579）').not.toContain('打开空白画布（AI 助手在线）');
    expect(en.includes("'打开空白画布（AI 助手在线）':"), 'en.ts 该键随葬失败（孤儿键，完备性闸同罪）').toBe(false);
  });

  it('⑫b assistant-ui 两颗依赖真用上（package.json deps＋AIPanel import 面——⛔ 只装不用）', () => {
    expect(pkg.dependencies['@assistant-ui/react'], '@assistant-ui/react 在 deps').toBeTruthy();
    expect(pkg.dependencies['@assistant-ui/react-markdown'], '@assistant-ui/react-markdown 在 deps').toBeTruthy();
    const panel = readPanel();
    expect(panel, "runtime/primitives 出 '@assistant-ui/react'").toContain("from '@assistant-ui/react'");
    expect(panel, "流式 markdown 出 '@assistant-ui/react-markdown'").toContain("from '@assistant-ui/react-markdown'");
    // React 19 兼容凭据（装的时候就该验——peer 名单写进 why，别靠 --force 硬装蒙混）。
    expect(panel, 'React 19 兼容 why（peer ^18||^19 实读——⛔ --force 硬装）').toContain('peer');
  });

  it('⑫c runtime 桥形状：useLocalRuntime custom runtime＋ChatModelAdapter＋agentHost 既有桥面真调用＋NDJSON 六型翻译', () => {
    const panel = stripComments(readPanel());
    expect(panel, 'custom runtime＝useLocalRuntime（assistant-ui 的桥口）').toContain('useLocalRuntime(');
    expect(panel, 'ChatModelAdapter 形状（run＝async 生成器——增量喂块的正主）').toContain('ChatModelAdapter');
    expect(panel, '既有桥面真调用（getAgentHost()——两壳同一颗收口，⛔ 第二套启动路）').toContain('getAgentHost()');
    expect(panel, 'agent 一轮＝host.run（prompt 进既有 spawn 链）').toContain('.run(');
    expect(panel, 'NDJSON 事件喂块（onEvent——agentHost 的消费面）').toContain('onEvent');
    // 六型翻译（ChatPanel onEvent 分支对表——两张脸一个真源；缺一型＝那型事件在面板上失明）。
    for (const k of ["case 'text'", "case 'tool_use'", "case 'shell'", "case 'file_edit'", "case 'error'", "case 'done'"]) {
      expect(panel, `事件翻译缺 ${k}`).toContain(k);
    }
    expect(panel, 'tool_use → tool-call part（现成组件位的形状——⛔ 手搓第二套）').toContain("'tool-call'");
    expect(panel, '流式增量并入文本块（⛔ 每事件另起一块＝流碎）').toContain("last.text + (e.text ?? '')");
    expect(panel, 'prompt＝最后一颗用户消息的真文本').toContain('lastUserText');
  });

  it('⑫d 流式 markdown＋工具卡＋消息/线程/输入三面（现成 primitive——⛔ 手搓第二套渲染）', () => {
    const panel = stripComments(readPanel());
    expect(panel, '流式 markdown＝MarkdownTextPrimitive（@assistant-ui/react-markdown）').toContain('MarkdownTextPrimitive');
    expect(panel, '工具卡＝tools.Fallback 现成组件位').toContain('tools: { Fallback: AgentToolCard }');
    expect(panel, '消息块＝MessagePrimitive.Parts').toContain('MessagePrimitive.Parts');
    expect(panel, '线程面＝ThreadPrimitive').toContain('ThreadPrimitive.');
    expect(panel, '输入面＝ComposerPrimitive（Send/Cancel 现成件——⛔ 手搓发送链）').toContain('ComposerPrimitive.');
    expect(panel, '用户/助手分流＝ThreadPrimitive.Messages components').toContain('components={{ UserMessage, AssistantMessage }}');
  });

  it('⑫e HITL 边界：在途审批状态行（pendingApprovals 真读数指路浮卡）＋⛔ 重做审批 UI 回潮', () => {
    const panel = stripComments(readPanel());
    expect(panel, '审批状态行锚（data-workbench-ai-approvals）').toContain('data-workbench-ai-approvals');
    expect(panel, '在途数＝宿主真读数（status.pendingApprovals——⛔ 编数）').toContain('pendingApprovals');
    // 指路不重做：审批 UI 正主＝approvalClient 浮卡（desktop.ts 自装、全窗可见）——面板里长出
    // 第二套（发审批回执/画审批卡）＝双头审批，红。
    expect(panel.includes('bridgeAgentApproval'), 'bridgeAgentApproval 调用点回潮（审批回执只归浮卡——面板只指路）').toBe(false);
    expect(panel.includes('data-vv-approval'), 'data-vv-approval 审批卡回潮（浮卡的正主形状⛔ 第二张）').toBe(false);
    // 刷新纪律照 statusDock：op=approval（审批卡上下）＋op=agent done/error（一轮收尾）——⛔ 轮询。
    expect(panel, "审批卡上下触发（op:'approval'）").toContain("d.op === 'approval'");
    expect(panel, "agent 一轮收尾触发（op:'agent'）").toContain("d.op === 'agent'");
    expect(panel.includes('setInterval'), '定时轮询回潮（status 每读必进账 §9.5——轮询＝账本灌水）').toBe(false);
  });

  it('⑫f 诚实边界：问不出照说・宿主没报照说・browser 无 runtime 直说＋失败 ⚠ 进流（⛔ 假流式・假输入框）', () => {
    const panel = stripComments(readPanel());
    expect(panel, 'status 读失败的脸（问不出本身上屏——statusDock 同款）').toContain('暂时读不到 AI 服务状态，请稍后重试。');
    expect(panel, 'status 读失败有真重试钮（⛔ 只叫用户稍后重试）').toContain('data-workbench-ai-status-retry');
    expect(panel, '重试钮走同一颗 refresh').toContain('onClick={() => void refresh()}');
    expect(panel, '宿主没报 agent 段的脸（⛔ 折回编一句「已就绪」）').toContain('模型信息暂时读不到。');
    expect(panel, 'browser 无 runtime 直说（⛔ 假输入框）').toContain('浏览器预览不能使用 AI 助手。请打开桌面版应用或 VS Code 扩展后再试。');
    expect(panel, '无 runtime＝输入面只读保焦（readOnly + aria-disabled 传到 Composer.Input）').toContain('readOnly={noHost || !canSend}');
    expect(panel, '失败原句进流（⚠ 前缀——ChatPanel 同款；⛔ 静默吞）').toContain('⚠ ${');
    // 谁在答＝宿主真值（名册 label 是数据——R667am 起后端身份只由下拉念一次，⛔ 再写一行文本）。
    expect(panel, '名册真值找 backend 那颗（currentBackend）').toContain("const currentBackend = agent?.rows.find((r) => r.id === agent.backend);");
    expect(panel, '后端身份只由下拉念一次（backendLabel）').toContain('{backendLabel(r.id, r.label)}');
  });

  it('⑫g 两张脸注在场＋en 新键（完备性闸双向咬着）', () => {
    // 两张脸注是刻意保留的 why（与画布浮动 ChatPanel 同一 agent 通道）——咬**原文**（含注释），⛔ stripComments。
    const panelRaw = readPanel();
    expect(panelRaw, '两张脸注（同一 agent 通道两张脸——ChatPanel 原样保留的 why）').toContain('同一 agent 通道的两张脸');
    const en = read('src/i18n/en.ts');
    for (const k of [
      '暂时读不到 AI 服务状态，请稍后重试。',
      '模型信息暂时读不到。',
      '浏览器预览不能使用 AI 助手。请打开桌面版应用或 VS Code 扩展后再试。',
      '{n} 项待你审批——请在当前会话内处理。',
      '退出码 {n}',
      '这一轮在结果回来前就结束了。',
      '未完成',
      '已打开编译画布',
      '（这轮没有输出。）',
      '停止',
    ]) {
      expect(en.includes(`'${k}':`), `en.ts 缺键：${k}`).toBe(true);
    }
  });

  it('⑫i 块二（2026-11-07 真机实锤）：abort 支的在途工具卡**就地**结算（⛔ 换新元素＝僵尸「运行中…」永挂屏上）', () => {
    const panel = stripComments(readPanel());
    // abort 支＝「回执非真杀」那句 debug 与紧随的 return 之间——在途卡必须在这支里就地折成真话
    // （aborted 后的 yield 被 runtime 丢弃；parts 元素与已交付的 [...parts] 共享对象引用，
    //   cancelled 那拍整树重渲染照得见——换新元素＝已交付的还是旧对象）。
    const seg = panel.split("console.debug('[ai] agent_oc_abort 回执非真杀：', outcome);")[1]?.split('return;')[0] ?? '';
    expect(seg, 'abort 支找不到了（adapter 结构变了要同步本闸）').toBeTruthy();
    expect(seg, 'abort 支没结算在途卡＝僵尸「运行中…」（vv-interrupt ①② 实锤的那颗）').toContain('p.result === undefined');
    expect(seg, '结算必须**就地**（显式可变视图——换新元素＝已交付的旧对象照挂）').toContain('const w = p as { result?: unknown; isPreliminary?: boolean };');
    // 三条收场路各一份同句：abort 的普通在途卡、真杀成的未答审批卡、正常收口防御。
    const sentence = "'这一轮在结果回来前就结束了。'";
    const n = panel.split(sentence).length - 1;
    expect(n, '结算句该恰好三颗（abort 在途卡＋真杀审批卡＋正常收口防御）').toBe(3);
    expect(seg.split(sentence).length - 1, 'abort 支恰两颗：普通在途卡与真杀后的未答审批卡').toBe(2);
    const settledSeg = panel.split('await done;')[1]?.split("if (parts.length === 0)")[0] ?? '';
    expect(settledSeg.split(sentence).length - 1, '正常收口恰一颗：没等到结果的在途卡').toBe(1);
    // 死亡旗（同日②实锤）：settled/abort 后迟发事件不收——垂死进程/管道缓冲的迟发 tool_use 落进共享
    // parts＝没人再折＝新僵尸卡。钉：onEvent 进门先问旗、两条死路都立旗（abort 支＋run 的 then）。
    expect(panel, 'onEvent 没查死亡旗（迟发事件照收＝新僵尸卡的产线）').toContain('if (dead) return;');
    const flagSites = panel.split('dead = true;').length - 1;
    expect(flagSites, '立旗点少于三处（abort 支／then／catch——少一处＝那条路的迟发事件照进）').toBeGreaterThanOrEqual(3);
    // ① 残影那半：空壳消息的 Empty 提示「运行中…」与 ⏹ 已停止同屏互斥——Empty 必须真在跑才画
    // （挂 thread messages 的 running 真源，⛔ 无条件 <p>）。
    expect(panel, 'Empty 提示没挂 running 真源＝abort 收尾后空壳「运行中…」残影').toContain('Empty: EmptyRunningHint');
    expect(panel, 'EmptyRunningHint 读的是别处的状态＝同一颗病换个位').toContain("m.role === 'assistant' && m.status?.type === 'running'");
  });

  it('⑫h R377 后端下拉搬进壳面板（谁在答行旁——名册真值＋ChatPanel 同款通道＋切换后真读刷新）', () => {
    const panel = stripComments(readPanel());
    expect(panel, '下拉锚（data-workbench-ai-backend——⑫ 锚纪律：data-workbench-ai-*）').toContain('data-workbench-ai-backend');
    // 选项＝名册真源的宿主读数（status.agent.rows）——⛔ 前端自列 mock/aider/claude 第二份名册。
    expect(panel, '选项＝名册真值（agent.rows map）').toContain('(agent?.rows ?? []).map(');
    expect(panel, '当前值＝宿主真值（agent.backend——⛔ 本地 state 先行假装切成）').toContain("value={agent?.backend ?? ''}");
    expect(panel, '不可用项仍可选（先存配置），label 照实标「本机没找到」').toContain("{backendLabel(r.id, r.label)}{r.available ? '' : ` · ${t('本机没找到')}`}");
    expect(panel, '不可用项不再用 disabled 藏掉（先存配置＝当前 UI 语义）').not.toContain('disabled={!r.available}');
    expect(panel, '不可选要说得出为什么（title why｜本机没找到——R200 同款诚实）').toContain("t('本机没找到 {bin}（或设 {env}）'");
    // 切换＝ChatPanel 同款既有通道（getAgentHost().configure——RPC agentConfig），⛔ 第二套切换路。
    // Rust 已按 backend 分槽：交 {}＝继承目标后端自己的内存配置，切回时模型/密钥/端点/权限原样回来。
    expect(panel, '切换走既有 configure 通道').toContain('configure(id as AgentBackend, {});');
    const switchArgs = /getAgentHost\(\)\)\.configure\(id as AgentBackend, \{([^}]*)\}\)/.exec(panel)?.[1] ?? '';
    expect(switchArgs, '切换不把别后端配置带进目标槽').toBe('');
    expect(panel, '切换成功后重新读真实状态').toContain('await refresh();');
    // 切换成功后再读一次 status（「谁在答」由真值刷新——ChatPanel「切换后再问一次」同款；
    // 轮询反钉 ⑫e 已咬全面板，这里不再放第二颗 setInterval 钉）。
    expect(panel, '切换成功后再读 status（⛔ 本地改 state 假装切成）').toMatch(/await refresh\(\);[\s\S]{0,80}flashNote\(t\('已切到/);   // R424 批次①：回执上屏搬 useTransientNote
    expect(panel, '切换 AI 服务失败脸（⛔ 吞声）').toContain("t('切换 AI 服务失败：{msg}'");
    // 切换真语义注（agent.rs 实读：每轮 spawn 现读 CURRENT＝下一轮生效，正在跑的那轮照旧——
    // ⛔ 谎称热切）——头注咬原文＋select title 上屏说真话。
    expect(readPanel(), '切换真语义注在场（每轮 spawn 现读——头注 why）').toContain('每轮 spawn 时现读');
    expect(panel, '「下一轮生效」上屏（select title 说真话）').toContain("t('AI 服务：正在跑一轮，结束后再切换（当前轮照旧跑完）。')");
  });

  it('⑫h2 permissionMode 状态契约：配置可空、status.agent 回同名档位、清除不靠前端映射', () => {
    const host = read('src/lib/host/agentHost.ts');
    const configShape = /export interface AgentConfig \{([\s\S]*?)\n\}/.exec(host)?.[1] ?? '';
    expect(configShape, 'AgentConfig 形状抽不到＝这把尺瞎了').toContain('permissionMode?: string | null;');
    const desktop = read('src/lib/host/desktop.ts');
    const readoutShape = /export interface AgentReadout \{([\s\S]*?)\n\}/.exec(desktop)?.[1] ?? '';
    expect(readoutShape, 'AgentReadout 形状抽不到＝这把尺瞎了').toContain('permissionMode?: string | null;');
    const rsAgent = rustProdDomain(read('src-tauri/src/agent.rs'));
    expect(rsAgent, 'agentConfig merge 必须保留缺席继承／显式 null 清').toContain('inherit("permissionMode", |c| c.permission_mode.clone())');
    expect(rsAgent, 'status.agent 必须回 permissionMode 档名').toContain('"permissionMode": permission_mode');
    expect(rsAgent, '权限档回落只许 Rust agent_posture，前端不造映射').toMatch(/let mode = if known \{\s*requested\.clone\(\)\s*\} else \{\s*"default"\.to_string\(\)\s*\};/);
  });

  it('⑫i 工具活动默认紧凑（全文 result＋完整展开回路＋在源码格打开——⛔ 伪造 diff 反钉）', () => {
    const panel = stripComments(readPanel());
    const card = stripComments(read('src/app/AgentToolCard.tsx'));
    expect(panel, 'file_edit 全文进 result＋old 透传').toContain("const result = { path, content: e.content ?? '', old: e.old ?? '' };");
    expect(card, '默认整卡收起').toContain('const [expanded, setExpanded] = useState(false);');
    expect(card, '完整展开回路').toContain('{expanded && (');
    expect(card, '展开态报屏（无内容时不谎报可展开——R667bv 收紧）').toContain('aria-expanded={canExpand ? expanded : undefined}');
    expect(card, '展开区 id 只在展开时挂（collapsed 不指向缺席节点）').toContain('aria-controls={expanded ? detailId : undefined}');
    expect(card, '展开 toggle 锚').toContain('data-workbench-ai-expand');
    expect(card, '展开文案').toContain("t('展开全文')");
    expect(card, '收起文案').toContain("t('收起全文')");
    expect(card, '详情只在展开时挂载').toContain('data-workbench-ai-tool-detail');
    expect(card, '长输出在详情区内滚动').toContain('maxHeight: 360');
    expect(card, '⛔ 旧的 600 字半展开预览回潮').not.toContain('detail.slice(0, 600)');
    expect(card, '200KB 诚实渲染帽').toContain('const EXPAND_RENDER_CAP = 200000;');
    expect(panel, '域界主人判（isVerilogPath）').toContain('isVerilogPath(reviewPath)');
    // R585 随动改钉（真信号，⛔ 摘断言）：这颗判据的实参从 `path` 换成 `reviewPath`——门面写
    // （MCP 那三颗）的卡面没有 `file_edit` 那颗 path，落点只在认领到的审阅面 `rel` 里；
    // 原形 `isVerilogPath(path)` 会让门面写永远拿不到「在源码格打开」。真源仍＝卡面那颗路径。
    expect(panel, 'R585：reviewPath 真源＝卡面 path ⇄ 门面写认领到的 rel（⛔ 另猜一颗路径）')
      .toMatch(/const reviewPath = path \|\| facade\?\.rel \|\| '';/);
    expect(panel, 'ideBus src 档真发').toMatch(/requestIdeOpen\(\{\s*kind:\s*'src',\s*path:\s*target\s*\}\)/);
    expect(card, '开格钮锚').toContain('data-workbench-ai-open-src');
    // R585（真窗实锤的第二颗真因，⛔ 记成「认领没成功」）：审阅面原先住在 `expanded` 那块里＝
    // 用户必须先点「展开全文」（那动作的语义是读原始输出）才看得见「丢弃这块」——裁决面被埋进日志面。
    // 修＝摆到**卡面常显**（file_edit 那颗同受益：R581 那句「主运行时 0 次上屏」有两条腿，这是第二条）。
    {
      const face = card.indexOf('{diffReview}');
      const detail = card.indexOf('{expanded && (');
      expect(face, 'R585：{diffReview} 在册').toBeGreaterThan(-1);
      expect(detail, '展开全文区在册').toBeGreaterThan(-1);
      expect(face < detail, 'R585：审阅面⛔ 被展开全文埋（必须排在 expanded 块之前）').toBe(true);
      expect((card.match(/\{diffReview\}/g) || []).length, 'R585：⛔ 两份呈现（卡面一处就够）').toBe(1);
    }
    expect(card, 'R585：落点第二真源＝调用方递进来的 openSourcePath（门面写卡面 args.path/result.path 缺席）')
      .toContain("openSourcePath || ''");
    expect(card, 'R585：开格钮判据＝路径＋回调在场（域界由调用方 isVerilogPath 把守，⛔ 这张卡再判一遍档名）')
      .toMatch(/\{\s*path\s*&&\s*onOpenSource\s*&&/);
    expect(panel, 'R585：wrapper 真递 openSourcePath＝reviewPath').toContain('openSourcePath={reviewPath || undefined}');
    expect(panel.includes('改前'), '⛔ 伪造改前/改后对照').toBe(false);
    for (const k of ['AI 服务：正在跑一轮，结束后再切换（当前轮照旧跑完）。', '展开全文', '收起全文', '在源码格打开']) {
      expect(en.includes(`'${k}':`), `en.ts 缺键：${k}`).toBe(true);
    }
  });

  it('⑫j R377 ideBus 第四档 kind:\'src\'＋IdeShell openSource 主人（侧栏与总线同一颗）', () => {
    const bus = read('src/app/ideBus.ts');
    expect(bus, '第四档形状（R384 扩 line／B66 扩 column／B67 扩 preview）').toContain("{ kind: 'src'; path: string; name?: string; line?: number; column?: number; preview?: boolean }")
    expect(bus, '档数注随行（三档→四档）').toContain('四档');
    expect(shellCode, '订阅分流补 src 档（IdeShell 收端）——R384 起 line 透传／B66 起 column 走 jumpToHit').toContain("if (d.column !== undefined) jumpToHit(d.path, d.line ?? 1, d.column);");
    expect(shellCode, '无 column＝openSource（B67 起透传 preview 旗）').toContain('else openSource(d.path, d.line, { preview: d.preview });');
    expect(shellCode, 'openSource 主人在场（H 刀格 id 逻辑的收口）——R384 起带 line 参、B32 起带预览旗').toContain('const openSource = (path: string, line?: number, opts?: { preview?: boolean })');
    expect(shellCode, '去重按 params.path 认格（R370 逻辑原样——⛔ 只认面板 id）').toContain("(p.params as { path?: string } | undefined)?.path === path");
    // 侧栏开格委派同一颗（⛔ 两处各写格 id/去重＝迟早漂成两种开格）——4-① 后三节统一树
    // onOpenFile/onPreviewFile 双路直委（单击预览、双击转正＝统一树行内分流，openSource 一颗主人）。
    expect(shellCode, '统一树 onOpenFile＝openSource 委派（三节同传）').toContain('onOpenFile={(rel) => openSource(rel)}');
    expect(shellCode, '统一树 onPreviewFile＝预览开（单击＝预览、转正走双击/编辑）').toContain('onPreviewFile={(rel) => openSource(rel, undefined, { preview: true })}');
    expect(shellCode, '统一树 onOpenDoc＝openDoc 委派').toContain('onOpenDoc={(rel) => openDoc(rel)}');
    const uCode12j = stripComments(read('src/app/UnifiedTree.tsx'));
    expect(uCode12j, '统一树行内⛔ 再造开格链（分流经 props 回调——⛔ 第二套开格）').not.toContain('addPanel');
  });
});

describe('R381／#202：命令面板＋文件快开（cmdk 双模）', () => {
  // 顶层 describe 自读（read 是模块级主人；命名 R381L 避开任何外层 describe 的局部作用域）
  const shellR381L = read('src/app/IdeShell.tsx');
  const tbR381L = read('src/app/TitleBar.tsx');
  const cp = read('src/app/CommandPalette.tsx');
  const cpCode = stripComments(cp);
  it('⑬a 面板在场：cmdk 双模（Command.Dialog open/onOpenChange・Empty・Group heading）＋真 run（⛔ 假动作）', () => {
    expect(cpCode, 'cmdk 库真用上').toContain("from 'cmdk'");
    expect(cpCode, '双模显式分（files/commands）').toContain("props.mode === 'files'");
    // R667sf：空态从 cmdk 的 Command.Empty 换成一颗 disabled 的哨兵 Item——
    // 视觉同款，读屏还能听到「没有匹配的项（不可用）」，且 Enter 不会抓到不存在的行。
    expect(cpCode, 'Empty 空态在场（disabled 哨兵 Item）').toContain('value="__vv-palette-empty" disabled');
    expect(cpCode, '空态有可见字').toContain("t('没有匹配的项')");
    expect(cpCode, 'Group heading 分组在场').toContain('Command.Group');
    expect(cpCode, 'onSelect 关面板再 run（⛔ 面板留在屏上）').toContain('props.onClose(); item.run()');
  });
  it('⑬b 键位＝注册表真绑（批次 A1：旧手写 if 链退役——全局处理器只认 resolveKeybinding）', () => {
    const shellCode = stripComments(shellR381L);
    const defsCode = stripComments(read('src/app/commands/definitions.ts'));
    expect(shellCode, '全局 keydown 走注册表解析（⛔ 回潮手写 k=== 链）').toContain('resolveKeybinding(e, ctxRef.current, platform)');
    expect(shellCode.includes("k === 'p'"), '手写字面键表 ⛔ 回潮').toBe(false);
    expect(defsCode, 'Ctrl+Shift+P＝命令模在册').toContain("base: 'Mod+Shift+P'");
    expect(defsCode, 'Ctrl+P＝文件模在册').toContain("base: 'Mod+P'");
    expect(defsCode, 'Ctrl+B＝侧栏 toggle（VS Code 缺省）在册').toContain("base: 'Mod+B'");
    expect(shellCode, '命令接真通道：打开工程走那颗共用决策主人（批次⑭：⛔ 直调 command 各开各的；R523·G13 加 catch 臂）').toContain('openProject: () => { void openProjectWindow().then(reportOpenWindow).catch(reportOpenFailure); }');
    expect(read('src/app/openWindowDecision.ts'), '真通道住在决策主人里（无 root＝挑目录框・有 root＝直开）').toContain("desktopInvoke('vvh_open_project', root ? { root } : {})");
    expect(shellCode, '文件快开走 ideBus src 档').toContain("kind: 'src', path: rel");
    expect(shellCode, '文件快开走 ideBus doc 档').toContain("kind: 'doc', path: rel");
  });
  it('⑬d 批次②：双模数据源全真（命令＝注册表投影+勾态上脸；文件＝全树走＋预算帽点名＋防抖排序）', () => {
    const shellCode = stripComments(shellR381L);
    expect(shellCode, '文件域＝quickOpen 走树（⛔ 编译域清单冒充完整回潮）').toContain('walkQuickOpenFiles');
    expect(shellCode.includes("id: 'file:' + s"), '旧 listSources 映射构造 ⛔ 回潮').toBe(false);
    expect(shellCode, 'fsChanged 拨脏＝下次开面板重走（增量化刷新）').toContain('quickDirty.current = true');
    expect(shellCode, 'MRU 台账持久化键在场').toContain('QUICKOPEN_MRU_KEY');
    expect(shellCode, '诚实注脚递给面板').toContain('notice={quickNotice}');
    expect(cpCode, '过滤收回自家（⛔ cmdk 缺省全量重扫）').toContain('shouldFilter={false}');
    expect(cpCode, '输入防抖接线（⛔ 每键全量重排）').toContain('QUICKOPEN_DEBOUNCE_MS');
    expect(cpCode, '排序＝rankQuickOpenItems（fuzzy+MRU+渲染预算）').toContain('rankQuickOpenItems');
    expect(cpCode, '勾态上脸＝codicon-check（TitleBar 菜单同款手法）').toContain('codicon-check');
    expect(cpCode, '截断/盘点注脚挂载点在场').toContain('data-workbench-quickopen-notice');
    expect(stripComments(read('src/app/commands/index.ts')), 'isChecked 投影进 palette（⛔ 勾态只住菜单）').toContain('d.isChecked(ctx)');
  });
  it('⑬c 中框真钮：点击开面板＋死占位 title 退役', () => {
    const tbCode = stripComments(tbR381L);
    expect(tbCode, '中框 onClick＝onOpenPalette').toContain('onClick={onOpenPalette}');
    expect(tbR381L.includes('命令面板在 P1 接入 cmdk 后可用'), '死占位 title ⛔ 回潮').toBe(false);
    expect(stripComments(shellR381L), '面板真渲染进壳').toContain('<CommandPalette');
  });
});

/**
 * R382／#202 扩钉（钉十四面之⑭）：底部面板区（VS Code 面板形——编辑区下半可开合/可拖高的
 * 「问题/输出」两 tab；仿制清单上最大的一块）：
 *   a 壳布局与开关四路：ide-editor-host 变纵向 flex 列（上半 .ide-editor-main＝dockview、下半
 *     .ide-bottom-panel＝BottomPanel 整颗）＋活动栏「面板」钮（codicon-layout-panel）＋「查看」菜单
 *     「切换问题面板」（TitleBar 真 toggle 带勾态）＋命令面板 view.panel＋全局键表 Ctrl+J・
 *   b 高度：默认 260（P5-7 打磨——200 下终端只 8 行的真机读数驱动）・可拖 100–400（PANEL_MIN/PANEL_MAX＋clampPanel 单主人＋pointer capture＋
 *     回调版落盘 'vvh.wb.panelHeight'＋CSS var --ide-panel-h 下发——侧栏 resizer 同款手法）・
 *   c 数据链（诚实版）：源①＝bridgeCompileLogSnapshot（宿主 .vv/logs 留档；R417 起另有源②＝
 *     配置档告警活账——判据见文末 R417 describe）＋刷新三触发
 *     （挂载/手动刷新钮/vv-compile-done 窗口事件——共用 refresh 主人）＋两 tab（问题行＝icon＋
 *     文件:行＋消息三列・空态／输出＝等宽滚动区）＋读失败错误脸（诊断留档读不出：why——⛔ 静默
 *     空面板装没事）・
 *   d ⛔ 重复诊断渲染：画布格内诊断区（data-compile-diagnostics）原样保留（锚真行号跳转的
 *     「编译现场」）；底面板＝壳级总览（⛔ 自跑编译・⛔ 碰画布活 problems state）——分工注在场・
 *   e useHostCompile 编译收口派发 vv-compile-done（detail.problems＝数量・⛔ 跨窗注在场）・
 *   f en 新键（i18n 完备性闸双向咬着之外这里点名在场）。
 * 锚纪律同 R369/R376：新锚一律 data-workbench-panel-* 结构锚（本 describe 自钉）；⛔ 新增
 * data-testid（TID_PIN ③-c 只收活闸 .cjs 引用的颗）。
 */
describe('R382／#202：⑭ 底部面板区（问题/输出两 tab——可开合/可拖高）', () => {
  const shell = read('src/app/IdeShell.tsx');
  const shellCode = stripComments(shell);
  const ideCss = read('src/app/ide.css');
  const ideCssCode = stripComments(ideCss);
  const en = read('src/i18n/en.ts');
  const compile = read('src/canvas/useHostCompile.ts');
  const compileCode = stripComments(compile);
  // R382 新文件懒读（⑦/⑧ 同族守则：缺席只红消费它的 it——⛔ describe 层一刀切死整份尺）。
  const readPanel = () => read('src/app/BottomPanel.tsx');

  it('⑭a 壳布局与开关四路（纵向 flex 列・活动栏钮・「查看」菜单・命令面板 view.panel・Ctrl+J）', () => {
    expect(shellCode, "IdeShell import BottomPanel（./BottomPanel——面板本体出这颗新文件）").toContain("import BottomPanel, { type BottomPanelTab } from './BottomPanel'");
    // B2a 改判：tab 受控上提（状态栏问题计数点击＝开面板切问题 tab——tab 态存壳本地＝外面够不着）。
    // B8b 随形态再改判：最大化/关闭两钮 props 下行（壳保持主人——三颗子句分钉，⛔ 钉整行多行 JSX）。
    expect(shellCode, '面板真渲染进壳（B2a 起 tab 受控）').toContain('<BottomPanel tab={panelTab} onTabChange={setPanelTab}');
    expect(shellCode, 'B8b 最大化态下行').toContain('maximized={panelMaximized} onMaximize={togglePanelMaximize}');
    expect(shellCode, 'B8b 关闭回调下行').toContain('onClose={() => setPanelOpen(false)} />');
    // 纵向 flex 列：上半 .ide-editor-main（dockview 编辑区）＋下半 .ide-bottom-panel——面板收起时 main 独占。
    expect(shellCode, '编辑区上半＝.ide-editor-main 包住 dockview').toContain('className="ide-editor-main"');
    expect(shellCode, '编辑区下半＝.ide-bottom-panel（data-workbench-panel-area）').toContain('data-workbench-panel-area');
    expect(ideCssCode.match(/\.ide-editor-host \{[^}]*\}/)?.[0] ?? '', '.ide-editor-host 变纵向 flex 列').toContain('flex-direction: column;');
    expect(ideCssCode, '.ide-editor-main 剩高（面板收起＝编辑区独占）').toContain('.ide-editor-main { flex: 1 1 auto; min-height: 0; position: relative; }');
    // 活动栏「面板」钮（codicon-layout-panel＝@vscode/codicons 真名）。
    expect(shellCode, '活动栏面板钮锚（data-workbench-toggle-panel）').toContain('data-workbench-toggle-panel');
    expect(shell, '活动栏＝codicon-layout-panel').toContain('codicon codicon-layout-panel');
    // 批次 A1：四路归二——活动栏钮＋ctx.togglePanel（TitleBar 菜单/palette view.panel/Mod+J 键位
    // 全是注册表投影，最终都咬这一颗 ctx；散装回调数组退役，恰 2 处 toggle）。
    expect(shellCode.match(/setPanelOpen\(\(v\) => !v\)/g)?.length, 'setPanelOpen toggle 恰 2 处（活动栏钮/ctx.togglePanel）').toBe(2);
    const defsCode = stripComments(read('src/app/commands/definitions.ts'));
    expect(defsCode, 'Ctrl+J＝面板开关（VS Code 缺省）在册').toContain("base: 'Mod+J'");
    expect(defsCode, '「查看」菜单「切换问题面板」＝名册项（勾态主人 isChecked(ctx)）')
      .toContain("title: () => t('切换问题面板')");
    expect(defsCode, 'view.panel 勾态咬 ctx.panelOpen（与活动栏/键位同一颗 bool）').toContain('isChecked: (ctx) => ctx.panelOpen');
    expect(shellCode, 'TitleBar 改收 ctx（⛔ 散装 bool/回调 props 回潮；B5c 起加窗口标题两 prop）').toContain('<TitleBar ctx={ctx} activeTitle={activeTitle} activeDirty={activeDirty} />');
    expect(defsCode, '命令清单「切换问题面板」在册（view.panel・Mod+J）').toContain("id: 'view.panel'");
  });

  it('⑭b 面板高度：默认 260（P5-7 打磨——200 下终端只 8 行）・可拖 100–400・pointer capture・localStorage 记忆・CSS var 下发', () => {
    expect(shellCode, '夹紧域常量（100–400 自有帽）').toContain('const PANEL_MIN = 100, PANEL_MAX = 400;');
    expect(shellCode, '夹高单主人（clampSide 同款纪律——散出去＝两处各夹一遍迟早漂）')
      .toContain('const clampPanel = (h: number) => Math.min(PANEL_MAX, Math.max(PANEL_MIN, h));');
    expect(shellCode, '高度记忆键（UI 临时态——与侧栏宽度同档分档）').toContain("const PANEL_HEIGHT_KEY = 'vvh.wb.panelHeight';");
    expect(shellCode, '默认高 260（P5-7 打磨——200 下终端只 8 行的真机读数驱动）').toContain('const [panelHeight, setPanelHeight] = useState(260);');
    expect(shellCode, '读档夹紧回放').toContain('setPanelHeight(clampPanel(v));');
    expect(shellCode, '拖高抓手锚（pointer capture 跟手——侧栏 resizer 同款手法）').toContain('data-workbench-panel-resizer');
    expect(shellCode, 'pointer capture（拖出面板外也跟手）').toMatch(/data-workbench-panel-resizer[\s\S]{0,600}onPointerDown=\{onPanelResizeDown\}/);
    // R667sg：抓手后来补了 separator 键盘面（角色/朝向/值域/方向键），四件套一起钉住。
    expect(shellCode, '抓手＝可聚焦 separator').toContain('role="separator" aria-orientation="horizontal" aria-label={t(\'调整面板高度\')}');
    expect(shellCode, '方向键可调高').toContain('onKeyDown={onPanelResizeKeyDown}');
    expect(shellCode, 'delta 量法（起点高−dy——⛔ 再算面板在窗口里的绝对几何，那套几何一改版就漂）')
      .toContain('st.nextH = clampPanel(st.startH - (e.clientY - st.startY));');
    expect(shellCode, '拖拽期只改 CSS var（R1041：⛔ 每帧 setState）')
      .toContain("rootRef.current?.style.setProperty('--ide-panel-h', `${Math.round(st.nextH)}px`);");
    expect(shellCode, '落盘最新值（松手提交真值）').toContain('setPanelHeight(finalH);');
    expect(shellCode).toContain('localStorage.setItem(PANEL_HEIGHT_KEY, String(Math.round(finalH)));');
    expect(shellCode, '高度经 CSS var 下发').toContain("rootRef.current?.style.setProperty('--ide-panel-h', `${Math.round(panelHeight)}px`);");
    expect(ideCssCode, '面板高度吃同一颗 CSS var（默认 200）').toContain('height: var(--ide-panel-h, 200px);');
    expect(ideCssCode, '拖高抓手 row-resize').toContain('cursor: row-resize;');
  });

  it('⑭c BottomPanel 结构与数据链（两 tab/三列行/空态/刷新钮/三触发/读失败错误脸）', () => {
    const bp = readPanel();
    const bpCode = stripComments(bp);
    expect(bpCode, '源①＝bridgeCompileLogSnapshot（宿主 .vv/logs 留档——上次编译的真档；R417 起另有源②活账）').toContain('bridgeCompileLogSnapshot()');
    // 两 tab（问题/输出）——tab 锚双值（VS Code 面板横排）。
    for (const v of ['problems', 'output']) {
      expect(bpCode, `tab 锚 ${v}`).toContain(`data-workbench-panel-tab="${v}"`);
    }
    expect(bpCode, '刷新钮锚（② 号触发）').toContain('data-workbench-panel-refresh');
    expect(bpCode, '刷新钮 codicon').toContain('codicon codicon-refresh');
    expect(bpCode, '问题行＝icon（severity 分流 codicon-error/warning）').toContain("r.severity === 'error' ? 'codicon-error' : 'codicon-warning'");   // B14：统一行形 r（两源分组渲染）
    expect(bpCode, '行号列（line=null 空置——B14：文件名上组头，行内只念行号）').toContain("{r.line === null ? '' : `${r.line}`}");
    expect(bpCode, '消息列在场').toContain('data-workbench-panel-row');
    expect(bpCode, '空态（留档无问题＝说真话）').toContain('data-workbench-panel-empty');
    expect(bpCode, '输出 tab＝等宽滚动区').toContain('data-workbench-panel-log');
    expect(bpCode, '读失败错误脸（⛔ 静默空面板装没事）').toContain('data-workbench-panel-error');
    // 三触发共用 refresh 主人（⛔ 各拉一遍）：①挂载即读 ②手动刷新钮 ③vv-compile-done 窗口事件。
    expect(bpCode, '①挂载触发（IdeShell panelOpen 挂/卸本面板——开＝读）').toContain('useEffect(() => { refresh(); }, [refresh]);');
    expect(bpCode.match(/onClick=\{refresh\}/g)?.length, '②刷新钮真接 refresh 主人').toBe(1);
    expect(bpCode, '③窗口事件监听（useHostCompile 收口派发的 vv-compile-done）').toContain("window.addEventListener('vv-compile-done', onDone)");
    expect(bpCode, '卸载摘监听（⛔ 泄漏监听）').toContain("window.removeEventListener('vv-compile-done', onDone)");
    // 失败真话：snap 一并清空＋错误脸（⛔ 拿上一次的旧档装作新读）＋卸载守卫（alive 同族）。
    expect(bpCode, '失败＝snap 一并清空').toContain('setSnap(null); setErr(errorText(e));');
    expect(bp, '卸载守卫 effect 体里复位（IdeShell alive 同款——StrictMode 模拟卸载后重挂回来还能活）')
      .toContain('useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);');
    // ⛔ 假动作/第二套通道反钉：面板只读留档桥——⛔ 自跑编译、⛔ 碰 hostFire 活通道、⛔ ideBus 开格
    //（stripComments 只咬可执行码——头注 why 里写着那串不算回潮）。
    expect(bpCode.includes('compileVerilog'), '底面板自跑编译回潮（编译是画布那颗引擎的事）').toBe(false);
    expect(bpCode.includes('hostFire'), '底面板碰 hostFire 活通道回潮（它只读留档）').toBe(false);
    expect(bpCode.includes('requestIdeOpen'), 'R384 翻案：底面板问题行可点跳源码行（ideBus src 档带 line——VS Code Problems 交互）').toBe(true);
  });

  it('⑭d 分工与编译收口派发（CanvasApp 诊断区原样・vv-compile-done 收口一颗主人・⛔ 跨窗）＋en 新键', () => {
    // ⛔ 重复诊断渲染：画布格内诊断区原样保留（它锚真行号跳转＝「编译现场」；本刀⛔ 碰 CanvasApp）。
    expect(read('src/canvas/CanvasApp.tsx'), '画布格诊断区仍在（data-compile-diagnostics——底面板是壳级总览，不是替代）').toContain('data-compile-diagnostics');
    // 分工注在场（同一族 problems 数据两处消费——画布＝活态、底面板＝留档态；咬原文，⛔ stripComments）。
    expect(readPanel(), 'BottomPanel 头注分工注').toContain('两处消费同一族 problems 数据');
    // 派发钉：编译收口处 window.dispatchEvent（detail.problems＝本轮最终清单颗数）。
    expect(compileCode, '编译收口派发 vv-compile-done')
      .toContain("window.dispatchEvent(new CustomEvent('vv-compile-done', { detail: { problems: problems.length } }))");
    expect(compileCode, '收口判据＝compiling 翻 false（成功/异常/绑定拦下/接口拦下四条结算路一颗主人盖住）')
      .toContain('if (wasCompiling.current && !compiling)');
    expect(compile, '⛔ 跨窗注在场（同窗口两格共享——跨窗走 hostFire/宿主推送那族通道）').toContain('⛔ 跨窗');
    // en 新键（本刀点名——完备性闸双向咬着之外这里再钉在场）。
    for (const k of ['面板', '切换问题面板', '问题', '诊断留档读不出', '还没有编译日志——编译一次就会留档到这里。']) {
      expect(en.includes(`'${k}':`), `en.ts 缺键：${k}`).toBe(true);
    }
  });
});
describe('R383／#202：编辑器会话恢复（dockview 布局持久化）', () => {
  const shellR383L = read('src/app/IdeShell.tsx');
  it('⑮a 布局记忆键＋fromJSON 回放带守卫（无档/坏档/空布局＝欢迎格缺省，⛔ 白屏）', () => {
    expect(shellR383L, 'LAYOUT_KEY 常量在场').toContain("const LAYOUT_KEY = 'vvh.wb.layout'");
    expect(shellR383L, 'fromJSON 回放在场').toContain('e.api.fromJSON(layout)');
    expect(shellR383L, '守卫：panels 数组非空才回放').toContain('Array.isArray(layout.panels) && layout.panels.length > 0');
    expect(shellR383L, '坏档＝欢迎格缺省（catch 兜底）').toContain("if (!restored) e.api.addPanel({ id: 'welcome'");
  });
  it('⑮b 布局变化→防抖写盘（onDidLayoutChange＋toJSON 全量含 params）', () => {
    expect(shellR383L, 'onDidLayoutChange 订阅').toContain('api.onDidLayoutChange');
    expect(shellR383L, 'toJSON 全量落盘').toContain('JSON.stringify(api.toJSON())');
    expect(shellR383L, '防抖 300ms 写').toContain('timer = setTimeout(write, 300)');
  });
});
describe('R384／#202：问题行点击跳源码行（VS Code Problems 交互）', () => {
  const shellL = read('src/app/IdeShell.tsx');
  const busL = read('src/app/ideBus.ts');
  const bpL = read('src/app/BottomPanel.tsx');
  it('⑯a ideBus src 档带 line；openSource 透传（新格 params＋已有格 updateParameters）', () => {
    expect(busL, 'src 档带 line').toContain('line?: number');
    expect(shellL, 'openSource 带 line 参（B32 起带预览旗）').toContain('const openSource = (path: string, line?: number, opts?: { preview?: boolean })');
    expect(shellL, '已有格＝updateParameters({ path, line })').toContain('existing.api.updateParameters({ path, line })');
    expect(shellL, '新格 params 带 line').toContain('...(line === undefined ? {} : { line })');
    expect(shellL, '总线分流透传 line（B67 起带 preview 旗）').toContain('openSource(d.path, d.line, { preview: d.preview })');
  });
  it('⑯b SourcePanel reveal：params.line 变化→revealLineInCenter；编辑器未就绪＝挂起兑现', () => {
    expect(shellL, 'revealLineInCenter 在场').toContain('revealLineInCenter');
    expect(shellL, '挂起兑现（pendingLineRef）').toContain('pendingLineRef.current = null');
  });
  it('⑯c BottomPanel 行可点：line 非空才可点＋走 ideBus（⛔ 越权通道）', () => {
    expect(bpL, '行 onClick 走 ideBus').toContain("requestIdeOpen({ kind: 'src', path: r.path, line: r.line })");   // B14：统一行形 r
    expect(bpL, 'line=null 不可点（cursor default；U2/F11 bind 行例外＝点击开档）').toContain("r.line === null && r.source !== 'bind' ? 'default' : 'pointer'");
  });
});
describe('R385／#202：⑰ 编辑器 tab 交互（中键关闭＋tab 右键菜单——关闭/关闭其他/关闭右侧/全部关闭）', () => {
  const shellL = read('src/app/IdeShell.tsx');
  const tabMenuL = read('src/app/TabMenu.tsx');
  const enL = read('src/i18n/en.ts');
  it('⑰a 中键关闭＝容器事件委托（closest(.dv-tab)→dataset panel id→api.getPanel→api.close；只认 button===1 且防浏览器默认）', () => {
    // dockview 8.8.0 dist 实读：内建没有中键关闭（bundle `button === 1` 零命中）——委托自建；
    // .dv-tab 元素带 dataset.tabPanelId = panel.id（tab 元素自身 id 是自增 dv-tab-N，⛔ 当 panel id）。
    expect(tabMenuL, '委托认 .dv-tab').toContain("closest('.dv-tab')");
    expect(tabMenuL, 'panel id 从 dataset.tabPanelId 取（tab.ts 实读的契约）').toContain('tab.dataset.tabPanelId');
    expect(tabMenuL, '只认中键（button===1）').toContain('e.button !== 1');
    expect(tabMenuL, '防浏览器默认（中键自动滚动）').toContain('e.preventDefault()');
    expect(tabMenuL, '收口＝panel.api.close()').toContain('api.getPanel(id)?.api.close()');
    expect(shellL, 'IdeShell 挂 TabMenu（api＋容器 ref 递入——委托住 TabMenu，壳保持瘦）').toContain('containerRef={editorHostRef}');
  });
  it('⑰b 右键菜单四项（VS Code 顺序）＋ContextMenu 三用复用＋R241 稳定锚＋menuId 身份锚', () => {
    expect(tabMenuL, 'ContextMenu 复用（画布→侧栏 R369→tab 本刀第三处——⛔ 重造菜单皮）').toContain("import ContextMenu, { type ContextMenuItem } from '../components/ContextMenu'");
    expect(tabMenuL, '菜单身份锚（data-menu-id 渲染链由 ContextMenu.tsx 钉住）').toContain('menuId="ide-tab-menu"');
    // 四项照 VS Code 顺序与语义；稳定锚 id＝活闸认项的唯一依据（R241——⛔ 按上屏文案）。
    expect(tabMenuL).toContain("id: 'tab-close'");
    expect(tabMenuL).toContain("id: 'tab-close-others'");
    expect(tabMenuL).toContain("id: 'tab-close-right'");
    expect(tabMenuL).toContain("id: 'tab-close-all'");
    const closeIdx = tabMenuL.indexOf("id: 'tab-close'");
    const othersIdx = tabMenuL.indexOf("id: 'tab-close-others'");
    const rightIdx = tabMenuL.indexOf("id: 'tab-close-right'");
    const allIdx = tabMenuL.indexOf("id: 'tab-close-all'");
    expect(closeIdx, 'VS Code 顺序：关闭 → 关闭其他 → 关闭右侧 → 全部关闭').toBeGreaterThan(-1);
    expect(othersIdx).toBeGreaterThan(closeIdx);
    expect(rightIdx).toBeGreaterThan(othersIdx);
    expect(allIdx).toBeGreaterThan(rightIdx);
    expect(tabMenuL, '右键 preventDefault（吃浏览器原生菜单——dockview 内建菜单缺省未配不 preventDefault，dist 实读）').toContain('e.preventDefault()');
    expect(tabMenuL, '四项 run 全走 dockview API（panel.api.close 收口——⛔ 自写第二套关格）').toContain('api.close()');
  });
  it('⑰c group 界定：关闭其他/关闭右侧以该 tab 所在 group.panels 为界（⛔ 全窗混杀）；全部关闭才走 api.panels；快照后再逐格关', () => {
    // dockview 8.8.0 dist 实读：IDockviewPanel.group.panels＝tab 顺序数组；内建 closeOthers/closeRight
    // 同以 group.panels 为界（buildBuiltInTabItem）——本刀语义与之同型。
    // B16：组界定/快照算子上提 closePanels.ts（TabMenu 与命令注册表同主人）——钉指向新主人
    const closePanelsL = read('src/app/closePanels.ts');
    expect(closePanelsL, '关闭其他＝group 维度 filter（⛔ api.panels.filter 混杀别的 group）').toContain('active.group.panels.filter((p) => p !== active)');
    // hunt-标签页 T3：pinned 死过滤已摘（community dockview 8.8 的 setPinned＝module-gated no-op＝isPinned 恒 false）
    // ——防回闸正本住 tests/unit/closePanels.test.ts T3；这里只钉「⛔ 卷回来」。
    expect(closePanelsL, 'pinned 死过滤 ⛔ 回潮（恒真过滤＝死逻辑＋注释在承诺一个不存在的保护）').not.toContain('!p.isPinned');
    expect(tabMenuL, 'TabMenu 同主人（⛔ 第二份组界定）').toContain('closePanelsWithGuard(api, othersOfGroup(panel))');
    expect(closePanelsL, '关闭右侧＝group 维度切片（tab 序；pinned 死过滤同摘——见上）').toContain('active.group.panels.slice(idx + 1)');
    expect(closePanelsL, '全部关闭＝全窗所有 panel（api.panels 跨 group 含浮动组——内建 closeAll 只关本组，语义不符故自建）').toContain('[...api.panels]');
    expect(tabMenuL, '右侧无 tab＝项禁用不隐藏（VS Code/dockview 内建 closeRight 同款——菜单形状稳定）').toContain("disabled: right.length === 0");
    expect(tabMenuL, '快照纪律（right 来自算子快照——⛔ 活 getter 边遍历边关＝数组变形）').toContain('const right = rightOfGroup(panel);');
  });
  it('⑰d en 新键（关闭其他/关闭右侧/全部关闭——VS Code 官方用词）；「关闭」复用现键（⛔ 二次添加）', () => {
    expect(enL).toContain("'关闭其他': 'Close Others'");
    expect(enL).toContain("'关闭右侧': 'Close to the Right'");
    expect(enL).toContain("'全部关闭': 'Close All'");
    expect(enL.match(/'关闭': '/g), '「关闭」在册恰一次（复用现键——多出一处＝重造）').toHaveLength(1);
  });
  it('⑰e B5a：复制路径/复制相对路径（sep 后两颗・无路径格禁用不隐藏・写板与拼接复用 ExplorerOps 同一颗）', () => {
    expect(tabMenuL).toContain("id: 'tab-copy-path'");
    expect(tabMenuL).toContain("id: 'tab-copy-rel-path'");
    const allIdx2 = tabMenuL.indexOf("id: 'tab-close-all'");
    const cpIdx = tabMenuL.indexOf("id: 'tab-copy-path'");
    const crpIdx = tabMenuL.indexOf("id: 'tab-copy-rel-path'");
    expect(cpIdx, '复制路径在全部关闭之后（VS Code 段序）').toBeGreaterThan(allIdx2);
    expect(crpIdx).toBeGreaterThan(cpIdx);
    expect(tabMenuL.match(/disabled: rel === null/g), '两颗都禁用不隐藏（菜单形状稳定）').toHaveLength(2);
    expect(tabMenuL, '写板与拼接复用 ExplorerOps 同一颗（⛔ 第二份剪贴板写法）').toContain("import { absPath, copyText } from './ExplorerOps'");
    expect(tabMenuL, '绝对路径＝absPath 拼接').toContain('copyText(absPath(projectRoot, rel))');
    expect(tabMenuL, '相对路径＝rel 本体').toContain('copyText(rel)');
    expect(tabMenuL, '工程根缺席＝照实说（⛔ 编）').toContain("t('没能问到工程目录，复制不了绝对路径。')");
    expect(tabMenuL, '写板失败＝toast 照实说（⛔ 静默装成功）').toContain("t('没能写进剪贴板：{msg}'");
    expect(shellL, '工程根 prop 递入（status 桥读数）').toContain('projectRoot={status?.projectRoot ?? null}');
    // panelRelPath 纯函数真跑（路径分流：src:/doc＝params.path、canvas＝params.src、他格＝null）
    expect(panelRelPath({ id: 'src:a/b.v', params: { path: 'a/b.v' } })).toBe('a/b.v');
    expect(panelRelPath({ id: 'doc', params: { path: 'x.djs' } })).toBe('x.djs');
    expect(panelRelPath({ id: 'canvas', params: { src: 'top.v' } })).toBe('top.v');
    expect(panelRelPath({ id: 'canvas', params: { src: null } })).toBeNull();
    expect(panelRelPath({ id: 'welcome' })).toBeNull();
    expect(panelRelPath({ id: 'ai' })).toBeNull();
    expect(enL).toContain("'复制相对路径': 'Copy Relative Path'");
  });
});

/**
 * R387／#202 扩钉（钉十八面之⑱）：资源管理器三栏＋完整文件系统交互（仿 VS Code 装扩展侧栏）——
 *   a 三节结构：①资源管理器（全量文件树・**缺省展开**・自含节＝UnifiedTree 新文件）②编译源码
 *     ③沙盒文档（两老节更名）——顺序照 VS Code、三节各自折叠/计数・
 *   b 懒加载 childrenOf 链：三颗新桥（childrenOf/copyPath/setDocRole——deskLocal 家族・method 名
 *     逐字照并行契约）＋UnifiedTree 目录缓存（Map<dirRel, ChildrenList>）＋展开未载目录取子层＋
 *     刷新＝清缓存重取根＋操作/拖拽后的**目录级失效链**（前缀摘除＋已载层重取）＋
 *     ⛔ 一次拉全仓负钉（bridgeListSources/ListDocs 不进统一树）＋截断目录诚实注（note 伪行）・
 *   c 多选＋多选拖拽（react-arborist 4.0.1 内建——dist 实读裁决，⛔ 自管 Set）：Ctrl/Shift 点选由
 *     DefaultRow 的 handleClick 出（组件只递 selection 快照进菜单信封）；拖选中行＝dragIds 带
 *     全选集（drag-hook.js），onMove 逐颗 renamePath、失败收集、拖目录进自己子树第二道闸、
 *     note 伪行禁选禁拖、落点行 willReceiveDrop 高亮・
 *   d 粘贴语义（照 VS Code）：模块级剪贴板（窗口内一致——跨窗＝后续刀）；cut＝renamePath 保持
 *     原名（撞名＝拒单进收集）、copy＝copyPath＋让位命名「name 副本」「name 副本 (n)」（VS Code
 *     incrementFileName 本地化 copy 后缀＋仓内 C4 ` (n)` 先例）；多文件**逐颗走**失败收集
 *     （⛔ 一颗失败全停）；cut 粘后清剪贴板；空白/节头菜单（新建×2/粘贴/刷新）＋.djs 部件绑定
 *     菜单（bridgeSetDocRole 调用点）＋多选删除一颗确认框＋en 新键。
 * 锚纪律同 R369/R376/R382：新锚一律 data-workbench-* 结构锚（本 describe 自钉）；未新增 data-testid。
 */
describe('R387／#202：⑱ 资源管理器三栏（全量懒树・多选拖拽・复制剪切粘贴・部件绑定）', () => {
  const shell = read('src/app/IdeShell.tsx');
  const shellCode = stripComments(shell);
  // R387 新文件**懒读**（⑦/⑧ 同族守则：缺席只红消费它的 it——⛔ describe 层一刀切死整份尺）。
  const readUnified = () => read('src/app/UnifiedTree.tsx');
  const readTreeTs = () => read('src/app/explorerTree.ts');
  const desktop = read('src/lib/host/desktop.ts');
  const ops = read('src/app/ExplorerOps.tsx');
  const opsCode = stripComments(ops);
  const ideCss18 = read('src/app/ide.css');
  const en = read('src/i18n/en.ts');

  it('⑱a 三节结构：资源管理器在上（u→src→doc 全 UnifiedTree）＋缺省展开＋开格分流＋过滤实例', () => {
    const u = stripComments(readUnified());
    // 节顺序：'u' 实例在 src/doc 过滤实例之前（VS Code explorer＝文件树最上）；4-① 后三节同一颗。
    const uIdx = shellCode.indexOf('<UnifiedTree');
    const srcIdx = shellCode.indexOf('sectionId="src"');
    const docIdx = shellCode.indexOf('sectionId="doc"');
    expect(uIdx, '资源管理器节挂进侧栏').toBeGreaterThan(-1);
    expect(srcIdx, '②编译源码过滤实例在①之后').toBeGreaterThan(uIdx);
    expect(docIdx, '③沙盒文档过滤实例在②之后').toBeGreaterThan(srcIdx);
    expect(shellCode, '统一树 wiring（节开合主人＋remount 计数＋刷新计数）').toContain('treeEpoch={treeEpoch}');
    expect(shellCode).toContain('reloadSignal={uReload}');
    expect(shellCode, '开格分流：文件→源码格主人（openSource——⛔ 第二套开格链）').toContain('onOpenFile={(rel) => openSource(rel)}');
    expect(shellCode, '开格分流：.djs→文档格主人（openDoc）').toContain('onOpenDoc={(rel) => openDoc(rel)}');
    expect(shellCode, '改名联动透传（统一树节也挂——R370 链不分节）').toContain('onSourceRenamed={onSourceRenamed}');
    // 三节缺省开合：'u' 在 useState 初值里且为 true（⑤ 已钉三键形状——这里钉「缺省展开」的语义位）。
    expect(shellCode, "资源管理器节 toggle（主人＝secOpen.u——「折叠全部」三节同收放）").toContain('onToggleOpen={() => setSecOpen((v) => ({ ...v, u: !v.u }))}');
    // ②③＝过滤实例（域界主人 isVerilogPath／.djs 判据——目录恒显示＝往下钻的路不断）。
    expect(shellCode, '②编译源码过滤').toContain('fileFilter={isVerilogPath}');
    expect(shellCode, '③沙盒文档过滤').toContain('fileFilter={(rel) => /\\.djs$/i.test(rel)}');
    // 统一节自含：section 锚（缺省回 u）＋节头（toggle/计数）＋刷新钮锚＋错误脸锚＋ExplorerOps kind 'u' 挂载。
    expect(u, '节锚缺省回 u（4-① 起三节可换锚——src/doc 过滤实例给 sectionId）').toContain('data-workbench-section={sectionId ?? \'u\'}');
    expect(u, '节头 toggle（折叠/展开）').toContain('className="ide-sec-head-toggle"');
    expect(u, '节头计数（根层列出数——懒树无全仓 total，真话口径见注）').toContain('<span className="ide-sec-count">{rootCount}</span>');
    expect(u, '刷新钮锚（清缓存重取根）').toContain('data-workbench-u-refresh');
    expect(u, '错误脸锚').toContain('data-workbench-u-error');
    expect(u, "ExplorerOps kind 'u' 挂载（触发信封/失效链递入——R369 分工）").toContain('<ExplorerOps kind="u"');
    // 样式配套：多选底色/落点高亮/截断注伪行（⑥ font-shorthand 负钉咬全档——新块只能 longhand）。
    expect(ideCss18, '多选底色（aria-selected——arborist 渲染链）').toContain(".ide-node[aria-selected='true']");
    expect(ideCss18, '落点行高亮（willReceiveDrop）').toContain('.ide-node.ide-node-drop');
    expect(ideCss18, '截断注伪行样式').toContain('.ide-node.ide-node-note');
    expect(en).toContain("'编译源码': 'Compiled Sources'");
    expect(en).toContain("'沙盒文档': 'Sandbox Documents'");
  });

  it('⑱b 懒加载 childrenOf 链：三颗新桥 method 逐字＋目录缓存＋展开取子层＋刷新＝清缓存重取根＋⛔ 一次拉全仓负钉', () => {
    const u = stripComments(readUnified());
    // 三颗新桥（deskLocal 家族——U 刀 R386 已在宿主落臂＋两册登记；method 名⛔ 改名）。
    expect(desktop, 'childrenOf 桥（懒加载一目录直接子层）').toContain("rpc<ChildrenList>('childrenOf'");
    expect(desktop, 'copyPath 桥（字节复制・无扩展名限制）').toContain("rpc<CopyReceipt>('copyPath'");
    expect(desktop, 'setDocRole 桥（.djs 部件绑定）').toContain("rpc<DocRoleReceipt>('setDocRole'");
    // 缓存形状：Map<dirRel, ChildrenList>（''＝根）＋版本计数驱动派生（useMemo 重派生）。
    expect(u, '目录缓存（ref＋同步可读——让位命名要现场查同层实名）').toContain('cacheRef = useRef(new Map<string, import(\'../lib/host/desktop\').ChildrenList>())');
    expect(u, '树数据派生（useMemo）').toContain('const { treeData, rootCount } = useMemo(');
    // 展开链：onToggle 真开合后回调（dispatch 在前）→ 开且未载 → fetchDir(rel)。
    expect(u, '展开未载目录→取子层（onToggle→fetchDir）').toContain('if (treeApi.current?.isOpen(id)) fetchDir(relOfUnifiedDir(id));');
    expect(u, '在途去重（cacheRef/inflight 双挡——StrictMode 双 effect 也⛔ 重复拉）').toContain('inflight.current.has(rel)');
    // 刷新＝清缓存重取根（reloadSignal＝侧栏「刷新清单」bump；refreshTick＝节头刷新钮）。
    expect(u, '清缓存').toContain('cacheRef.current.clear();');
    expect(u, '重取根').toContain("fetchDir('', true)");
    // 操作/拖拽后的失效链：目录前缀摘除（段界对齐）＋已载层重取＋['']＝全清。
    expect(u, '失效链前缀摘除（段界对齐——\'sub\' ⛔ 咬 \'subx\'）').toContain('k.startsWith(pfx)');
    expect(u, "全清语义（['']＝刷新菜单项的枪）").toContain("dirs.includes('')");
    // ⛔ 一次拉全仓负钉：统一树⛔ 吃 listSources/listDocs（那是编译域清单桥——全量树只能懒）。
    expect(u.includes('bridgeListSources'), '⛔ 一次拉全仓回潮（listSources 进统一树＝node_modules 炸侧栏）').toBe(false);
    expect(u.includes('bridgeListDocs'), '⛔ 一次拉全仓回潮（listDocs）').toBe(false);
    // 截断诚实注：note 伪行（per-dir——「此目录超帽只列前 n 项」的诚实话住渲染期 t()）。
    expect(u, '诚实注文案').toContain("t('此目录的清单被截断——只列出前 {n} 项。'");
    expect(u, '诚实注禁选禁拖（BoolFunc data 判——arborist isSelectable/isDraggable 的禁用口）').toContain('disableSelect={noteGuard}');
    expect(u).toContain('disableDrag={noteGuard}');
    // explorerTree.ts 的统一树 id 契约（三族与前两节不撞）。
    const treeTs = stripComments(readTreeTs());
    expect(treeTs, 'UnifiedNode 出口').toMatch(/export\s+interface\s+UnifiedNode\s*\{/);
    expect(treeTs, '三族 id 译码（u:/dir:u:/note:）').toMatch(/export\s+function\s+relOfUnifiedId\s*\(/);
    expect(u, 'onMove 挂进 Tree（拖拽收口）').toContain('onMove={onMove}');
  });

  it('⑱c 多选＋多选拖拽：selection 快照进菜单信封＋onMove dragIds 全选集逐颗 renamePath＋失败收集＋自我子树闸', () => {
    const u = stripComments(readUnified());
    // 多选＝arborist 内建（DefaultRow handleClick 的 Ctrl/Meta/Shift——dist 实读，⛔ 自管 Set）；
    // 组件侧两件事：右键先认选（VS Code 同款）＋把 selectedIds 快照递进信封（多文件操作的射程）。
    expect(u, '右键未选中行先认选（VS Code 同款）').toContain('treeApi.current?.select(node.id)');
    expect(u, '多选集快照进信封').toContain('selection: [...(treeApi.current?.selectedIds ?? [])]');
    // 拖拽＝dragIds 已带全选集（drag-hook.js：拖选中行＝Array.from(ids)）——onMove 逐颗走。
    expect(u, 'onMove 吃全选集（⛔ 单文件拖拽回潮）').toContain('for (const id of args.dragIds)');
    expect(u, '逐颗 renamePath（from→to＝目标目录/末段）').toContain('bridgeRenamePath(rel, to)');
    expect(u, '失败收集（⛔ 一颗失败全停）').toContain('failures.push(');
    expect(u, '失败脸（点名＋余数）').toContain("t('有 {n} 颗没能移动：'");
    expect(u, '拖目录进自己子树＝第二道闸（arborist canDrop 先挡——诚实报错兜底）').toContain("t('不能把文件夹移进它自己里面。')");
    expect(u, '原位拖放 no-op（VS Code 同款）').toContain('if (to === rel) continue;');
    // 拖拽成功后的失效＝各源父目录＋目标目录（缓存的目录级失效链——⛔ 第二套刷新）。
    expect(u, '失效目录汇总').toContain('invalidateDirs([...dirs])');
    // 落点视觉反馈：行高亮（willReceiveDrop→.ide-node-drop）——线光标/拖拽预览由 arborist 内建出。
    expect(u, '落点行高亮（willReceiveDrop）').toContain('n.willReceiveDrop');
    // note 伪行⛔ 进拖拽/多选（disableDrag noteGuard 已在 ⑱b——这里钉激活分流守卫）。
    expect(u, '诚实注伪行⛔ 激活').toContain("if (id.startsWith('note:')) return;");
    expect(u, '目录行点击＝toggle（R368 同款分流）').toContain("if (id.startsWith('dir:u:')) { node.toggle(); return; }");
    expect(u, '.djs→文档格（其余→编辑器格——⛔ 前端预判域界）').toContain('/\\.djs$/i.test(rel)');
  });

  it('⑱d 粘贴语义：模块级剪贴板＋cut=renamePath/copy=copyPath＋让位命名「副本 (n)」＋多文件失败收集＋role 菜单＋en 新键', () => {
    // 剪贴板＝模块级单例（三节一颗——实例 state 互不可见＝跨节断粮；⛔ 进宿主：跨窗＝后续刀）。
    // R666g（F1）：账本本体迁 explorerClipboard.ts（清板家要能被薄壳点名——⑨a 纪律⛔ 直持 ExplorerOps）。
    const board9d = read('src/app/explorerClipboard.ts').replace(/\r\n/g, '\n');
    expect(board9d, '剪贴板形状（copy/cut＋路径集・模块级）').toContain("current: { mode: 'copy' | 'cut'; paths: string[] } | null } = { current: null };");
    expect(opsCode, '粘贴可用态＝开菜单那一刻的剪贴板快照（⛔ 恒可用）').toContain('disabled: !clipRef.current');
    // 粘贴语义：cut＝renamePath 保持原名；copy＝copyPath＋让位命名。
    expect(opsCode, 'cut＝renamePath（移动保持原名——撞名＝拒单进收集，⛔ 原名让位）').toContain('go: () => bridgeRenamePath(p, to)');
    expect(opsCode, 'copy＝copyPath').toContain('go: () => bridgeCopyPath(p, to)');
    expect(opsCode, '让位命名主人（conflictFreeCopyName）').toMatch(/function\s+conflictFreeCopyName\s*\(/);
    expect(opsCode, '首撞→「name 副本」（VS Code incrementFileName 本地化 copy 后缀）').toContain("${base} ${t('副本')}${ext}");
    expect(opsCode, '再撞→「name 副本 (n)」（仓内 C4 ` (n)` 先例）').toContain("while (taken.has(`${base} ${t('副本')} (${n})${ext}`)) n++;");
    expect(opsCode, '落点同层实名对表（childrenOf 直读——让位命名要对表现场）').toContain('bridgeChildrenOf(dir)');
    // 多文件逐颗走、失败收集（⛔ 一颗失败全停）；cut 粘后清剪贴板（VS Code 同款）。
    expect(opsCode, '粘贴失败脸（点名＋余数）').toContain("t('有 {n} 颗没能粘贴：'");
    expect(opsCode, 'cut 粘后清剪贴板').toContain("clipRef.current = null;");
    // 空白/节头菜单（nodeId=null）：新建×2／粘贴／刷新（['']＝全清重取根）。
    expect(opsCode, '空白/节根分流（nodeId null）').toContain('if (nodeId === null)');
    expect(opsCode, '空白菜单刷新（全清语义）').toContain("action: () => onChanged([''])");
    for (const id of ['explorer-paste', 'explorer-refresh', 'explorer-copy', 'explorer-cut']) {
      expect(opsCode, `统一树菜单项 ${id}`).toContain(`id: '${id}'`);
    }
    // .djs 部件绑定菜单（bridgeSetDocRole 调用点——R387 并行契约第四颗的消费端）。
    expect(opsCode, '设为部件枪').toContain("bridgeSetDocRole(rel, 'part')");
    expect(opsCode, '取消部件枪').toContain("bridgeSetDocRole(rel, 'circuit')");
    for (const id of ['explorer-role-part', 'explorer-role-circuit']) {
      expect(opsCode, `role 菜单锚 ${id}`).toContain(`id: '${id}'`);
    }
    expect(opsCode, 'role 项只长在 .djs（域界判据——⛔ 全体文件摆死项）').toContain('/\\.djs$/i.test(rel)');
    // 多选删除：一颗确认框（VS Code 同款）＋逐颗失败收集。
    expect(opsCode, '多选删除标题').toContain("t('永久删除选中的 {n} 项？'");
    expect(opsCode, '多选删除失败脸').toContain("t('有 {n} 颗没能删除：'");
    // 多选复制路径（多路径换行拼——VS Code 同款）。
    expect(opsCode, '多路径复制').toContain('copyAbsMany(');
    // en 新键（i18n 完备性闸双向咬着之外这里点名在场）。
    for (const k of [
      '副本',
      '设为部件',
      '取消部件',
      '此目录的清单被截断——只列出前 {n} 项。',
      '不能把文件夹移进它自己里面。',
      '有 {n} 颗没能移动：',
      '有 {n} 颗没能粘贴：',
      '有 {n} 颗没能删除：',
      '永久删除选中的 {n} 项？',
      '文件夹会连里面的 {n} 项一起删掉（直读清单）。删除前宿主会留一版快照档，事后可以从空白右键「从快照恢复…」逐颗拿回。',
      '文件夹会连里面的至少 {n} 项一起删掉（达到读取上限，数不全）。删除前宿主会留一版快照档，事后可以从空白右键「从快照恢复…」逐颗拿回。',
      '文件夹会整夹删掉（清单没能读出，数不清里面有几项）。删除前宿主会留一版快照档，事后可以从空白右键「从快照恢复…」逐颗拿回。',
    ]) {
      expect(en.includes(`'${k}':`), `en.ts 缺键：${k}`).toBe(true);
    }
  });
});

describe('R391／#202：AI 面板 diff 预览卡（jsdiff 行级＋绿红底色）', () => {
  const panelR391L = read('src/app/AIPanel.tsx');
  const panelR391Code = stripComments(panelR391L);
  // Agent 地基线·批②第一块：diff 逻辑/渲染分家——diffLines 住 diffReview.ts（纯逻辑，vitest 钉），
  // 卡面与折页住 DiffReviewCard.tsx；本格照旧钉「真库⛔ 手搓⛔ 无 old 画线」三原则（落点随实现迁）。
  const reviewR423L = read('src/app/DiffReviewCard.tsx') + read('src/app/diffReview.ts');
    const mockR391L = read('extension/scripts/mock-agent.mjs');
  it('⑫k diff 卡：jsdiff 真库＋old 透传＋折页（⛔ 手搓 LCS ⛔ 无 old 画线）', () => {
      expect(reviewR423L, 'jsdiff 真库（⛔ 手搓 LCS——引擎唯一，diffReview/diffReviewCard 分家后照旧）').toContain('diffLines');
      expect(panelR391Code, 'file_edit old 透传进 result（F11：契约字段直读，强转摘除后照旧透传）').toContain("old: e.old ?? ''");
      expect(reviewR423L, '折页语义在场（明细行默认折——操作面不被埋）').toContain('expanded');
      expect(reviewR423L, '＋绿/－红底色行（批次 A-1：色值迁 registry——此处钉 token 消费）').toContain('var(--vv-diff-add-bg)');
      expect(THEME_TOKENS['--vv-diff-add-bg'].dark, '＋绿底色实值仍对表（搬家 ⛔ 改设计）').toBe('rgba(46, 160, 67, 0.18)');
      expect(mockR391L, 'mock 事件带真旧文').toContain('old: oldCounter');
      expect(panelR391Code, '无 old＝不画 diff 卡（旧后端兼容）').toContain("typeof res?.old === 'string'");
    });
  });

/**
 * W3／R407（步④）：bindings.materialize 桌面脸——统一树可绑域行的「固化自动绑定」菜单项
 * （bridgeMaterializeBindings 的消费端）。步①②③（protocol 本体／名册注册表棘轮／桥＋deskLocal 臂）
 * 已各自入账；这把尺只守 UI 消费端形状：菜单项＋域界主人＋注行脸＋en 键。
 */
describe('W3／R407：bindings.materialize 桌面脸（固化自动绑定——菜单项＋transient 注行）', () => {
  const ops = read('src/app/ExplorerOps.tsx');
  const opsCode = stripComments(ops);
  const ideCssW3 = read('src/app/ide.css');
  const en = read('src/i18n/en.ts');

  it('④a 菜单脸：可绑域行（isBindablePath 主人）长「固化自动绑定」＋桥真调用点＋注行脸＋en 键', () => {
    // 域界问 shared 主人（R388 纪律——⛔ 在菜单里二写正则第二权威）。
    expect(opsCode, '域界主人（isBindablePath——R388 唯一一份）').toContain('isBindablePath(rel)');
    // 桥真调用点（步③ 桥面的消费端正主——⛔ 只落桥面没人用＝假修）。
    expect(opsCode, '桥真调用点').toContain('bridgeMaterializeBindings(rel)');
    expect(opsCode, '菜单项锚（data-vv-item 渲染链——R241 稳定锚族）').toContain("id: 'explorer-materialize'");
    // 成功反馈：结果（固化清单/没有需要固化的）进节尾注行（中性・6s 自退——与错误脸分家：
    // 红条记损失，这条记落点）；有固化 ⇒ 失效文档目录（目录表落那层——树里那张表自己变就是反馈）。
    expect(opsCode, '结果进注行（flashNote）').toContain('flashNote(r.done.length');
    expect(opsCode, '有固化才失效文档目录').toContain('if (r.done.length > 0) onChanged([parentDirOf(rel)]);');
    expect(opsCode, '注行渲染（data-workbench-op-note）').toContain('data-workbench-op-note');
    expect(ideCssW3, '.ide-op-note 样式（中性色——与 .ide-op-error 分家）').toContain('.ide-op-note');
    // .djs 角色两颗仍在绑定域块内（步④ 重组不变质——R387 的钉继续咬）。
    expect(opsCode, 'role 项仍只长在 .djs（域界判据）').toContain('/\\.djs$/i.test(rel)');
    // en 新键（i18n 完备性闸双向咬着之外这里点名在场——译句照抄扩展壳同文）。
    for (const k of [
      '固化自动绑定',
      '已固化 {count} 条自动绑定进该目录的 {file}：{list}',
      '没有需要固化的自动绑定（未录入的要么已按记录走，要么无同名可解）。',
    ]) {
      expect(en.includes(`'${k}':`), `en.ts 缺键：${k}`).toBe(true);
    }
  });
});

/**
 * R407／I5（用户裁决「归位 dockview」）：AI 面板从 dockview 外固定列（.ide-aux aside）归位进
 * dockview 布局区＝右坞面板（component 'ai'——拖拽停靠/R383 布局持久化自动带上）；「常驻右栏」
 * ＝宽窗缺省开（onReady 缺它才补开）＋窄窗（<1080px）收拢照旧；开合真源＝面板在场与否
 * （⛔ 第二颗 React state：面板也能从 tab 关闭钮关，state 必失同步——onDidLayoutChange tick
 * 强制重渲染＋每渲染从 api 现读）。
 */
describe('R407／I5：AI 面板归位 dockview 右坞（固定列退役——用户裁决「归位」）', () => {
  const shellL = read('src/app/IdeShell.tsx');
  const shellCodeI5 = stripComments(shellL);
  const cssI5 = read('src/app/ide.css');

  it('I5a 面板格＋补开主人＋开合真源（在场派生——⛔ 第二颗 React state）', () => {
    // 面板格：AIPanel 整颗进 dockview（wrapper 保 data-workbench-ai 锚——r164 [16] 诊断照读）。
    expect(shellCodeI5, 'AIPanelDock wrapper（data-workbench-ai 锚随面板走）').toContain('data-workbench-ai>');
    expect(shellCodeI5, 'components 注册 ai 格').toContain('ai: AIPanelDock');
    expect(shellCodeI5, '面板体样式类（.ide-ai-dock）').toContain('className="ide-ai-dock"');
    // 补开主人（onReady 常驻补齐与 toggleAux 补开共用——⛔ 两处各写一遍 addPanel/setSize）。
    expect(shellCodeI5, '补开主人（addAuxPanel）').toContain('const addAuxPanel = (dock: DockviewApi): void =>');
    expect(shellCodeI5, '右坞落位（活动面板右侧）').toContain("position: { referencePanel: anchor.id, direction: 'right' }");
    expect(shellCodeI5, '组宽 320（initialWidth 一拍落位）').toContain('initialWidth: AI_PANEL_WIDTH');
    const addAuxBlock = shellCodeI5.slice(shellCodeI5.indexOf('const addAuxPanel = (dock: DockviewApi): void =>'), shellCodeI5.indexOf('/** R584'));
    expect(addAuxBlock, '空场补开：AI 唯一组铺满编辑区（R1040 用户裁决）').toContain('dock.addPanel({ ...base, initialWidth: AI_PANEL_WIDTH });');
    expect(addAuxBlock, '空场⛔ 再立空宿主组（用户点名不要留空编辑组）').not.toContain('addGroup()');
    // onReady 常驻补齐：宽窗缺省开（R392 同判据 1080）＋补开后活动面回编辑区（addPanel 会把
    // 活动面板拨成 ai——留着＝点卡开的格不在活动组）。
    expect(shellCodeI5, 'onReady 宽窗补开').toContain('addAuxPanel(e.api);');
    expect(shellCodeI5, '补开后活动面回编辑区（mainPanel?.focus()）').toContain('mainPanel?.focus();');
    // 编辑面板落位主人：新编辑面板 ⛔ 落进 AI 坞的组（归位后 ai 组是停靠面——落进去＝AI 栏吞
    // 编辑 tab，r164[2a]/[25] 实测失守形）。
    expect(shellCodeI5, '编辑面板落位主人（editorAnchorPanel）').toContain('const editorAnchorPanel = (): string | null =>');
    expect(shellCodeI5, '落位主人排掉 AI 坞（非 ai 面板兜底）').toContain('api.panels.find((p) => p.id !== AI_PANEL_ID)');
    // R516·U5：落位主人拆两层——anchor 判官（editorAnchorPanel 原签名不动）＋参数主人
    // （editorPanelPosition：anchor 空但 AI 坞在场＝左建新组，⛔ 落进 320px 定宽组吞编辑 tab）。
    expect(shellCodeI5, '落位参数主人（editorPanelPosition）').toContain('const editorPanelPosition = (): { position: AddPanelPositionOptions } | null =>');
    expect(shellCodeI5, 'AI 坞在场兜底左建组（direction left）').toContain("referencePanel: AI_PANEL_ID, direction: 'left'");
    expect((shellCodeI5.match(/\.\.\.\(pos \?\? \{\}\)/g) ?? []).length, 'canvas/doc/source/welcome/keybindings/docs 六开格点全走落位主人（...(pos ?? {})）').toBe(6);
    // 开合真源＝面板在场（tick 只是强制重渲染的拍子——真值每渲染从 api 现读）。
    expect(shellCodeI5, 'auxOpen 从 api 现读派生').toContain('!!api?.getPanel(AI_PANEL_ID)');
    expect(shellCodeI5, '布局变化 tick（onDidLayoutChange，同帧合并）').toContain('const ev = api.onDidLayoutChange(bump);');
    expect(shellCodeI5, '布局 tick 的 rAF 合并门').toContain('if (raf) return;');
    // 三路同一颗主人：在场关（tab 关闭钮同路径）/不在场补开。
    expect(shellCodeI5, '开合主人（toggleAux）').toContain('const toggleAux = () =>');
    // R516·U4：窄窗收拢改沿判定——只在「宽→窄跨越那一刻」关一次（⛔ 窄窗内每次 resize 再关＝
    // 拍掉用户手动重开的手）。起窗已窄＝收拢（与 onReady 的 >= 1080 补开两臂不冲突）。
    expect(shellCodeI5, '宽→窄跨越才收拢（沿判定）').toContain('if (w < 1080 && lastW >= 1080) close();');
    expect(shellCodeI5, '起窗已窄＝收拢一次').toContain('if (lastW < 1080) close();');
  });

  it('I5b 固定列退役反钉（aside/.ide-aux 族——⛔ 留着＝同一颗 AIPanel 两处各挂一份）', () => {
    expect(shellCodeI5.includes('className="ide-aux"'), '固定列 aside 回潮（IdeShell 可执行码）').toBe(false);
    expect(shellCodeI5.includes('setAuxOpen'), 'setAuxOpen 死码残留（固定列 state 已随归位退役）').toBe(false);
    expect(cssI5.includes('.ide-aux {'), '.ide-aux 固定列样式回潮（ide.css）').toBe(false);
    expect(cssI5, '.ide-ai-dock 面板体样式在场').toContain('.ide-ai-dock');
    // .ide-aux-btn 保留（AIPanel 入口钮的既有消费者——归位不禁它的脸）。
    expect(cssI5, '.ide-aux-btn 保留（AIPanel 消费者）').toContain('.ide-aux-btn');
  });
});

/**
 * W3／R409·#31：initProject 桌面整链（TAURI_PARITY_MAP #31——账面称「RPC 在」是谎：盘上桌面侧
 * 查无 initProject，本刀补宿主腿＋桥＋Home 脸全链）。语义主人＝扩展壳 vvProject.ts（命令
 * verilogViz.initProject，协议 v0.3.1 §3/§12.5：幂等建 .vv 骨架两件，已存在一颗不覆只补缺，
 * 回 {created, kept}）；桌面 init_project_at 是镜像腿（deskLocal，R368 形——⛔ 进契约名册，
 * 分岔登记 DESK_LOCAL_RPC 两处）。#148 口径不动：.vv/project.json 仍是声明档（零读者），
 * 负普查白名单只是加第二写出点（⛔ 撤尺）。
 */
describe('W3／R411：示例画廊桌面整链（MAP#8——宿主腿＋桥＋Home 脸；清单主人仍只有 `shared/examples.ts` 一颗）', () => {
  const home411 = stripComments(read('src/app/Home.tsx'));
  const desktop411 = read('src/lib/host/desktop.ts');
  const proto411 = read('src-tauri/src/protocol.rs');

  it('R411a 全链钉：deskLocal 臂＋本体（复用写手与让位主人）＋桥（复用 WriteReceipt）＋Home 两档现成进路＋登记两处＋假宿主应答', () => {
    // 宿主腿：臂＋本体。⚠ 本刀⛔ 再写一套六道拒单——落盘走 `write_text_at`（工程根 confinement／跳目录／
    // 字节帽／冲突／写前快照同一实现体），让位名走 `unique_name`（与 createFile・另存同一条规则）。
    expect(proto411, 'dispatch 臂（deskLocal）').toContain('"openExamples" => open_examples_at(root, &args),');
    expect(proto411, '本体在').toContain('fn open_examples_at(root: &Path, args: &Value) -> Result<Value, String> {');
    expect(proto411, '写盘复用现成主人').toContain('write_text_at(root, &rel, source, false, "openExamples")');
    expect(proto411, '让位名复用现成主人').toContain('unique_name(root, &format!("examples/{safe}"))');
    expect(proto411, 'cargo 行为案在场（落点・让位・三拒）').toContain('fn open_examples_writes_under_examples_dir_and_refuses_bad_envelopes()');
    // 域界（R411 自查改口）：这颗臂⛔ 自己抄一副 `.v`——正主＝`shared/verilogDomain.ts` 的 VERILOG_EXT，
    // Rust 侧那份镜像是 protocol.rs 的 `VERILOG_EXT` 常量（list_sources／strip_verilog_ext_of 同一族）。
    // 手抄那份比扩展壳严＝将来 shared/examples.ts 加一颗 .sv，桌面照拒而 QuickPick 照写＝同一动作两种答案。
    expect(proto411, '域界交回现成那颗 VERILOG_EXT').toContain('if !VERILOG_EXT.contains(&dot.as_str()) {');
    expect(proto411, '⛔ 第四份手抄的 .v-only 域界判据').not.toContain('ends_with(".v")');
    expect(read('tests/_deskhost.cjs'), '假宿主与真壳同一副域界（⛔ 假宿主比真宿主严＝#167e 那一族）').toContain("const VER = ['v', 'sv', 'vh'];");
    // 首页三张脸（新建/骨架/示例）的失败串都交回现成那颗裁剪主人 `why()`，⛔ 各写一份裸 String(e)。
    expect(home411, '失败那句⛔ 第三份裸上屏写法').not.toMatch(/set(E|InitE|ExampleE)rr\(String\(e\)\)/);
    // 桥：⛔ 为这条线另声明一张回包形状（同一实现体交回的就是 WriteReceipt＝第二份形状迟早漂）。
    expect(desktop411, '桥面复用 WriteReceipt').toContain('export function bridgeOpenExamples(fileName: string, source: string): Promise<WriteReceipt> {');
    // Home 脸：清单只 import 现成那份主人；打开与编译各走 ideBus 一档（⇔ 扩展壳 showTextDocument＋compileAndShow）。
    expect(home411, '清单主人只读 shared 那份').toContain("import { VERILOG_EXAMPLES } from '../../shared/examples';");
    expect(home411, '每颗一枚钮的锚').toContain('data-home-example={e.fileName}');
    expect(home411, '注行锚（落点与失败都上这一行）').toContain('data-home-examples-note');
    expect(home411, '打开＝现成 src 档').toContain("requestIdeOpen({ kind: 'src', path: r.path, name: r.path });");
    expect(home411, '编译＝现成 canvas 档').toContain("requestIdeOpen({ kind: 'canvas', src: r.path, name: r.path });");
    expect(home411, '⛔ 前端自算 (n) 让位（那颗主人＝宿主）').not.toMatch(/ \(\d\)/);
    expect(deskRoster('openExamples'), '两份 DESK_LOCAL_RPC 逐字相同・openExamples 都在（⛔ 钉尾巴字面，见 deskRoster 头注）').toBe(true);
    expect(deskHostRoster('openExamples'), '假宿主名册在册（按名问，⛔ 钉尾巴）').toBe(true);
    expect(read('tests/_deskhost.cjs'), '假宿主应答臂（形状替身）在').toContain("if (m.method === 'openExamples')");
  });

  it('R411b 那份示例名册⛔ 被抄成第二份＋两张脸的话都有英文项', () => {
    // 正名册＝`shared/examples.ts`（扩展壳 QuickPick 与桌面画廊共读）。抄进 Rust 或抄进 UI，
    // 下一次加示例就只改一处＝另一处静默过期（#153/#166/#177 那一族"两份实现各说各话"）。
    expect(stripComments(proto411), 'Rust 侧⛔ 那份清单的第二份实现').not.toContain('VERILOG_EXAMPLES');
    expect(home411, 'Home ⛔ 硬编码示例档名清单').not.toContain('example_half_adder');
    expect(home411, 'Home ⛔ 硬编码示例标题').not.toContain('与门（门级）');
    const en411 = read('src/i18n/en.ts');
    expect(en411, '抬头有英文项').toContain("'示例电路': 'Example circuits'");
    expect(en411, '落点句带 {p} 与 {b} 两颗槽').toContain("'示例已写入 {p}：{b} 字节'");
  });
});

/** W3／R412：读两份 `DESK_LOCAL_RPC` 名册，逐字比对＋问"这批新登记那颗在不在两份里"。
 *  为什么⛔ 再钉数组尾巴的字面：R409/R411/R412 三次追加，每次都让**上一批**那两颗化石钉变红，
 *  修法是每次去改字面（＝把登记顺延一次，尺却在原地不动），那颗尺保的从来是"两处登记不分岔"，
 *  而字面尾串把它错变成了"名单不许再加东西"。这里按判据本来的意思问。 */
function deskRoster(want?: string): boolean {
  const grab = (p: string) => {
    const m = read(p).match(/const DESK_LOCAL_RPC = \[([^\]]*)\]/);
    return m ? m[1].replace(/\s+/g, '') : null;
  };
  const a = grab('tests/unit/tauriMirror.test.ts');
  const b = grab('tests/unit/vscodeShell.test.ts');
  if (a === null || b === null || a !== b) return false;
  return want === undefined || a.includes(`'${want}'`);
}

/** 同一族第二处：假宿主（`tests/_deskhost.cjs`）那份 `DESK` 名册问法一样——在册＝按名问，
 *  ⛔ 钉尾巴字面（R412a 初稿就犯了一次：追加 revealProjectDir 把 `'...','revealPath']` 那颗顶红）。 */
function deskHostRoster(want: string): boolean {
  const m = read('tests/_deskhost.cjs').match(/const DESK = \[([^\]]*)\]/);
  return !!m && m[1].replace(/\s+/g, '').includes(`'${want}'`);
}

describe('W3／R412：桌面 reveal 门（MAP#10——复用 R212 那两条 explorer 腿・⛔ 动契约・⛔ 引插件）', () => {
  const proto412 = read('src-tauri/src/protocol.rs');
  const desktop412 = read('src/lib/host/desktop.ts');
  const ops412 = stripComments(read('src/app/ExplorerOps.tsx'));

  it('R412a 全链钉：臂＋本体（判据走现成 api_rel・效应走现成 open_path）＋桥＋两张菜单脸＋登记三处＋⛔ 进契约', () => {
    expect(proto412, 'dispatch 臂（deskLocal）').toContain('"revealPath" => reveal_path_at(root, &args, fx),');
    expect(proto412, '本体在').toContain('fn reveal_path_at(root: &Path, args: &Value, fx: &SpawnFx) -> Result<Value, String> {');
    // 路径判据交回现成那颗 `api_rel`（R192／#112① 的分工：调用方**指名**要哪一颗＝⛔ 丢段改写）。
    // 本刀初稿用的是 `sanitize_rel`——那是**输入框建议名**那一族的主人，两条规矩⛔ 合并（头注明写）。
    expect(proto412, '判据走现成的 api_rel').toContain('let rel = api_rel(raw)?;');
    const armBody = proto412.slice(proto412.indexOf('fn reveal_path_at'), proto412.indexOf('fn dialog_filter'));
    expect(armBody, '⛔ 在指名那颗的臂里改用建议名消毒').not.toContain('sanitize_rel');
    expect(armBody, '空白名⛔ 摸盘（Windows 把尾空格当规范化丢掉，会折回工程根）').toContain('rel.trim().is_empty()');
    expect(armBody, 'explorer 腿复用现成那颗（⛔ 新写机制）').toContain('(fx.open_path)(&explorer_select_arg(&target))');
    expect(armBody, '查无＝NOT_FOUND 真话').toContain('在工程里查无');
    expect(proto412, 'cargo 行为案在场（拒单⛔ 摸效应＋成功支实参形状）')
      .toContain('fn reveal_path_highlights_inside_the_root_and_speaks_truth_when_absent()');
    expect(desktop412, '桥面（命名 interface，先例＝InitProjectReceipt）')
      .toContain('export function bridgeRevealPath(path: string): Promise<RevealReceipt> {');
    // 脸：统一树一颗（R452／低③：R369 两节菜单死分支整删后，旧分节树那颗 reveal 随 menuItems
    // 退役——三节全统一树，行菜单这一颗覆盖所有树）。
    expect((ops412.match(/id: 'explorer-reveal'/g) || []).length, '统一树 reveal 项恰一颗（死分支那颗已随 R452／低③ 退役）').toBe(1);
    expect(ops412, '多选灰掉（⛔ 默默只亮第一颗）').toContain('disabled: multi, action: () => { void reveal(rel); }');
    expect(ops412, '失败交回现成那颗错误脸＋现成裁剪主人').toContain('catch (e) { flash(errorText(e)); }');
    expect(read('shared/apiRequired.json'), 'deskLocal＝⛔ 进契约（agent 面有这颗＝R170 反尺）').not.toContain('revealPath');
    expect(deskRoster('revealPath'), '两份 DESK_LOCAL_RPC 逐字相同・这批那颗都在').toBe(true);
    expect(deskHostRoster('revealPath'), '假宿主名册在册（按名问，⛔ 钉尾巴）').toBe(true);
    expect(read('tests/_deskhost.cjs'), '假宿主应答臂在').toContain("if (m.method === 'revealPath')");
    expect(read('src/i18n/en.ts'), '那颗项有英文项').toContain("'在文件管理器里显示': 'Reveal in File Explorer'");
  });

  it('R412b 两壳各按其宿主能力面（扩展壳＝workbench revealFileInOS・桌面＝explorer 腿），⛔ 为此加第三颗公共抽象', () => {
    // 这颗尺保的是"路线改口"本身：MAP #10 旧句写着要新命令／要引插件，盘上那两条腿早在服务 R212 那颗。
    // （⛔ 拿裸词 `opener` 判——protocol.rs 的头注里就**引**着旧那句，判的是依赖声明那颗。）
    expect(proto412, '桌面这颗⛔ 引 opener 插件').not.toContain('plugin-opener');
    expect(read('src-tauri/Cargo.toml'), 'Cargo 依赖里⛔ opener').not.toContain('opener');
    expect(read('package.json'), '前端依赖里也⛔ opener').not.toContain('opener');
    expect(read('extension/src/toolsFs.ts'), '扩展壳那颗仍走 workbench').toContain("executeCommand('revealFileInOS'");
  });
});

describe('W3／R413：工程根那一层（MAP#10 那行的名字本身——无实参那颗・root 归宿主）', () => {
  const proto413 = read('src-tauri/src/protocol.rs');
  const home413 = stripComments(read('src/app/Home.tsx'));

  it('R413a 全链钉：臂＋本体（裸路径形・无实参）＋桥＋Home 那颗共用同一道闸＋登记两处＋⛔ 进契约', () => {
    expect(proto413, 'dispatch 臂（deskLocal）').toContain('"revealProjectDir" => reveal_project_dir_at(root, fx),');
    expect(proto413, '本体在').toContain('fn reveal_project_dir_at(root: &Path, fx: &SpawnFx) -> Result<Value, String> {');
    // 无实参＝那道闸比"只许开工程根以内"更强：根本没有路径可收（与 revealLastExport 同族）。
    const dirArm = proto413.slice(proto413.indexOf('fn reveal_project_dir_at'), proto413.indexOf('fn reveal_path_at'));
    expect(dirArm, '⛔ 收 path 实参（root 归宿主拿）').not.toContain('arg_str(');
    expect(dirArm, '开的是那一层**本身**＝裸路径交 open_path（`/select,` 那形归树里那颗）')
      .toContain('(fx.open_path)(&root.to_string_lossy().replace(');
    expect(dirArm, '根不在盘上＝NOT_FOUND 真话').toContain('工程根不在盘上');
    expect(proto413, 'cargo 行为案在场').toContain('fn reveal_project_dir_opens_the_root_itself_and_speaks_truth_when_absent()');
    expect(read('src/lib/host/desktop.ts'), '桥（无实参那颗）').toContain('export function bridgeRevealProjectDir(): Promise<RevealReceipt> {');
    expect(home413, 'Home 那颗的锚').toContain('data-home-reveal-dir');
    expect(home413, '失败那句走现成的裁剪主人').toContain('setRevealDirErr(errorText(e))');
    // 同一道闸：noProjectChosen 那档 rootPath＝exe 安装目录——两颗（骨架/开目录）都得收起（⛔ 假入口）。
    expect((home413.match(/noProjectChosen/g) || []).length, '两颗脸共用同一道诚实闸（≥2 处判定）').toBeGreaterThanOrEqual(2);
    expect(read('shared/apiRequired.json'), 'deskLocal＝⛔ 进契约').not.toContain('revealProjectDir');
    expect(deskRoster('revealProjectDir'), '两份 DESK_LOCAL_RPC 逐字相同・这颗在两份里').toBe(true);
    expect(deskHostRoster('revealProjectDir'), '假宿主名册在册（按名问，⛔ 钉尾巴）').toBe(true);
    expect(read('tests/_deskhost.cjs'), '假宿主应答臂在').toContain("if (m.method === 'revealProjectDir')");
    expect(read('src/i18n/en.ts'), '那颗钮有英文项').toContain("'在文件管理器里打开工程文件夹': 'Open Project Folder in Explorer'");
  });
});

describe('W3／R409：initProject 桌面整链（Home「初始化 .vv 骨架」——宿主腿＋桥＋诚实脸）', () => {
  const home409 = stripComments(read('src/app/Home.tsx'));
  const desktop409 = read('src/lib/host/desktop.ts');
  const proto409 = read('src-tauri/src/protocol.rs');

  it('R409a 全链钉：宿主臂＋本体（字面模板）＋桥（命名 interface）＋Home 脸（按钮/幂等报告/诚实收起）＋登记两处', () => {
    // 宿主腿：deskLocal 臂＋本体。⚠ 模板是字面串而⛔ json! 组装——serde_json 没开 preserve_order，
    // 组装键会被按字母重排，与扩展壳 JSON.stringify 的插入序分家＝两壳写出两份不同字节。
    expect(proto409, 'dispatch 臂（deskLocal）').toContain('"initProject" => init_project_at(root),');
    expect(proto409, '声明档字面模板').toContain('const VV_PROJECT_JSON: &str =');
    expect(proto409, '规则表字面模板').toContain('const VV_GITIGNORE: &str =');
    expect(proto409, '幂等报告回包').toContain('json!({ "created": created, "kept": kept })');
    expect(proto409, 'cargo 口径测试在场（首跑/幂等）').toContain('fn init_project_creates_the_skeleton_and_is_idempotent()');
    expect(proto409, 'cargo 口径测试在场（已有不碰）').toContain('fn init_project_never_touches_existing_files()');
    // 桥：命名 interface（⛔ 泛型实参带分号——「前端调用表」尺的抽取截断，先例＝SourceBody 注）＋rpc 面。
    expect(desktop409, '回包 interface').toContain('export interface InitProjectReceipt { created: string[], kept: string[] }');
    expect(desktop409, '桥面（deskLocal 家族）').toContain('export function bridgeInitProject(): Promise<InitProjectReceipt> {');
    // Home 脸：按钮锚＋根来源判据（诚实脸）＋幂等报告上屏＋收起档说实话。
    expect(home409, '按钮锚').toContain('data-home-init');
    expect(home409, '根来源 state（诚实脸判据）').toContain('const [rootSource, setRootSource] = useState<string | null>(null);');
    expect(home409, 'status 读数接 rootSource').toContain('setRootSource(s.projectRootSource ??');
    expect(home409, 'noProjectChosen 收起（⛔ 把 .vv 建进 exe 安装目录）').toContain("rootSource === 'noProjectChosen' ?");
    expect(home409, '收起档说实话').toContain('data-home-init-none');
    expect(home409, '幂等报告上屏').toContain('data-home-init-note');
    expect(home409, '回话句（created/kept 幂等报告）').toContain("t('.vv 骨架已就绪：新建 {c} 件，保留 {k} 件'");
    // 登记两处（deskLocal 分岔登记——⛔ 静默：登记过期两头红）。
    // 尾行字面⛔ 再当锚（R411 添 openExamples 时这颗红过一次，R412 添 revealPath 又红一次——
    //   每次都靠"把化石钉改新"续命，而尺本来要问的是「两处登记同一份名单」⇒ 交 deskRoster 那颗）。
    expect(deskRoster('initProject'), '两份 DESK_LOCAL_RPC 逐字相同・initProject 都在').toBe(true);
  });

  it('R409b 语义主人与负普查口径：扩展壳 vvProject.ts 仍是正本＋白名单＝写出点两处（⛔ 撤尺）', () => {
    // 语义正本（扩展壳命令）不动：协议⑥两案（extensionHost）照旧咬它；桌面是镜像腿。
    expect(read('extension/src/vvProject.ts'), '语义主人在场').toContain('export async function initProject(');
    // 负普查白名单扩成两写出点（protocol.rs＝第二写出腿）；零读者口径照旧（#148 裁决不动）。
    expect(read('tests/unit/extensionHost.test.ts'), '负普查白名单（第二写出点）').toContain(String.raw`/[/\\](vvProject\.ts|extension\.ts|i18n\.en\.ts|protocol\.rs)$/`);
  });
});

describe('W3／R415：编辑器给那两颗配置档画红线（MAP#43／#50——判据＝运行期那对 fold，⛔ 静态 schema・⛔ 动契约）', () => {
  const proto415 = read('src-tauri/src/protocol.rs');
  const desk415 = read('src/lib/host/desktop.ts');
  const shell415 = read('src/app/IdeShell.tsx');
  const marks415 = read('src/lib/configMarks.ts');
  const arm415 = proto415.slice(proto415.indexOf('fn check_config_text_at'), proto415.indexOf('/// R215/#105'));

  it('R415a 全链钉：臂＋本体（判据交现成两颗 fold・域界收在工程根）＋桥＋落点档＋订阅生命周期＋登记三处', () => {
    expect(proto415, 'dispatch 臂（deskLocal）').toContain('"checkConfigText" => check_config_text_at(root, &args),');
    expect(proto415, '本体在').toContain('fn check_config_text_at(root: &Path, args: &Value) -> Result<Value, String> {');
    expect(arm415, '路径判据交回现成那颗 api_rel（与 revealPath／写面一族同一颗主人）')
      .toContain('let rel = api_rel(arg_str(args, "path", "checkConfigText")?)?;');
    expect(arm415, 'api.json 那句交 gates::fold_api_overlay（＝运行期读盘用的同一颗纯函数）')
      .toContain('crate::gates::fold_api_overlay(Some(text))');
    expect(arm415, 'grants 那句交 gates::fold_api_grants＋在册 id 由 gates::effective 交').toContain('crate::gates::fold_api_grants(');
    expect(arm415, '域界交回唯一主人 config_doc_kind（⛔ 在这两颗消费者里各写一遍匹配串').toContain('match config_doc_kind(&rel) {');
    expect((proto415.match(/fn config_doc_kind\(/g) || []).length, '域界定义恰一颗（两处消费者共用＝R415 首版那种"各写一遍末段匹配"的回潮面）').toBe(1);
    expect(proto415, '读侧那颗消费者真问这颗（两颗配置档在桌面此前连打开都做不到＝说明书让用户去改一颗壳里看不见的档）')
      .toContain('let kind = config_doc_kind(&rel);');
    // 例外只放**读**：写面那颗闸⛔ 跟着例外——完整性集照拦 .git/.vv（R390 补闸原文），
    // 一放开＝agent 侧 fs.writeTextFile 能改授权档。R476：闸从内联旧尺换成共享
    // refuse_excluded_dirs，钉随迁（语义不缩水：仍有闸、仍不含 config_doc_kind 例外）。
    const write415 = proto415.slice(proto415.indexOf('fn write_text_at'), proto415.indexOf('fn create_file_at'));
    expect(write415, '写面那颗闸还在（完整性集共享件）').toContain('refuse_excluded_dirs(rel, label, "写", false)?');
    // ⛔ 这里别再写 not.toContain('is_excluded_dir_name')：本切片吃到 create_file_at 之前
    // refuse_excluded_dirs 的文档注释（里面正引旧尺名）。精确反向钉在 integrityGateParity.test.ts。
    expect(write415, '例外⛔ 泄漏到写面（放了＝那颗安全缝没了）').not.toContain('config_doc_kind');
    expect(arm415, '首版那种"末段匹配"的域界回潮＝对运行期从不看的子层档画假红线').not.toContain('.ends_with(".vv/api.json")');
    expect(arm415, '严重度那颗由语法判一次，⛔ 拿 rejects 的措辞去猜').toContain('serde_json::from_str::<Value>(text).is_err()');
    expect(proto415, 'cargo 行为案在场（八组判据＋⑥-b 子层拒单）')
      .toContain('fn check_config_text_speaks_the_runtime_judge_and_touches_no_disk()');
    expect(desk415, '桥面（命名 interface，先例＝RevealReceipt／InitProjectReceipt）')
      .toContain('export function bridgeCheckConfigText(path: string, text: string): Promise<ConfigTextReceipt> {');
    expect(marks415, '落点主人导出四件（域界两副／行号／per-note／成组的线）')
      .toContain('export function notesToMarks(text: string, notes: readonly ConfigNote[]): ConfigMark[] {');
    expect(shell415, '源码格真吃那颗落点档').toContain("import { isReadonlyConfigDoc, isCheckableConfigDoc, notesToMarks } from '../lib/configMarks';");
    expect(shell415, 'markers 有自家那颗 owner（⛔ 抢别的 owner 的槽＝互相抹线）')
      .toContain("monaco.editor.setModelMarkers(mm, 'vv-config'");
    expect(shell415, '失败脸上屏那颗锚（活闸咬它）').toContain('data-workbench-source-config-error');
    expect(deskRoster('checkConfigText'), '两份 DESK_LOCAL_RPC 逐字相同・这颗在两份里').toBe(true);
    expect(deskHostRoster('checkConfigText'), '假宿主名册在册（按名问，⛔ 钉尾巴）').toBe(true);
    expect(read('shared/apiRequired.json'), 'deskLocal＝⛔ 进契约（agent 面有这颗＝R170 反尺）').not.toContain('checkConfigText');
    expect(read('src/i18n/en.ts'), '那句失败脸前缀有英文项').toContain("'红线读不到': 'Cannot read the in-editor checks'");
  });

  it('R415b 生命周期三件・域界只走那颗主人・严重度只看那颗布尔（⛔ 匹配上屏文案＝#153 那一族）', () => {
    // ① 一开格就折一次＋每敲 600ms 一次：⛔ 每键一枪（每枪＝一次跨 webview 边界的 RPC＋宿主把整档折一遍），
    //    也⛔ 等用户按保存才发现"我改的这句不生效"。仓里⛔ 现成的 debounce 常数主人（那几颗 6000 是提示自退），
    //    这颗 600 就地写死是本格的节拍，不做旋钮（没需求＝不加参数）。
    expect(shell415, '建格那刻先折一次').toContain('runCheck();');
    expect(shell415, '重算走 debounce').toContain('markTimer = setTimeout(runCheck, 600);');
    expect(shell415, 'debounce 前先撤上一拍（⛔ 排一队列）').toContain('if (markTimer) clearTimeout(markTimer);');
    // ② 卸载／换代：订阅与定时器都要收（漏一颗＝格关了还在往旧 model 上画）。
    //    B1 改判：清理行从两颗长成正三颗——cursorSub（光标→状态栏 Ln/Col 刷新拍）同收，
    //    漏收＝格关了还在派 notify（台账已注销＝空枪，但监听对象是悬挂捕获）。
    expect(shell415, '清理行带上三颗（B1 起 cursorSub 同收；B80 起 scrollSub 插座同收——序列改判在案）').toContain('markSub?.dispose(); cursorSub?.dispose(); scrollSub?.dispose(); if (vsTimer) { clearTimeout(vsTimer); vsTimer = null; } if (markTimer) clearTimeout(markTimer);');
    // ③ 晚到的应答整颗丢掉：按旧正文算出的行号画到新正文上＝把上一拍的话指给用户看。
    expect(shell415, '逐枪编号＋旧读数丢弃').toContain('if (!live || !mm || myId !== chkSeq) return;');
    expect(shell415, '失败脸同样只报最新那一拍').toContain('if (live && myId === chkSeq) setCfgErr(errorText(e));');
    // ④ 域界只在 SPA 问那颗主人（R416 起两副）：只读脸那两处走 isReadonlyConfigDoc、那一枪走
    //    isCheckableConfigDoc（含可编辑的层表）——⛔ 任何一处自己写匹配串（口径开始漂＝假告警那族）。
    expect(shell415, '只读那颗也走域界主人').toContain('readOnly: isReadonlyConfigDoc(path),');
    expect((shell415.match(/isReadonlyConfigDoc\(path\)/g) || []).length, '只读域界调用两处（readOnly＋那句脸），⛔ 第三处').toBe(2);
    expect((shell415.match(/isCheckableConfigDoc\(path\)/g) || []).length, '那一枪的域界恰一处（层表可编辑也照样画线）').toBe(1);
    // ④-b 只读那张脸：先说清"这颗在壳里存不回去"＋已有的那颗 reveal 路径（⛔ 让人按下 Ctrl+S 才吃错）。
    expect(shell415, '只读那句上屏那颗锚（活闸咬它）').toContain('data-workbench-source-config-readonly');
    expect(shell415, '只读与"⛔ 画线"是连体的：Monaco 默认 renderValidationDecorations=editable＝只读格里安静地什么都不画')
      .toContain("renderValidationDecorations: 'on',");
    // ⑤ 严重度的唯一来源＝宿主回执每句自带的 error；落点档⛔ 认句子内容。
    expect(marks415, 'error 逐句来自回执（R416 起 per-note——⛔ 在 SPA 再猜）').toContain('error: n.error');
    expect(stripComments(marks415), '落点档里⛔ 出现任何告警原话（认文案＝第二份说明书，改一句就瞎）')
      .not.toContain('解析失败');
    for (const vocab of ['OVERLAY_TOP_KEYS', 'surfacesGlobal', 'GRANTS_FAIL_OPEN_TAIL', 'jsonValidation']) {
      expect(stripComments(marks415) + stripComments(shell415), `判据词表⛔ 在 SPA 侧复写：${vocab}`).not.toContain(vocab);
    }
    // ⑥ 假宿主⛔ 比真宿主松（域界两处同款）；那句 notes 文案是替身，活闸⛔ 匹配它的字。
    const host415 = read('tests/_deskhost.cjs');
    expect(host415, '假宿主同款域界（收在工程根）').toContain("if (norm === '.vv/api.json')");
    expect(host415, '假宿主把"能画多少线"交回真主人（⛔ 在这里二写 fold 词表）').toContain('形状替身');
  });

  it('R415c 那扇开档的门补腿：readAnyText 从登记了却⛔ 没人应答（R388 漏的浏览器腿）到假宿主真答＋cargo 咬那两条例外', () => {
    // R388 把 readAnyText 登进两份 DESK_LOCAL_RPC，却⛔ 给假宿主那颗臂——于是这条线从来没有活闸腿，
    // 静态钉全绿而"打开一颗域外档"这件事在浏览器里从没发生过（本仓那一族：登记≠被跑过）。
    // R415 要用这扇门看那两颗配置档，当场抓到；补臂的判法逐颗照真宿主 `read_any_text`（⛔ 比真宿主宽）。
    const host415c = read('tests/_deskhost.cjs');
    expect(host415c, '假宿主臂在').toContain("if (m.method === 'readAnyText')");
    expect(deskHostRoster('readAnyText'), '假宿主名册在册（按名问）').toBe(true);
    expect(deskRoster('readAnyText'), '两份 DESK_LOCAL_RPC 逐字相同・这颗也在两份里').toBe(true);
    expect(host415c, '跳目录集照真宿主（点开头 ∪ 那三颗名字）').toContain("['node_modules', 'dist', 'target']");
    expect(host415c, '例外 `.vv` 族三名（子层同名⛔ 例外——与 config_doc_kind 同一副；R416 扩入声明档）')
      .toContain("['.vv/api.json', '.vv/api.grants.json', '.vv/project.json']");
    // 真宿主那一案要咬得住"例外只放读"这一维（⛔ 让案只在旧口径上绿）。
    expect(proto415, 'cargo 那一案改口成"例外三名＋层表"的形状在场')
      .toContain('fn read_any_text_reads_the_config_docs_but_refuses_the_ledger_and_dot_dirs()');
  });
});

describe('W4／R416：另两颗 schema 的红线——层表 `.verilogviz.json`（任意层）＋声明档 `.vv/project.json`（#148）', () => {
  // R415 把回执长成 `{notes[], ineffective}` 时只有 api/grants 两臂——一颗顶层布尔盖得住那两颗
  // （它们的坏＝整份⛔ 生效）。层表不然：`bindings_chain` 整层跳过（红）与 `doc_role_of` 把
  // "Circuit" 降成 part（黄）可以同帧共存 ⇒ R416 把严重度折进每句 `{message, error}`（原顶层
  // `ineffective` 退役）。声明档两壳运行期零读者（#148 裁决）⇒ 只画坏 JSON 那颗客观事实。
  const proto416 = read('src-tauri/src/protocol.rs');
  const desk416 = read('src/lib/host/desktop.ts');
  const marks416 = read('src/lib/configMarks.ts');
  const shell416 = read('src/app/IdeShell.tsx');
  const host416 = read('tests/_deskhost.cjs');
  const arm416 = proto416.slice(proto416.indexOf('fn check_config_text_at'), proto416.indexOf('/// R215/#105'));
  const kind416 = proto416.slice(proto416.indexOf('fn config_doc_kind'), proto416.indexOf('/// read_anyText'));

  it('R416a 域界两副各照运行期主人：`.vv` 族 `==` 根上三名・层表按末段名认任意层（⛔ 摆成一副）', () => {
    expect(kind416, '声明档进 `.vv` 族（== 根上那一份）').toContain('".vv/project.json" => return Some("project"),');
    expect(kind416, '层表按末段名认（meta_path 任意一层一张——用 META_FILE 那颗正本，⛔ 第二种拼法）')
      .toContain('if norm.rsplit(\'/\').next() == Some(META_FILE) {');
    expect((proto416.match(/fn config_doc_kind\(/g) || []).length, '域界定义仍恰一颗（两名消费者共用）').toBe(1);
    // 层表进了跳过目录（.git/.vv 那棵）照样拒读：运行期从不到那（bindings_chain 只沿真实目录链），
    // 例外⛔ 顺带把完整性闸放宽一颗。
    const rat416 = proto416.slice(proto416.indexOf('fn read_any_text'), proto416.indexOf('/// childrenOf'));
    expect(rat416, '层表照过跳目录闸（例外只给 `.vv` 族三名）').toContain('if kind.is_none() || kind == Some("meta") {');
  });

  it('R416b 两臂判据＝读侧主人的形状＋回执 per-note：一段坏形（红）与一个词错（黄）同帧共存', () => {
    expect(arm416, '层表臂在场').toContain('Some("meta") => {');
    expect(arm416, '声明档臂在场').toContain('Some("project") => {');
    // 判据逐颗对主人：写侧拒单那句（load_meta_table「先修好那张表」）要进红线；词表降级那句
    // （doc_role_of 只认 part/circuit）是黄。句子引用的是主人自己的话，⛔ 另编一套。
    expect(arm416, '写侧拒单句进红线（改名/删除被卡死这件事要说）').toContain('先修好那张表');
    expect(arm416, 'roles 值词表降级＝黄（这层按缺省 part 落）').toContain('不在 part/circuit 词表里');
    // per-note 形状：回执钉一 `{kind, notes:[{message,error}]}`，顶层 `ineffective` 退役。
    expect(arm416, '每句告警由这颗钉一形状（⛔ 四臂各拼各的）')
      .toContain('let note = |message: String, error: bool| json!({ "message": message, "error": error });');
    expect(arm416, 'api 臂把 R415 的 ineffective 折进每句').toContain('fold.rejects.iter().map(|s| note(s.clone(), ineffective))');
    expect(arm416, 'grants 臂同款折进').toContain('g.notes.iter().map(|s| note(s.clone(), dead))');
    expect(arm416, '层表臂⛔ 读盘（只吃正文——盘上那份是主人的）').not.toContain('read_json');
    expect(desk416, '桥面回执随迁（kind 四名＋per-note）').toContain("kind: 'api' | 'grants' | 'meta' | 'project';");
    expect(desk416, 'notes 每句带自己的严重度').toContain('notes: { message: string; error: boolean }[];');
    expect(marks416, '落点档出 ConfigNote（命名 interface——desk 桥同形）').toContain('export interface ConfigNote {');
    expect(shell416, '消费点随迁（⛔ 还带第三实参）').toContain('notesToMarks(text, r.notes)');
  });

  it('R416c 两颗 cargo 行为案＋假宿主四臂＋活闸 [12] 腿在册', () => {
    expect(proto416, 'cargo 层表/声明档案在场（红黄同帧＋任意层＋⛔ 碰盘）')
      .toContain('fn check_config_text_judges_the_layer_table_and_the_declaration_doc()');
    expect(proto416, 'R415 那案翻面成 per-note 读数（⛔ 只在旧口径上绿）')
      .toMatch(/assert!\(\s*ok\.get\("ineffective"\)\.is_none\(\),/);
    // 假宿主四臂：`.vv` 三名 `==`＋层表按末段名；回执同形 per-note。
    expect(host416, '声明档替身臂').toContain("if (norm === '.vv/project.json')");
    expect(host416, '层表替身臂（任意层）').toContain("if (norm.split('/').pop() === '.verilogviz.json')");
    expect(host416, '替身回执 per-note（与 desktop.ts 同形）').toContain('const note = (message, error) => ({ message, error });');
    // 活闸 [12]：层表那张可编辑脸＋告警线真上屏（r402 [11] 钉的是 `.vv` 族只读脸那族）。
    expect(read('tests/r402-open-doc-gate.cjs'), '活闸 [12] 腿在场').toContain("hard('[12]");
  });
});

describe('W4／R417：问题面板落行——配置档告警长成问题面板的行（活账 store）', () => {
  // R415/R416 把告警画进 Monaco 波浪线就停了：问题面板那 tab 还只认编译留档，配置档的红黄线
  // 在面板上没有行——VS Code「Problems 视图」那半缺着。R417 补**落行**：告警产在开着的源码格
  // 里（面板可能收着——窗口事件会丢）⇒ 模块级单例 store 常驻这笔账（挂载＝snapshot＋订阅；
  // tab 关掉＝那颗的行收走），面板与 Monaco 同吃一颗 marks（⛔ 面板自己再发一枪 checkConfigText）。
  const shell417 = read('src/app/IdeShell.tsx');
  const bp417 = read('src/app/BottomPanel.tsx');
  const en417 = read('src/i18n/en.ts');

  it('R417a 活账四颗真跑：publish 整批换新・snapshot 全量・订阅即收・clear 收走且无账不惊扰', () => {
    publishConfigProblems('.verilogviz.json', [{ line: 3, column: 1, endColumn: 9, message: '甲', error: false }]);
    publishConfigProblems('.vv/project.json', [{ line: 1, column: 1, endColumn: 2, message: '乙', error: true }]);
    expect(snapshotConfigProblems().length, '两颗档各进账').toBe(2);
    expect(snapshotConfigProblems()[0], '行形折进 path（marks 的 column 折掉）')
      .toEqual({ path: '.verilogviz.json', line: 3, message: '甲', error: false });
    const seen: number[] = [];
    const unsub = subscribeConfigProblems(() => seen.push(seen.length));
    publishConfigProblems('.verilogviz.json', [{ line: 5, column: 1, endColumn: 4, message: '丙', error: true }]);
    expect(seen.length, '订阅即收').toBe(1);
    expect(snapshotConfigProblems().find((r) => r.path === '.verilogviz.json')?.line, '同颗再 publish＝整批换新（⛔ 追加）').toBe(5);
    clearConfigProblems('.vv/project.json');
    expect(snapshotConfigProblems().length, 'clear 收走那颗').toBe(1);
    const before = seen.length;
    clearConfigProblems('.vv/project.json');
    expect(seen.length, '没在账上的 clear＝no-op（⛔ 空通知惊扰订阅者）').toBe(before);
    unsub();
    publishConfigProblems('.verilogviz.json', []);
    expect(seen.length, '退订后⛔ 再收').toBe(before);
    clearConfigProblems('.verilogviz.json');   // 收尾：单例⛔ 留脏账给别家 describe
    expect(snapshotConfigProblems().length).toBe(0);
  });

  it('R417b IdeShell 接线：同一颗 marks 先入账后画线（一笔真源两处消费）＋tab 关掉行下架', () => {
    const shell417c = stripComments(shell417);
    expect(shell417c, '接线 import').toContain("import { publishConfigProblems, clearConfigProblems } from './configProblems';");
    expect(shell417c, 'marks 单颗变量（⛔ 两处各算一遍）').toContain('const marks = notesToMarks(text, r.notes);');
    expect(shell417c, '入账紧挨画线（同一颗 marks——先 publish 后 setModelMarkers）')
      .toMatch(/publishConfigProblems\(path, marks\);\s*monaco\.editor\.setModelMarkers\(mm, 'vv-config', marks\.map/);
    expect(shell417c, '编辑器卸载＝那颗的行随之下架').toMatch(/clearConfigProblems\(path\);/);
  });

  it('R417c BottomPanel 双源分工：活账挂载即读＋订阅跟进・配置行锚与可点跳档・徽章两源合计・空态两源皆空才说没有', () => {
    const bp417c = stripComments(bp417);
    expect(bp417c, '配置行锚（活闸按此数行）').toContain('data-workbench-panel-row-config');
    expect(bp417c, '挂载初值＝snapshot（面板收着的那阵子账在模块层活着）').toContain('useState<ConfigProblemRow[]>(() => snapshotConfigProblems())');
    expect(bp417c, '订阅活账（回执直交 cleanup）').toContain('useEffect(() => subscribeConfigProblems(() => setCfgRows(snapshotConfigProblems())), []);');
    expect(bp417c, '配置行可点＝开那颗档跳那行').toContain("requestIdeOpen({ kind: 'src', path: r.path, line: r.line })");   // B14：统一行形 r（config 源行同跳法）
    expect(bp417c, '徽章＝两源合计').toMatch(/problems\.length \+ cfgRows\.length/);
    expect(bp417c, '空态＝两源皆空才说没有（B14：统一行形 allRows 判空）').toContain('allRows.length === 0');
    // i18n 双向无孤儿：面板空态换新键；旧键「没有编译问题。」仍归画布诊断区那处在用（两键并存，
    // CanvasApp:650 的空态是编译语境＝旧键在那才是准确的——本刀⛔ 顺带改画布那张脸）。
    expect(en417, '新键进英文表').toContain("'没有问题。': 'No problems.',");
    expect(en417, '旧键仍在表（画布诊断区的用项）').toContain("'没有编译问题。': 'No compile issues.',");
    expect(stripComments(bp417).includes("'没有编译问题。'"), '面板换键后⛔ 再用旧键').toBe(false);
    // 活闸 [13] 腿在册（钉"行真上了屏・徽章真计数・点行真开到那颗档"）。
    expect(read('tests/r402-open-doc-gate.cjs'), '活闸 [13] 腿在场').toContain("hard('[13]");
  });
});

describe('W2／R418：togglePartRole 深验——桌面角色链等价判据落账＋活证锚（MAP #15）', () => {
  // MAP#15 旧判「SandboxCanvas 右键有『角色』字样」系 R362 推翻前的旧 grep——现读 SandboxCanvas
  // 无角色入口；桌面脸＝统一树 .djs 右键**成对动词两颗**（R387 落）。深验三判：
  // ①功能面等价（两侧都能标/取消 part 角色＋角色喂画布打分管：扩展壳 getCircuitsSet→customEditors・
  //   桌面 doc_role_of→siblings role）；②载体偏差＝**在案裁决**（扩展壳存项目根表 circuits 排除名单・
  //   桌面存本层表 roles 正向 map——两壳各读各的字段互不串账，改回摆裁决的改动点已书面标注）；
  // ③形差在案（扩展壳一颗 toggle〔其 why 是消「互斥两颗都常驻」的观测歧义〕・桌面两颗成对动词自释
  //   非互斥对——那条 why 管不到它）。缺的是活证——R418 补：替身臂＋r402 [14]。
  const ops418 = stripComments(read('src/app/ExplorerOps.tsx'));
  const host418 = read('tests/_deskhost.cjs');

  it('R418a 桌面脸两颗＋域分流：.djs 长角色两颗（part/circuit 各一发）・成对动词非互斥对', () => {
    expect(ops418, '「设为部件」那颗（data-vv-item 稳定锚——活闸按此认项）')
      .toContain("{ id: 'explorer-role-part', label: t('设为部件'), action: () => run(bridgeSetDocRole(rel, 'part')) }");
    expect(ops418, '「取消部件」那颗走 circuit').toContain("{ id: 'explorer-role-circuit', label: t('取消部件'), action: () => run(bridgeSetDocRole(rel, 'circuit')) }");
    expect(ops418, '角色两颗长在 .djs 那一刀（isBindablePath 分流之后再分流——源码档⛔ 参与）')
      .toContain('if (/\\.djs$/i.test(rel)) {');
  });

  it('R418b 载体偏差在案＋替身臂＋活闸腿：书面 why 头注在场・替身 ⛔ 二写 roles 落盘・[14] 腿在册', () => {
    const proto418 = read('src-tauri/src/protocol.rs');
    expect(proto418, '存储偏差的书面 why（doc_role_of 头注正本——深验判据②的书证）').toContain('互不串账');
    expect(host418, '形状替身臂在场（写盘/siblings/拒单四臂的真值归 cargo set_doc_role 两案）')
      .toContain("if (m.method === 'setDocRole')");
    expect(read('tests/r402-open-doc-gate.cjs'), '活闸 [14] 腿在场').toContain("hard('[14]");
  });
});

describe('W2／R419：duplicateFolder 目录分支——copyPath 递归核＋活证锚（MAP #22）', () => {
  // MAP#22 旧判「❌ 查无」系过时 grep：扩展壳 duplicateFolder 一直在（extension.ts 命令→
  // sandboxFiles.ts 实现——`x`→`x 副本 (n)`・fs.copy 递归・副本含 .djs 才 ensureDirMeta）。
  // 桌面缺口在宿主侧：copyPath 原拒目录＝pasteInto copy 支对夹行发不出去。W2 裁决句
  // 「目录复制＝宿主 FS 批 copy 递归核」的正读＝copy_path_at 长目录递归支（to 已在整单拒
  // ⛔ merge・两段式先收清单验帽后落盘〔颗数 COPY_FILES_CAP/单颗 COPY_BYTES_CAP〕・
  // 逐颗 write_with_snapshot・夹内任一 .djs 推 siblings）。等价判据：扩展壳命令脸
  // 「复制文件夹」（同目录自动副本）⇔ 桌面 copy→paste（VS Code 形，同目录＝「x 副本」同效）；
  // 已知形差在案：扩展壳 ensureDirMeta 预铺空表 vs 桌面不预铺（X19 精神一致——表只在绑定落地时长）。
  const host419 = read('tests/_deskhost.cjs');
  const proto419 = read('src-tauri/src/protocol.rs');

  it('R419a 宿主递归核在案：目录支头注＋颗数帽常量＋desktop.ts 注随迁＋拒单案翻面', () => {
    expect(proto419, 'copy_path_at 头注随迁（目录＝整夹递归拷——W2·MAP#22 裁决落点）')
      .toContain('目录＝整夹递归拷');
    expect(proto419, '整拷颗数帽常量在册（两段式的第一道闸）').toContain('const COPY_FILES_CAP: usize = 400;');
    expect(read('src/lib/host/desktop.ts'), '桥面注随迁（递归核归宿主——目录支语义一句话）')
      .toContain('目录整夹递归＝宿主 copyPath 递归核（R419）');
    expect(proto419, '旧案目录拒臂翻面（to 已在＝整单拒——⛔ merge，与「目录一律拒」那版划清）')
      .toContain('copy_path_refuses_missing_source_self_copy_dirs_and_off_limit_targets');
  });

  it('R419b 替身臂＋递归真值案＋活闸腿：平表前缀重写替身・cargo 目录案在册・[15] 腿在册', () => {
    expect(proto419, 'cargo 递归真值案（两段式/帽/⛔ merge/siblings 推送的真值正本）')
      .toContain('copy_path_duplicates_a_folder_recursively_and_pushes_siblings_for_djs');
    expect(host419, '形状替身臂在场（帽/两段式/快照网 ⛔ 二写——真值归 cargo copy_path 那两案）')
      .toContain("if (m.method === 'copyPath')");
    expect(read('tests/r402-open-doc-gate.cjs'), '活闸 [15] 腿在场').toContain("hard('[15]");
  });
});

describe('backlog §2 尾巴：bindings.audit 桌面壳入口——名册＋广播缝＋两头接收臂＋活证腿', () => {
  it('缝/名册/双臂/[16] 全在册（串钉——跑通语义归 commandRegistry.test.ts g 段＋r402 [16]）', () => {
    expect(read('src/app/ideBus.ts'), 'CanvasCmd 联合含 auditBindings').toContain("'auditBindings'");
    expect(read('src/app/commands/definitions.ts'), 'bindings.audit 在册').toContain("id: 'bindings.audit'");
    expect(read('src/components/SandboxCanvas.tsx'), 'doc/沙盒画布接收臂在场').toContain("cmd !== 'auditBindings'");
    expect(read('src/canvas/CanvasApp.tsx'), '编译画布诚实拒单臂在场（⛔ 无声 ack）').toContain("case 'auditBindings'");
    expect(read('tests/r402-open-doc-gate.cjs'), '活闸 [16] 腿在场').toContain("hard('[16]");
  });
  it('① 总览清单：审计不止报数——showPick 列清单＋点行跳对应部件档（.djs＝doc 格／其余＝src 格）', () => {
    const sc = read('src/components/SandboxCanvas.tsx');
    expect(sc, 'showPick 清单臂在场').toContain('void showPick({');
    expect(sc, '行账去重（同层同名多实例＝一条绑定账，⛔ pick id 撞重）').toContain('items: auditRows(hits).map');
    expect(sc, '行数据＝实例名→落点档（副题＝所在层 ctx）').toContain('label: `${h.name} → ${h.file}`, description: h.ctx');
    expect(sc, '点行跳档回路').toContain("requestIdeOpen({ kind: 'doc', path: f, name: f })");
    expect(sc, '.gate/非 djs＝源码格（与快开同一路由判据）').toContain("requestIdeOpen({ kind: 'src', path: f, name: f })");
    expect(sc, '路由判据在场').toContain('/\\.djs$/i.test(f)');
    const en = read('src/i18n/en.ts');
    expect(en).toContain("'部件绑定审计：{count} 个实例靠同名兜底——点行打开对应部件档'");
    expect(en).toContain("'实例名（celltype）→ 解析落点档；副题是它所在的层'");
  });
});

/* 批次 A-1／#202：主题 token 管线契约——单一真源三消费（CSS 变量层／--ide-* 别名层／Monaco 主题）。
   本块**真跑 registry 纯函数**（非读码字符串钉）：同源判据＝monacoThemeData 的颜色值逐颗等于
   THEME_TOKENS 同档值（R364 起 Monaco 与壳两层手写色各说各话的病根在此收口）。 */
describe('批次 A-1：主题 token 管线（themeTokens.ts 单一真源）', () => {
  it('① buildThemeCss：两档覆写面＋别名层一颗不漏', () => {
    const css = buildThemeCss();
    expect(css, '暗色 :root 面').toContain(':root {');
    expect(css, '亮色覆写面（档位属性名 ⛔ 动——app.html 先行脚本与 IdeShell dataset 咬它）').toContain("html[data-ide-theme='light'] {");
    expect(css, 'color-scheme 两档随表（原生滚动条/表单配色跟档）').toContain('color-scheme: dark;');
    expect(css, 'color-scheme 亮色档').toContain('color-scheme: light;');
    expect(css, '暗色 chrome 值＝迁移前 ide.css 现读值').toContain('--vv-bg-chrome: #181818;');
    expect(css, '亮色 chrome 值＝迁移前 ide.css 现读值').toContain('--vv-bg-chrome: #f8f8f8;');
    for (const legacy of Object.keys(LEGACY_ALIASES)) {
      expect(css, `别名层缺 ${legacy}（ide.css/存量内联消费落空＝样式哑火）`).toContain(`${legacy}: var(`);
    }
    expect(css, '--ide-error 别名指向新 token').toContain('--ide-error: var(--vv-error);');
  });
  it('② Monaco 与壳同源：theme 颜色＝令牌值（一处定义两处消费）', () => {
    const dark = monacoThemeData('dark');
    const light = monacoThemeData('light');
    expect(dark.base).toBe('vs-dark');
    expect(light.base).toBe('vs');
    expect(dark.colors['editor.background'], 'Monaco 底色与壳 --vv-bg-editor 同源').toBe(THEME_TOKENS['--vv-bg-editor'].dark);
    expect(light.colors['editor.background'], '亮档同源').toBe(THEME_TOKENS['--vv-bg-editor'].light);
    expect(dark.colors['editor.foreground']).toBe(THEME_TOKENS['--vv-fg-editor'].dark);
    expect(dark.colors['editorLineNumber.foreground']).toBe(THEME_TOKENS['--vv-fg-linenum'].dark);
    expect(dark.colors['editorLineNumber.activeForeground']).toBe(THEME_TOKENS['--vv-fg-editor'].dark);
    expect(dark.colors['editor.selectionBackground']).toBe(THEME_TOKENS['--vv-editor-selection'].dark);
    expect(light.colors['editor.selectionBackground']).toBe(THEME_TOKENS['--vv-editor-selection'].light);
    expect(dark.rules.map((r) => r.token), '语法四型在册').toEqual(['comment', 'keyword', 'number', 'string']);
  });
  it('③ 值纪律：两档实值＝迁移前现读值（搬家 ⛔ 改设计）', () => {
    // R667td：light 错误色后来为 AA 对比度改 #c42b1c（on #f8f8f8 5.33:1）；
    // 「值纪律」的历史基线随之更新，⛔ 再回 #e51400（4.46 不达标）。
    expect(THEME_TOKENS['--vv-error']).toEqual({ dark: '#f14c4c', light: '#c42b1c' });
    expect(THEME_TOKENS['--vv-warning']).toEqual({ dark: '#cca700', light: '#bf8803' });
    expect(THEME_TOKENS['--vv-accent']).toEqual({ dark: '#0078d4', light: '#005fb8' });
    expect(THEME_TOKENS['--vv-link']).toEqual({ dark: '#4daafc', light: '#005fb8' });
    expect(THEME_TOKENS['--vv-bg-list-active']).toEqual({ dark: '#04395e', light: '#cfe4fb' });
    expect(THEME_TOKENS['--vv-fg-linenum']).toEqual({ dark: '#6e7681', light: '#6e7681' });
  });
  it('④ 装载链：main.tsx 渲染前同步注入・先行脚本链原样（⛔ 白闪）', () => {
    const mainTsx = read('src/app/main.tsx');
    expect(mainTsx, '令牌层装载调用在场').toContain('installThemeTokens();');
    expect(mainTsx.indexOf('installThemeTokens();'), '注入早于 createRoot（同步顶层——⛔ 等 bootLocale 再挂）')
      .toBeLessThan(mainTsx.indexOf('createRoot('));
    const appHtml = read('app.html');
    expect(appHtml, '先行脚本读同一颗档位键').toContain("localStorage.getItem('vvh.ide.theme')");
    expect(appHtml, '先行脚本挂同一颗属性（data-ide-theme——registry 覆写面咬它）').toContain('dataset.ideTheme');
  });
});

/** UI 拉齐批 B5b：空编辑区引导层（VS Code watermark 形——全关后不白茫茫，四颗按钮全真接）。 */
describe('UI 拉齐批 B5b：空编辑区引导层', () => {
  const shell = read('src/app/IdeShell.tsx');
  it('显隐真源＝真的没有面板（AI 独占＝正文，⛔ 再盖引导层）＋锚＋条件渲染', () => {
    expect(shell, '布局档 editorEmpty（AI 唯一＝按正文铺满，⛔ 当右坞）')
      .toContain('const editorEmpty = !!api && api.panels.every((p) => p.id === AI_PANEL_ID);');
    expect(shell).toContain('data-workbench-editor-empty');
    expect(shell, '引导层只在 api.panels.length===0 时挂（R1040：AI 独占时不盖脸）').toContain('{api?.panels.length === 0 && (');
  });
  it('四颗按钮全真接 ctx 主人（⛔ 装饰文字——每颗都点得出真动作）', () => {
    expect(shell, '转到文件→文件快开').toContain("onClick={() => openPalette('files')}");
    expect(shell, '命令面板→命令模').toContain("onClick={() => openPalette('commands')}");
    expect(shell, '转到行→B1 同一颗主人').toContain('onClick={() => ctxRef.current.gotoLine()}');
    expect(shell, '重开已关→B4a 同一颗主人').toContain('onClick={() => ctxRef.current.reopenClosedEditor()}');
    expect(shell.match(/ide-editor-empty-key/g), '键帽 chip 恰四颗（Ctrl+P／Ctrl+Shift+P／Ctrl+G／Ctrl+Shift+T）').toHaveLength(4);
  });
  it('样式：绝对定位盖空区・容器不吃指针（⛔ 挡住 dockview）・按钮放行＋键帽 chip', () => {
    const css = read('src/app/ide.css');
    const wrap = css.match(/\.ide-editor-empty \{[^}]*\}/)?.[0] ?? '';
    expect(wrap, '容器块在场').not.toBe('');
    expect(wrap, '绝对定位满格').toContain('position: absolute;');
    expect(wrap, '引导层⛔ 盖住 AI 右坞').toContain('var(--ide-ai-w, 0px)');
    expect(wrap, '容器不吃指针（⛔ 空层拦路）').toContain('pointer-events: none;');
    const row = css.match(/\.ide-editor-empty-row \{[^}]*\}/)?.[0] ?? '';
    expect(row, '按钮块在场').not.toBe('');
    expect(row, '按钮放行指针').toContain('pointer-events: auto;');
    expect(css, '键帽 chip 块在场').toContain('.ide-editor-empty-key {');
  });
});

/** UI 拉齐批 B5c：窗口标题跟活动格（VS Code「● name - 工程名」）——真源订阅＋拼形纯函数。 */
describe('UI 拉齐批 B5c：窗口标题跟活动格', () => {
  const shell = read('src/app/IdeShell.tsx');
  const tb = read('src/app/TitleBar.tsx');
  it('formatWindowTitle 纯函数：无活动格＝只念工程名；有格＝name - 工程；脏＝● 前缀', () => {
    expect(formatWindowTitle(null, false, 'proj')).toBe('proj');
    expect(formatWindowTitle('top.v', false, 'proj')).toBe('top.v - proj');
    expect(formatWindowTitle('top.v', true, 'proj')).toBe('● top.v - proj');
    expect(formatWindowTitle('', true, 'proj')).toBe('proj');   // 空名按无格（⛔ 画出「●  - proj」）
  });
  it('真源＝渲染期现读 api.activePanel.title（⛔ 第二颗 state）；脏点认 ● 前缀契约', () => {
    expect(shell, '标题现读（⛔ state 存标题文本）').toContain('const activeRawTitle = api?.activePanel?.title ?? null;');
    expect(shell, '脏点认 syncDirtyTitle 的 ● 前缀（⛔ 再造脏判据）').toContain("const activeDirty = !!activeRawTitle?.startsWith('● ');");
    expect(shell, '剥前缀还原干净名').toContain("const activeTitle = activeRawTitle?.replace(/^● /, '') ?? null;");
  });
  it('刷新拍＝活动格切换＋活动格 onDidTitleChange 两路（rewire 跟随订阅）', () => {
    expect(shell, '活动格自己的标题变化订阅（SourcePanel setTitle 走这颗）').toContain('p?.api.onDidTitleChange(bump)');
    expect(shell, '跟随订阅随活动格重挂').toContain('rewire(e.panel); bump();');
    expect(shell, '卸载摘两路监听（⛔ 泄漏）').toContain('titleSub?.dispose(); ev.dispose();');
  });
  it('TitleBar 中线＝formatWindowTitle 同一颗（⛔ 第二份拼形）', () => {
    expect(tb).toContain('formatWindowTitle(activeTitle, activeDirty, rootPath ? projectBasename(rootPath) : \'Verilog Visualizer\')');
    expect(tb, '拼形纯函数上提（单测直跑面）').toContain('export function formatWindowTitle(');
  });
});

/** UI 拉齐批 B8b：底面板最大化/关闭钮（VS Code 面板头 chevron/x）——壳主＋面板头两钮。 */
describe('UI 拉齐批 B8b：底面板最大化/关闭钮', () => {
  const shell = read('src/app/IdeShell.tsx');
  const bp = stripComments(read('src/app/BottomPanel.tsx'));
  it('壳主：最大化＝吃满 PANEL_MAX、还原＝回到拖过的高（ref 记高⛔ state 第二颗）', () => {
    expect(shell, '最大化＝PANEL_MAX（夹紧域同一颗主人）').toContain('setPanelHeight(PANEL_MAX);');
    expect(shell, '还原前记高').toContain('panelPreMax.current = panelHeight;');
    expect(shell, '还原走 clampPanel（⛔ 徒手回写）').toContain('setPanelHeight(clampPanel(panelPreMax.current > 0 ? panelPreMax.current : 200));');
    expect(shell, '面板最大化态在壳').toContain('const [panelMaximized, setPanelMaximized] = useState(false);');
  });
  it('面板头两钮：锚＋图标分流＋aria＋父件给回调才画（⛔ 空枪装饰钮）', () => {
    expect(bp).toContain('data-workbench-panel-maximize');
    expect(bp).toContain('data-workbench-panel-close');
    expect(bp, '图标随最大化态分流').toContain("maximized ? 'codicon codicon-chevron-down' : 'codicon codicon-chevron-up'");
    expect(bp, '最大化钮条件渲染').toContain('{onMaximize && (');
    expect(bp, '关闭钮条件渲染').toContain('{onClose && (');
    expect(bp, '关闭钮 aria').toContain("aria-label={t('关闭面板')}");
  });
  it('关闭＝setPanelOpen(false)（与活动栏/菜单/Ctrl+J 同一颗 panelOpen——⛔ 第二套开合）', () => {
    expect(shell).toContain('onClose={() => setPanelOpen(false)} />');
  });
});

/** UI 拉齐批 B8c：齿轮「管理」菜单（VS Code 活动栏 Manage 形——设置从单动作钮升成菜单主入口）。 */
describe('UI 拉齐批 B8c：齿轮「管理」菜单', () => {
  const shell = read('src/app/IdeShell.tsx');
  it('齿轮钮＝开菜单（⛔ 直连设置单动作）；锚/aria/开合态在壳', () => {
    expect(shell, '齿轮锚').toContain('data-workbench-open-gear');
    expect(shell, '开合态在壳（⛔ 第二颗 state 记内容）').toContain('useState<{ x: number; y: number } | null>(null);');
    expect(shell, '点击＝取位开合（再点同钮收——VS Code 同款）').toContain('setGearMenu(gearMenu ? null : { x: r.left, y: r.top });');
    expect(shell, '菜单开着＝钮高亮').toContain("gearMenu ? ' ide-ab-active' : ''");
  });
  it('三颗真项全走 ctx 主人（⛔ 空枪装饰项）＋菜单皮复用 ContextMenu（⛔ 重造菜单皮）', () => {
    expect(shell, '设置项').toContain("{ id: 'gear-settings', label: t('设置'), action: () => ctxRef.current.openSettings() }");
    // F12／U11：快捷键项＝开**同一扇**设置壳并预选第九族（⛔ 再开一扇窗・⛔ 第二副快捷键脸）；
    //  命令面那颗 workbench.openKeyboardShortcuts 仍走开格形（VS Code 双入口同件）。
    expect(shell, '快捷键项走 ctx 主人＋预选族').toContain("{ id: 'gear-keybindings', label: t('键盘快捷键'), action: () => ctxRef.current.openSettings('keybindings') }");
    expect(shell, '命令面板项').toContain("{ id: 'gear-palette', label: t('命令面板'), action: () => ctxRef.current.openPalette('commands') }");
    expect(shell, '转到文件项').toContain("{ id: 'gear-files', label: t('转到文件'), action: () => ctxRef.current.openPalette('files') }");
    expect(shell, 'ContextMenu 复用（四处先例——⛔ 重造菜单皮）').toContain("import ContextMenu, { type ContextMenuItem } from '../components/ContextMenu'");
    expect(shell, '菜单身份锚').toContain('menuId="ide-gear-menu"');
    expect(shell, 'onClose 收枪').toContain('onClose={() => setGearMenu(null)}');
  });
});

/** UI 拉齐批 B79：编辑器粘贴整面接管——真机取证〔diag⑤〕：wv2 的 clipboard-read 是 **prompt
 *  悬挂态**（Tauri 侧没有 PermissionRequested 应答者＝Monaco readText 永不结算）＋
 *  execCommand('paste')=false ⇒ Monaco 内建 Ctrl+V 静默什么都不粘（复制 writeText granted＝
 *  能出不能进的半面病）。接管＝**host capture keydown**（⛔ addCommand 抢键：内建 paste 的
 *  keybinding 先注册先服务压不住——T3 真机取证）→ bridgeClipboardReadText（t3 原生臂
 *  无权限病）＋executeEdits 一次插入（一次 undo 单位＋绕开 IME commit 链的大文本逐字符慢）。
 *  非桌面壳 ⛔ 接管（浏览器/扩展宿主的剪贴板链是通的）。 */
describe('UI 拉齐批 B79：编辑器粘贴接管（wv2 readText 悬挂 ⇒ 桌面壳走桥读＋executeEdits）', () => {
  const shell = read('src/app/IdeShell.tsx');
  it('接管注册：isDesktopShell 闸＋**host capture keydown**（⛔ addCommand 抢键——内建 paste 的 keybinding 先注册先服务压不住，T3 真机取证）＋cleanup 摘', () => {
    expect(shell, '桌面闸在场（非桌面 ⛔ 接管——原链在浏览器是通的）').toContain('if (isDesktopShell()) {');
    expect(shell, 'capture 键监听挂编辑器 host').toContain("host.addEventListener('keydown', onPasteKey, true);");
    expect(shell, '拆卸臂记账').toContain("pasteKeyOff = () => host.removeEventListener('keydown', onPasteKey, true);");
    expect(shell, 'cleanup 摘监听').toContain('pasteKeyOff?.();');
    const pasteBlock = shell.slice(shell.indexOf('const onPasteKey'), shell.indexOf('const onPasteKey') + 900);
    expect(pasteBlock, 'Ctrl/Cmd 判据').toContain('if (!(e.ctrlKey || e.metaKey) || e.altKey) return;');
    expect(pasteBlock, 'v/V 键判据（Shift 同吃——粘贴只有纯文本一条链）').toContain("if (e.key !== 'v' && e.key !== 'V') return;");
    expect(pasteBlock, '拦下内建（preventDefault＋stopPropagation）').toContain('e.stopPropagation();');
    expect(shell, '⛔ addCommand 抢键回潮（压不住内建 paste——真机取证）').not.toContain('monaco.KeyCode.KeyV');
  });
  it('粘贴臂：桥读（⛔ readText——prompt 悬挂）＋executeEdits 一次插入＋undo 一站', () => {
    expect(shell, '桥 import 在案').toContain('bridgeClipboardReadText,');
    expect(shell, '桥读剪贴板').toContain('const r = await bridgeClipboardReadText();');
    expect(shell, '空剪贴板 no-op（⛔ 报错脸——没东西可粘不是错）').toContain('if (!r.text) return;');
    expect(shell, '一次插入（选区替换＝VS Code 粘贴语义）').toContain("edCreated.executeEdits('vvh-paste', [{ range: sel, text: r.text, forceMoveMarkers: true }]);");
    expect(shell, 'undo 一站（⛔ 逐字符碎站）').toContain('edCreated.pushUndoStop();');
  });
  it('拒单诚实脸＋en 键', () => {
    expect(shell).toContain("showNotice(t('没能读出剪贴板：{msg}', { msg: errorText(err) }), { severity: 'error' })");
    expect(read('src/i18n/en.ts')).toContain("'没能读出剪贴板：{msg}'");
  });
});

/** UI 拉齐批 B78：model 台账——干净关 tab 重开 Ctrl+Z 还回得去（VS Code 语义：model 不随 tab
 *  销毁，undo 栈挂 model 上）。旧形 create(host,{value})＝owns model〔Monaco 源码 _ownsModel→
 *  dispose 链〕，关格销 model＝undo 随毁。判据：uri 按 path 命名＋getModel 命中复用＋内容≠盘版
 *  跟盘校正＋create 传 model（⛔ value/language）＋换根整清。 */
describe('UI 拉齐批 B78：model 台账（关 tab ⛔ 销 undo——干净关重开 Ctrl+Z 回得去）', () => {
  const shell = read('src/app/IdeShell.tsx');
  it('建格：uri 按 path 命名＋getModel 命中复用／未命中 createModel 带 uri', () => {
    expect(shell, 'uri 按 path 命名').toContain('const uri = monaco.Uri.file(path);');
    expect(shell, '先查台账').toContain('monaco.editor.getModel(uri)');
    expect(shell, '未命中＝createModel 带 uri（⛔ create(host,{value}) 内部建——owns model 关格即销）')
      .toContain('monaco.editor.createModel(body, langOf(path), uri)');
  });
  it('命中但内容≠盘版＝setValue 跟盘（关期间外部改盘／脏关弃 buffer——undo 重置＝弃语义正解）', () => {
    expect(shell).toContain('if (textModel.getValue() !== body) textModel.setValue(body);');
  });
  it('create 传 model（owns=false ⇒ 关格 ed.dispose() ⛔ 连带销）；⛔ 再传 value/language', () => {
    const createBlock = shell.slice(shell.indexOf('monaco.editor.createModel(body'), shell.indexOf('monaco.editor.createModel(body') + 600);
    expect(createBlock, 'create 收 model').toContain('monaco.editor.create(host, {\n        model: textModel,');
    expect(createBlock, '⛔ 再传 value（撞 model 主权）').not.toContain('value: body');
    expect(createBlock, '⛔ 再传 language（model 自带）').not.toContain('language: langOf(path)');
  });
  it('换根整清：applyRootSwap 点名 dispose 全部 model（旧根死内容 ⛔ 被同 rel 新格命中复用）', () => {
    const swapBlock = shell.slice(shell.indexOf('invalidateSymbolIndex();'), shell.indexOf('invalidateSymbolIndex();') + 900);
    expect(swapBlock, '换根清台账在场').toContain('for (const mm of m.editor.getModels()) mm.dispose();');
    expect(swapBlock, '走 loadMonaco 既载（⛔ 第二份装载）').toContain('void loadMonaco().then((m) => {');
  });

  // 解耦批：readDisk 域分流归位主人——真值表（主人谓词）+ 壳侧私有正则清零反钉
  it('domain-bridge 域界：主人谓词真值表 + 壳里 ⛔ 不带私有正则（四份散抄收编）', () => {
    expect(isDomainBridgePath('top.v'), '.v 编译域').toBe(true);
    expect(isDomainBridgePath('ctrl.sv'), '.sv 编译域').toBe(true);
    expect(isDomainBridgePath('defs.vh'), '.vh 编译域').toBe(true);
    expect(isDomainBridgePath('circuit.djs'), '.djs 沙盒域').toBe(true);
    expect(isDomainBridgePath('part.gate'), '.gate 旧版部件（只读域，读腿仍走私域真源）').toBe(true);
    expect(isDomainBridgePath('D:\\proj\\win\\adder.v'), 'Windows 反斜杠口径同判（norm 正斜杠归一）').toBe(true);
    expect(isDomainBridgePath('Cargo.toml'), '域外文本不抢道').toBe(false);
    expect(isDomainBridgePath('notes.md'), '域外 md 走 readAnyText').toBe(false);
    expect(isDomainBridgePath('a.b.js'), '复合尾段不误判域').toBe(false);
    // 反钉：壳源码里那颗私有 `/\.(djs|gate)$/i` 必须清零（出现即收编失效/复发）
    expect(/djs\|gate/.test(shell), '壳内 ⛔ 私有分流正则（收编进 isDomainBridgePath）').toBe(false);
    // 正钉：分流腿现状=问主人一句
    expect(shell.includes('const domainFile = isDomainBridgePath(path)'), 'readDisk 走主人').toBe(true);
  });

  // 解耦刀2：桥层⛔ 反向依赖消费层——四接线钉＋一反钉（depgraph 实测 2 环的病根手术收口）
  it('boot 聚合器 hostDockBoot：桥层零反边・五颗全装・三窗全接线', () => {
    const boot = read('src/app/hostDockBoot.ts');
    const desk = stripComments(read('src/lib/host/desktop.ts'));
    // 反钉：desktop 可执行码⛔ 再 import/即装任何消费层（环病根防回潮）
    expect(desk.includes('installApprovalDock(') || desk.includes('installStatusDock(') || desk.includes('installNoticeIngress(') || desk.includes('installIdeOpenIngress(') || desk.includes(`from './approvalClient'`) || desk.includes(`from './statusDock'`) || desk.includes(`from '../../app/notice'`) || desk.includes(`from '../../app/ideOpenDock'`), 'desktop 反边 import/即装防回潮').toBe(false);
    // 五颗全装（纪律随迁⛔ 丢颗）
    for (const k of ['installApprovalDock();', 'installOcApprovalDock();', 'installStatusDock();', 'installNoticeIngress();', 'installIdeOpenIngress();']) {
      expect(stripComments(boot), `hostDockBoot 装 ${k}`).toContain(k);
    }
    // 三窗 main 显式接线（import＋调用各一次，缺一窗＝那窗审批浮卡死）
    for (const m of ['src/app/main.tsx', 'src/canvas/main.tsx', 'src/doc/main.tsx']) {
      const src = stripComments(read(m));
      expect(src.includes('hostDockBoot') && src.includes('installHostDocks()'), `${m} 接 boot 聚合器`).toBe(true);
    }
  });
});

/** R441／#205：sys.ctxSnapshot 交真相——工作台→宿主上下文上行通道（deskLocal・webview 三面推送）。
 *  修的谎：桌面工作台明明在场，宿主对 agent 永远答「什么都没有」（activeEditor/lastTextUri/
 *  visibleTabs 恒 null/[]）＝过期假话。修法＝上行通道：webview 侧 collect 现问（⛔ 快照——
 *  发话那一刻读）＋dockview 事件防抖推＋宿主进程级槽＋ctxSnapshot 三面折入；工作台缺席
 *  （boot 窗/重载窗/台架）＝旧诚实值照旧——null 也是真话的合法支，两面都是真话才叫交真相。 */
describe('R441／#205：工作台上下文上行（sys.ctxSnapshot 三面交真相・deskLocal・⛔ 进契约・⛔ 进扩展 dispatch）', () => {
  const proto441 = read('src-tauri/src/protocol.rs');
  const mcp441 = read('src-tauri/src/mcpserver.rs');
  const mcpTest441 = read('src-tauri/src/mcpserver.test.rs');
  const desktop441 = read('src/lib/host/desktop.ts');
  const report441 = stripComments(read('src/app/workbenchContextReport.ts'));
  const focus441 = stripComments(read('src/app/workbenchFocus.ts'));
  const shell441 = stripComments(read('src/app/IdeShell.tsx'));

  it('R441a Rust 面：rpc dispatch 臂＋进程级槽＋上行臂本体（形状闸⛔ 静默吞）＋trait 读面＋折入＋cargo 行为案', () => {
    expect(proto441, 'rpc dispatch 臂（deskLocal——gate_rpc 放行链：契约查无 ref 天然放行）').toContain('"reportWorkbenchContext" => crate::mcpserver::report_workbench_context_at(args),');
    expect(mcp441, '进程级槽（进程内唯一工作台——先例＝agent.rs CURRENT 那族）').toContain('static WORKBENCH_CTX:');
    expect(mcp441, '上行臂本体').toContain('pub(crate) fn report_workbench_context_at(args: Value) -> Result<Value, String> {');
    expect(mcp441, '读面（槽的取那半——臂存这半取）').toContain('pub(crate) fn workbench_ctx() -> Option<Value> {');
    // 形状闸：歪推送带码拒单（⛔ 静默吞——吞了＝宿主持旧上下文答「现场是什么」，比缺数据更坏）。
    // ⚠ 拒单字面钉的是 `errf("BAD_ARGS"` 而⛔ 是成品 `[API_BAD_ARGS]`：errf 本体（protocol.rs）
    // 会在运行期补 `[API_…]` 前缀——臂内手打成品前缀＝双前缀（mcpserver.rs 旧调用 L1771 那族的已知病）。
    const arm441 = mcp441.slice(mcp441.indexOf('fn report_workbench_context_at'), mcp441.indexOf('fn report_workbench_context_at') + 2600);
    expect(arm441, '三面形状闸带码拒单（errf 交码——成品前缀运行期补）').toContain('errf("BAD_ARGS"');
    expect(arm441, '清槽支（Value::Null＝工作台离场——boot 窗/重载窗/关最后一格）').toContain('Value::Null');
    // trait 读面：默认 None（台架照实缺席）＋TauriHost 覆写读全局
    expect(mcp441, 'trait 默认＝None（台架 ⛔ 有工作台）').toMatch(/fn workbench_ctx\(&self\) -> Option<Value> \{\s*None\s*\}/);
    expect(mcp441, 'TauriHost 覆写读全局').toMatch(/fn workbench_ctx\(&self\) -> Option<Value> \{\s*workbench_ctx\(\)\s*\}/);
    // 折入：ctxSnapshot 三面吃宿主读面（⛔ 硬编码 null/[] 那族回来）
    expect(mcp441, '折入签名（宿主读面进参——FakeHost 槽/TauriHost 全局同一颗 trait 面）')
      .toContain('fn sys_ctx_snapshot_json(root: &Path, current_doc: Option<String>, ctx: Option<Value>) -> Value {');
    expect(mcp441, '工具卡改口（上行通道在册——旧「恒 null」自述退役）').toContain('reportWorkbenchContext 通道');
    // cargo 行为案在场（读面折入＋上行臂校验/存/清两案）
    expect(mcpTest441, '读面行为案').toContain('fn sys_ctx_snapshot_reflects_pushed_workbench_context()');
    expect(mcpTest441, '上行臂行为案').toContain('fn report_workbench_context_arm_validates_stores_and_clears()');
  });

  it('R441b 前端面：桥（rpc 调用住 desktop.ts——前端调用表尺的第三源）＋collect/reporter 模块＋workbenchFocus by-id 读面＋IdeShell 接线', () => {
    expect(desktop441, 'payload 面（命名 interface——泛型实参⛔ 带分号，先例＝SourceBody）').toContain('export interface WorkbenchCtxReport {');
    expect(desktop441, '桥面（fire-and-forget——上行失败静默，下一拍 dockview 事件照补）').toContain('export function bridgeReportWorkbenchContext(ctx: WorkbenchCtxReport | null): void {');
    expect(desktop441, 'rpc 调用（vscodeShell「前端调用表」尺的抽取面）').toContain("rpc('reportWorkbenchContext', ctx)");
    // 新模块：collect 纯函数＋reporter 防抖工厂＋doc kind 镜像字面
    expect(report441, 'collect 纯函数（三面现问）').toContain('export function collectWorkbenchContext(api: DockviewApi): WorkbenchCtxReport {');
    expect(report441, 'reporter 工厂（push 注入＝node 环境可测；默认真桥）')
      .toContain('export function createWorkbenchReporter(api: DockviewApi, push: (ctx: WorkbenchCtxReport | null) => void = bridgeReportWorkbenchContext): WorkbenchReporter {');
    expect(report441, 'doc 格 kind＝扩展壳 custom editor 镜像（DOC_VIEW_TYPE 同串）').toContain("'custom:verilogViz.doc'");
    expect(report441, '粘滞文本面＝workbenchFocus 现问（⛔ 第二颗粘性台账）').toContain('currentFocus()?.path ?? null');
    // workbenchFocus 新读面：按面板 id 现问（activeEditor 面的数据源——键＝面板 id ⛔ path）
    expect(focus441, 'by-id 现问导出').toContain('export function sourceEditorById(id: string): SourceEditorEntry | null {');
    // IdeShell 接线：[api] effect——四条事件腿＋起手推＋卸载 stop
    expect(shell441, 'reporter 接线').toContain('const reporter = createWorkbenchReporter(api);');
    expect(shell441, '活动格腿').toContain('api.onDidActivePanelChange(() => reporter.fire()),');
    expect(shell441, '加格腿').toContain('api.onDidAddPanel(() => reporter.fire()),');
    expect(shell441, '关格腿').toContain('api.onDidRemovePanel(() => reporter.fire()),');
    expect(shell441, '布局腿').toContain('api.onDidLayoutChange(() => reporter.fire()),');
    expect(shell441, '起手推（onReady 后现场已在）').toContain('reporter.fire();');
    expect(shell441, '卸载＝stop（取消挂起＋推清槽——旧上下文留宿主＝过期假话）').toContain('reporter.stop();');
    expect((shell441.match(/wbFireRef\.current\?\.\(\);/g) || []).length, '四点补拍（openCanvas existing 支/openDoc existing 支/help existing 支/改名 sweep——updateParameters/setTitle ⛅ dockview 事件）').toBe(4);
  });

  it('R441c 登记三处＋⛔ 进契约＋⛔ 进扩展 dispatch＋假宿主应答臂＋名册改口', () => {
    expect(deskRoster('reportWorkbenchContext'), '两份 DESK_LOCAL_RPC 逐字相同・这批那颗都在（⛔ 钉尾巴字面，见 deskRoster 头注）').toBe(true);
    expect(deskHostRoster('reportWorkbenchContext'), '假宿主名册在册（按名问，⛔ 钉尾巴）').toBe(true);
    expect(read('tests/_deskhost.cjs'), '假宿主应答臂（形状替身）在').toContain("if (m.method === 'reportWorkbenchContext')");
    expect(read('shared/apiRequired.json'), 'deskLocal＝⛔ 进契约（agent 面有这颗＝R170 反尺）').not.toContain('reportWorkbenchContext');
    expect(read('extension/src/dispatch.ts'), '⛔ 进扩展壳 dispatch（扩展壳 truths 走 vscode API，桌面工作台独有通道）').not.toContain('reportWorkbenchContext');
    expect(read('shared/desktopReplyFaces.json'), 'ctxSnapshot note 改口（上行通道在册——旧「恒 null」注退役）').toContain('reportWorkbenchContext');
  });
});

/** 批次 C1／R442·#207：searchInProject 验证腿——「登记≠被跑过」那一族的收口。
 *  病：dispatch 名册里有这颗（批次 C1 落地），假宿主 DESK 名册⛔ 它（活闸环境没人应答）、
 *  80 颗活闸 0 命中、tests/unit 也没钉回包形状——R415 给 readAnyText 补腿时抓到同一族，
 *  这颗照旧漏网。修法＝照 readAnyText 那格补假宿主臂（跳目录集／帽／键集三件照真宿主）
 *  ＋活闸点一次并钉「那一发真到宿主边界＋回包有人读」。真宿主本体（search.rs）有 cargo
 *  十四案钉死——假宿主臂是**形状替身**：glob 语义（include/exclude）与 scan/bytes 两颗
 *  预算帽的真值归 cargo，⛔ 在 mock 里二写（#167e 那一族）。 */
describe('批次 C1／R442／#207：searchInProject 验证腿（假宿主臂＋r442 活闸——登记≠被跑过）', () => {
  const host442 = read('tests/_deskhost.cjs');
  const search442 = read('src-tauri/src/search.rs');

  it('R442a 假宿主臂：应答臂＋名册在册＋跳目录集／帽／键集三件照真宿主（glob 语义⛔ 二写——真值归 cargo）', () => {
    expect(host442, '假宿主应答臂（形状替身）在').toContain("if (m.method === 'searchInProject')");
    expect(deskHostRoster('searchInProject'), '假宿主名册在册（按名问，⛔ 钉尾巴）').toBe(true);
    expect(deskRoster('searchInProject'), '两份 DESK_LOCAL_RPC 逐字相同・这颗在两份里').toBe(true);
    // 跳目录集：readAnyText 臂与 searchInProject 臂**同一副**（点开头 ∪ 那三颗名字）——
    // 两臂各抄一次 ⇒ 那把尺在假宿主里恰出现两次（少一次＝这颗臂漏抄、多一次＝第三份说明书）。
    expect((host442.match(/\['node_modules', 'dist', 'target'\]\.includes/g) || []).length,
      '跳目录集那把尺在假宿主恰两副（readAnyText 臂＋searchInProject 臂）').toBe(2);
    // 帽五颗照真宿主同值（match/file/单行/行文本/查询——替身与真宿主分家＝活闸绿而真机红）。
    expect(host442, '命中帽 1000').toContain('MATCH_CAP = 1000');
    expect(host442, '含命中档数帽 200').toContain('FILE_CAP = 200');
    expect(host442, '单行范围帽 32').toContain('LINE_MATCHES_CAP = 32');
    expect(host442, '行文本帽 400').toContain('LINE_CHARS_CAP = 400');
    expect(host442, '查询长度帽 512').toContain('QUERY_MAX_CHARS = 512');
    // 键集照真宿主回包（⇔ desktop.ts 的 SearchReceipt——少一颗键＝回包有人读变成读半包）。
    expect(host442, '回包键 truncatedReason（点名哪颗帽——⛔ 只回一颗布尔）').toContain('truncatedReason: reason');
    expect(host442, '回包键 scannedFiles（开读语义——二进制照计入）').toContain('scannedFiles: scanned');
    // 真宿主那三件的正主在（替身是镜像，主人丢了镜像就成了唯一说明书）。
    expect(search442, '真宿主命中帽常量').toContain('pub const SEARCH_MATCH_CAP: usize = 1000;');
    expect(search442, '真宿主回包键集（json! 那发）').toContain('"truncatedReason": reason');
  });

  it('R442b 活闸腿在册：r442 点一次并钉「那一发真到宿主边界＋回包有人读」（run-all GATES 登记＋门面随涨）', () => {
    const gate442 = read('tests/r442-search-desk-gate.cjs');
    expect(gate442, '活闸在场').toContain('searchInProject');
    expect(gate442, '判据读的是发出去的字节（calls 记账）').toContain('deskReadout');
    expect(gate442, '真到宿主边界那格').toContain("ok('[2]");
    expect(gate442, '回包有人读那格（总读数配对）').toContain("ok('[3]");
    expect(gate442, '命中帽活咬那格').toContain("ok('[9]");
    expect(read('tests/run-all.cjs'), 'run-all GATES 名册登记').toContain("'r442-search-desk-gate'");
  });
});

/**
 * R466／用户验收⑨⑩⑪⑫ 闸（交互四修）：注释双框／右键偏移／侧栏换位／Ctrl+F 串台。
 * 口径＝源钉（与全闸同族——真机脸归 r-gate 手册）：四颗病根的修法锚逐格钉住，
 * 回潮（旧形字面）就地红牌。改判 why 全部就地注。
 */
describe('R466：交互四修（⑨注释拖动关编辑・⑩菜单定位/翻转・⑪侧栏换位・⑫Ctrl+F pane 门控）', () => {
  const sb = stripComments(read('src/components/SandboxCanvas.tsx'));
  const cm = stripComments(read('src/components/ContextMenu.tsx'));
  const shell466 = stripComments(read('src/app/IdeShell.tsx'));
  const css466 = read('src/app/ide.css');
  const defs466 = read('src/app/commands/definitions.ts');
  const reg466 = read('src/app/commands/registry.ts');
  const en466 = read('src/i18n/en.ts');

  it('⑨ 注释编辑：拖动开始强制收编辑态（pan/滚轮/拖器件三路同吃一颗 closeNoteOnDrag）＋同一时刻只一个编辑实例', () => {
    // 同步镜像：大 effect 闭包读不到每拍变的 state——ref 镜像让关闭判定零陈旧。
    expect(sb, '编辑槽同步镜像（ref）').toContain('const noteEditRef = useRef<{ id: string; isNew: boolean } | null>(null);');
    expect(sb, '草稿同步镜像（ref）').toContain('noteDraftRef.current = noteDraft;');
    // 同步闸：ref 先清零再动 state——同拍「拖动关」与浏览器补发 blur 只提交一次（⛔ 双 commit 双入撤销栈）。
    const commitBody = sb.slice(sb.indexOf('const commitNote = useCallback'), sb.indexOf('const commitNoteRef = useRef'));
    expect(commitBody, '同步闸＝ref 先清零').toContain('noteEditRef.current = null;');
    expect(commitBody, '提交读 ref 槽（⛔ 读渲染快照）').toContain('const cur = noteEditRef.current;');
    // 关闭钩三路：pan 第一拍 / wheel（平移+缩放都改 paper 变换）/ 拖器件 onMove。
    expect(sb, 'pan 第一拍关编辑（双框正主——translate 不触发渲染）').toContain('closeNoteOnDrag();');
    expect(sb.match(/closeNoteOnDrag\(\);/g)?.length ?? 0, '三路关闭钩都在场（pan/wheel/拖器件）').toBeGreaterThanOrEqual(3);
    expect(sb, '关闭钩＝走 commitNoteRef（提交草稿，⛔ 丢字）').toContain('const closeNoteOnDrag = () => { commitNoteRef.current(); };');
    // 单实例：startNoteEdit 单槽顶掉 + ref 同步置位。
    const startBody = sb.slice(sb.indexOf('const startNoteEdit = useCallback'), sb.indexOf('const startNoteEditRef = useRef'));
    expect(startBody, '编辑单槽（再进＝顶掉旧槽）').toContain('noteEditRef.current = slot;');
    // wheel 钩在变换之前（先收编辑再 translate/scale——⛔ 收晚了 overlay 已经飘了）。
    const wheelBody = sb.slice(sb.indexOf('const onWheel = (e: WheelEvent)'), sb.indexOf('root.addEventListener(\'wheel\''));
    expect(wheelBody.indexOf('closeNoteOnDrag()'), 'wheel 钩先于缩放/平移分支').toBeGreaterThan(-1);
    expect(wheelBody.indexOf('closeNoteOnDrag()'), 'wheel 钩必须在 if (e.ctrlKey) 之前').toBeLessThan(wheelBody.indexOf('if (e.ctrlKey)'));
  });

  it('⑩ 菜单定位：包含块补偿（contain:layout 面板盒）＋右/下溢出翻转（VS Code 同款）＋自然高实测（估算帽退役）', () => {
    // 旧形红牌：按 280px 估宽的渲染期夹紧（面板嵌套时 x/y 是视口系、包含块是面板盒＝偏移正主）。
    expect(cm.includes('const MENU_W = 280;'), '估算宽夹紧回潮（⑩ 退役）').toBe(false);
    expect(cm.includes('const adjustedX'), '旧 adjustedX 渲染期夹紧回潮（⑩ 退役）').toBe(false);
    // 新形三件：挂载拍实测（useLayoutEffect）→ getBoundingClientRect 量包含块原点 → 换算落位。
    expect(cm, '挂载拍实测（layout effect 先于上屏，无跳闪）').toContain('useLayoutEffect(');
    expect(cm, '量包含块视口原点（渲染位−期望位）').toContain('const cbDx = r.left - x;');
    expect(cm, '包含块原点 y').toContain('const cbDy = r.top - y;');
    expect(cm, '布局尺寸量法（offsetWidth ⛔ 受 transform 污染的 rect）').toContain('el.offsetWidth');
    // 翻转：右溢出→翻到光标左侧；下溢出→翻到光标上方；翻完夹回视口。
    // R587 随动改口：翻转/夹紧本体搬进 `floatPlacement`（边界＝**包含块 ∩ 视口**）。那颗「按视口独判」的算式
    // 是本案真缺陷——桌面壳里包含块（`.ide-panel-host`，contain:layout）比视口窄一整列侧栏＋一整列坞格，
    // 视口判「装得下」而盒右缘 1600 已越 ⇒ 出界 190px＝面板凭空可滚（画布被卷走）＋被隔壁坞格盖住。
    expect(cm, '翻转/夹紧交给 floatPlacement（同一事实⛔ 两份账）').toContain('placeFloating(');
    expect(cm, '边界主人＝实测出来的那颗包含块').toContain('containingBlockSizeOf(');
    expect(cm.includes('const vy = (y + h <= H - 8)'), '「按视口独判」的旧算式必须退役（R587 立案证据）').toBe(false);
    // 落位换算：视口期望位 − 包含块原点（无 contain 祖先＝0＝普通 fixed 照旧）。
    expect(cm, '视口系→包含块系换算（原点仍吃实测 cbDx/cbDy，⛔ 换第二套坐标）').toContain('left: placed.left - cbDx, top: placed.top - cbDy');
    // 入场动画的 transform 会污染测量——量完放行。
    expect(cm, '测量期压掉入场动画').toContain("el.style.animation = 'none';");
    // 定位后的自动聚焦可能把菜单滚回内容原点；先把焦点移进已定位菜单，再带 preventScroll 放行。
    const geometry = cm.slice(cm.indexOf('useLayoutEffect(() => {'), cm.indexOf('}, [x, y]);') + '}, [x, y]);'.length);
    const focusGuard = geometry.indexOf('focused && el.contains(focused)');
    const preventScrollFocus = geometry.indexOf("?.focus({ preventScroll: true });");
    expect(focusGuard, '定位后先把焦点移进菜单（layout effect 内先聚焦再测量）').toBeGreaterThan(-1);
    expect(preventScrollFocus, '聚焦禁止滚动（⛔ 把已换算的 left 卷回面板内容原点）').toBeGreaterThan(focusGuard);
    expect(cm, '原自动聚焦/焦点还原链仍在（R587：这两臂一律带 preventScroll＝⛔ 让聚焦顺手把宿主滚一段）').toContain("(root.querySelector('input') ?? root.querySelector('button:not([disabled])'))?.focus({ preventScroll: true });");
    // 键盘面（a11yKeyboard 钉过的接线）随定位重写仍在。
    expect(cm, '菜单键盘链仍在（menuKeys 同吃）').toContain("document.addEventListener('keydown', onNav);");
  });

  it('⑬ 右键链路：非左键早退＋根捕获收右键＋菜单 portal 出滚动宿主＋焦点还回开前元素', () => {
    const linkDown = sb.slice(sb.indexOf("paper.on('link:pointerdown'"), sb.indexOf('let lastClickId'));
    const cellDown = sb.slice(sb.indexOf("paper.on('cell:pointerdown'"), sb.indexOf('const onGraphChange'));
    const leftGuard = 'if (evt.button !== 0) return;';
    expect(linkDown, '连线非左键不抢选择').toContain(leftGuard);
    expect(cellDown.indexOf(leftGuard), '器件非左键在起线/放大镜/选择之前早退').toBeGreaterThan(-1);
    expect(cellDown.indexOf(leftGuard), '早退必须先于端口磁吸').toBeLessThan(cellDown.indexOf('const magnet'));
    expect(cellDown.indexOf(leftGuard), '早退必须先于子模块展开').toBeLessThan(cellDown.indexOf('setInnerCell(cellView.model)'));
    expect(sb, '右键按下走根捕获（digitaljs btnface/tooltip stopprop 吞不掉）').toContain("root.addEventListener('mousedown', onPanDown, true);");
    expect(sb, '卸载按同一捕获相位摘监听').toContain("root.removeEventListener('mousedown', onPanDown, true);");
    const panDown = sb.slice(sb.indexOf('const onPanDown ='), sb.indexOf('const onPanMove ='));
    expect(panDown.indexOf('if (e.button !== 2) return;'), '根捕获只接右键').toBeLessThan(panDown.indexOf('panning = true'));
    expect(cm, '共享菜单从 react-dom 引入 portal').toContain("import { createPortal } from 'react-dom';");
    expect(cm, '菜单 portal 到 body（⛔ 留在 contain/overflow 宿主里被聚焦卷走）').toContain('return createPortal(');
    expect(cm, 'portal 容器是 document.body').toMatch(/document\.body\s*,/);
    expect(cm, '开前焦点在渲染拍先记账（autoFocus 之前）').toContain('const restoreFocusRef = useRef<HTMLElement | null>(');
    expect(cm, '焦点还原读开前快照').toContain('const prev = restoreFocusRef.current;');
    expect(cm, '旧形⛔ 在 layout 聚焦之后才读 activeElement').not.toContain('const prev = document.activeElement as HTMLElement | null;');
  });

  it('⑪ 侧栏换位：SIDE_LOC_KEY 档＋ide-body-right 翻转＋拖拽换手随位＋命令在册＋css 规则在场', () => {
    // 档位（VS Code workbench.sidePanel.location 同款）。
    expect(shell466, '记忆键在册').toContain("const SIDE_LOC_KEY = 'vvh.wb.sidePanelLocation';");
    expect(shell466, '读档铺初值（读不出＝左）').toContain("localStorage.getItem(SIDE_LOC_KEY) === 'right'");
    expect(shell466, '换位落盘（UI 临时态档）').toContain("localStorage.setItem(SIDE_LOC_KEY, sideRight ? 'right' : 'left');");
    expect(shell466, '换位主人（命令/活动栏同吃一颗）').toContain('const toggleSideLocation = () => setSideRight((v) => !v);');
    // 应用面：.ide-body 换类＋数据锚（活闸/真机按它认位）。
    expect(shell466, 'ide-body 换类＋位置数据锚').toContain("data-side-location={sideRight ? 'right' : 'left'}");
    // 拖拽换手随位（旧钉已在 ⑤ 原地改判——这里钉右位臂在场）。
    expect(shell466, '右位拖拽换算（光标左移＝加宽）').toContain('st.startX - e.clientX');
    // 命令表：id 在册＋勾态吃 ctx.sideRight＋主人走 toggleSideLocation。
    expect(defs466, '命令在册').toContain("id: 'view.sidePanelLocation'");
    expect(defs466, '勾态判据').toContain('isChecked: (ctx) => !!ctx.sideRight');
    expect(defs466, 'run 走可选主人').toContain('ctx.toggleSideLocation?.()');
    expect(reg466, 'ctx 读数在型（可选——commandRegistry 假 ctx 不必补）').toContain('sideRight?: boolean;');
    expect(reg466, 'ctx 主人在型').toContain('toggleSideLocation?(): void;');
    // css：翻转本体＋描边/手柄换边。
    expect(css466, 'body 翻转（活动栏跟侧栏走）').toContain('.ide-body.ide-body-right { flex-direction: row-reverse; }');
    expect(css466, '手柄换到侧栏左缘').toContain('.ide-body-right .ide-side-resizer { right: auto; left: -2px; }');
    // en 新键（i18n 完备性闸同源）。
    expect(en466, 'en 键在场').toContain("'侧栏位置：切换左/右'");
  });

  it('⑫ Ctrl+F 串台：判定件门控（paneAllowed）＋本格自管源（单例注册制退役）', () => {
    // 门控：Ctrl+F 臂真吃 isCanvasFindKey（⛔ 组件里再写 if）；pane 信号＝活动格＋落点代理。
    expect(sb, '判定件在引').toContain('isCanvasFindKey');
    expect(sb, 'Ctrl+F 臂过门（本格不在台⛔ 接枪）').toContain('isCanvasFindKey({ key: e.key, ctrlKey: e.ctrlKey, metaKey: e.metaKey, shiftKey: e.shiftKey, targetTag: target?.tagName ?? null }, paneAllowed)');
    expect(sb, 'pane 探针落点记账（pointerdown 捕获）').toContain("document.addEventListener('pointerdown', onPaneProbe, true)");
    expect(sb, 'pane 探针焦点记账（focusin——键盘切格也跟）').toContain("document.addEventListener('focusin', onPaneProbe, true)");
    expect(sb, '探针判定＝本格根包含落点').toContain('paneHereRef.current = paneRootRef.current.contains(t)');
    // 本格自管源：弹窗就近吃本格 paper（⛔ 全局单例——最后注册者赢＝跨格搜错 paper）。
    expect(sb, '本格源在册（ref 自管）').toContain('const partSourceRef = useRef<PartSearchSource | null>(null);');
    expect(sb, '弹窗就近吃本格源').toContain('getSource={() => partSourceRef.current}');
    expect(sb, '卸载同源清空（identity 纪律）').toContain('partSourceRef.current = null;');
    // 旧形红牌：单例注册/读台在沙盒侧回潮。
    expect(sb.includes('partSearchRegistry'), 'partSearchRegistry 回潮进沙盒（覆盖制串台正主）').toBe(false);
  });
});

describe('R466·B：底面板/侧栏四件套（②设置 VS Code 形・③输出数据源・④大纲图标・⑦缩进/引导线・⑧全量列示）', () => {
  const shellB = stripComments(read('src/app/IdeShell.tsx'));
  const treeB = stripComments(read('src/app/UnifiedTree.tsx'));
  const bpB = stripComments(read('src/app/BottomPanel.tsx'));
  const swB = stripComments(read('src/app/SettingsWorkbench.tsx'));
  const cssB = read('src/app/ide.css');
  const enB = read('src/i18n/en.ts');
  const deskB = stripComments(read('src/lib/host/desktop.ts'));
  const uhcB = stripComments(read('src/canvas/useHostCompile.ts'));
  // ④ 的审计尺：@vscode/codicons 那份 css 是 glyph 名册的唯一真源（:before 规则＝这颗图标真存在）。
  const codiconCss = read('node_modules/@vscode/codicons/dist/codicon.css');
  const walkTs = (dir: string): string[] => {
    const out: string[] = [];
    for (const f of readdirSync(join(REPO, dir))) {
      const rel = `${dir}/${f}`;
      if (existsSync(join(REPO, rel, 'package.json'))) continue;   // 目录不递（本仓无此形，防御）
      try { if (readdirSync(join(REPO, rel)).length >= 0) { out.push(...walkTs(rel)); continue; } } catch { /* 是文件 */ }
      if (/\.(tsx|ts)$/.test(f)) out.push(rel);
    }
    return out;
  };

  it('⑧ 全量列示：资源管理器走 childrenOf 全量懒树且 explorer 档无域筛（.json/.md/域外照列）', () => {
    // 数据源：bridgeChildrenOf（全量不排除——宿主契约原话：listSources 的编译域界在这颗不适用）。
    expect(deskB, 'childrenOf 桥在册（全量懒树唯一数据源）').toContain("rpc<ChildrenList>('childrenOf'");
    expect(read('src/lib/host/desktop.ts'), '全量契约注在案（资源管理器＝文件树不是源码清单）').toContain('listSources 的编译域界在这颗');
    // explorer 档（tree-u）：IdeShell 挂它**不带 fileFilter**（src/doc 两档才各筛各的域）。
    const at = shellB.indexOf('key="tree-u"');
    expect(at, 'explorer 档挂载在壳').toBeGreaterThan(-1);
    const treeUBlock = shellB.slice(at, at + 420);
    expect(treeUBlock, 'explorer 档无 fileFilter（全量列示＝不屏蔽其他类型文件）').not.toContain('fileFilter');
    // 树侧判据：fileFilter 缺省＝全量；且只滤**文件**（目录恒显示——往下钻的路⛔ 断）。
    expect(treeB, 'fileFilter 缺省＝全量').toContain('fileFilter?: (rel: string) => boolean;');
    expect(treeB, '目录恒显示').toContain('for (const d of c.dirs) out.push');
    // 点击分流只认 .djs（域外文件照开——SourcePanel 域分流 readAnyText 接住，树侧⛔ 第二道闸）。
    expect(treeB, '点击分流只认 .djs（域外不拦）').toContain('if (isDocRel(rel)) onOpenDoc(rel);');
  });

  it('④ 大纲图标：大纲钮换真 glyph（codicon-symbol-outline 不在 0.0.46-24 名册＝空槽正主）＋全壳 codicon 名册审计', () => {
    // 正主钉：活动栏大纲钮＝codicon-list-tree（包里真有的 glyph——R455 起那颗钮一直渲染成空槽）。
    expect(shellB, '大纲钮换真 glyph').toContain('codicon codicon-list-tree');
    expect(shellB.includes('codicon-symbol-outline'), '死 glyph 回潮（名册里没有这颗＝按钮空白）').toBe(false);
    // 全壳审计：src/app+src/components 每一处**字面** codicon-XXX 都要在包 css 里有 ：before 规则
    // （模板串 codicon-${x} 拼形静不过这把尺——grep 不到完整名＝审计让路，钉字面用法）。
    const used = new Set<string>();
    for (const rel of walkTs('src/app').concat(walkTs('src/components'))) {
      for (const m of stripComments(read(rel)).matchAll(/codicon-([a-z0-9-]+)/g)) {
        if (!m[1].startsWith('modifier-')) used.add(m[1]);
      }
    }
    expect(used.size, '审计读到空＝下面每颗 has 断言全体恒真').toBeGreaterThan(10);
    const missing = [...used].filter((n) => !codiconCss.includes(`.codicon-${n}:before`));
    expect(missing, `名册外 glyph（渲染成空槽＝用户「看不到图标」）: ${missing.join(', ')}`).toEqual([]);
  });

  it('⑦ 缩进/引导线：叶行 twistie 占位＋每层一条引导线（VS Code explorer 形）＋indent 16 在场', () => {
    expect(treeB, 'indent 16（R455 K1 的钉不回潮）').toContain('indent={16}');
    expect(treeB, '叶行占位 chevron（文件图标与文件夹图标同列）').toContain('ide-chevron ide-chevron-leaf');
    expect(treeB, '引导线随层级渲染').toContain('className="ide-indent-guide"');
    expect(treeB, '引导线画在该层 16px 带中央（left=16*i+8）').toContain('left: 16 * i + 8');
    const nodeBlock = cssB.slice(cssB.indexOf('.ide-node {'), cssB.indexOf('.ide-node:hover'));
    expect(nodeBlock, '.ide-node 是引导线的定位基准').toContain('position: relative');
    expect(cssB, '引导线样式（绝对定位伪列＋⛔ 抢点击）').toContain('.ide-indent-guide {');
    expect(cssB, '占位 chevron＝隐藏但占位').toContain('.ide-chevron.ide-chevron-leaf { visibility: hidden; }');
  });

  it('③ 输出数据源：编译 tab 读宿主留档＋完成枪刷新＋单发补读（链路 pin 到 appendOutput 留档点）', () => {
    // 数据源与渲染（本面板的数据面——.vv/logs 留档是真源）。
    expect(bpB, '数据源＝bridgeCompileLogSnapshot').toContain('bridgeCompileLogSnapshot()');
    expect(bpB, 'log 内容渲染（pre 日志体锚在册）').toContain('data-workbench-panel-log');
    expect(bpB, '输出 tab 空脸照实说').toContain('还没有编译日志');
    // 完成枪：监听＋档时间戳判据＋单发补读（竞态保险——⛔ 轮询循环）。
    expect(bpB, '完成枪监听在册').toContain("window.addEventListener('vv-compile-done', onDone)");
    expect(bpB, '档时间戳判据 ref').toContain('archivedRef.current = s.archivedAt ?? null');
    expect(bpB, '单发补读（400ms 后，档没前进才补）').toContain('}, 400);');
    // 链路上半段（画布侧只 pin 调用点在案——本刀⛔ 碰 src/canvas；宿主落盘半段归 cargo 尺）。
    expect(uhcB, '编译收口向留档追加 yosys 日志（appendOutput 桌面实装落 .vv/logs/compile.log）').toContain('h.appendOutput(result.yosysLog)');
    expect(uhcB, '完成枪 dispatch 在案').toContain("new CustomEvent('vv-compile-done'");
  });

  it('② 设置 VS Code 形：SettingsWorkbench 编辑器形壳（左 TOC＋右既有面板摊平·children 组合）＋活闸 testid 一颗不动', () => {
    // 形壳分工：本壳只出形，面板整颗由 IdeShell 以 children 组合递入（⛔ 第二份设置真相——
    // tauriMirror ①-l 同一条反钉纪律；key=projectRoot 换代重挂语义留在 IdeShell 原地）。
    expect(swB, 'children 组合（面板整颗由调用方递入）').toContain('{children}');
    expect(swB, '左 TOC 吃 settingsGroups 名册（十族同一颗主人）').toContain('SETTINGS_GROUPS.map');
    expect(swB, '标签渲染期 t()（⛔ 模块级译名快照）').toContain('t(g.label)');
    expect(swB, 'window/editor 锚分流到两块副段').toContain("'set-window-open'");
    expect(swB, '滚动跟拍高亮当前族（onScrollCapture）').toContain('onScrollCapture');
    expect(swB, '设置编辑器内点击不外泄（stopPropagation 原语义）').toContain('data-workbench-settings-shell');
    // IdeShell：遮罩锚/点遮罩关闭原样；Workbench 包着 SettingsPanel（换代键原地）。
    expect(shellB, '壳挂 SettingsWorkbench（children 组合）').toContain('<SettingsWorkbench onClose={() => setSettingsOpen(false)}>');
    expect(shellB, '面板整颗照旧（key=projectRoot 换代重挂＝windowOpenMode ⑧ 钉的语义）').toContain('<SettingsPanel key={status?.projectRoot ?? \'none\'} onClose={() => setSettingsOpen(false)}');
    // F12／U11：那颗面板多收两颗＝预选族＋第九族主人组件（活的那副导航在面板里，壳 TOC 由 :has 让位）。
    //  children 组合与换代键一颗不动——动了＝getConfig 现读新根的链断掉（R466② 立壳的理由）。
    expect(shellB, '第九族＝调用点递主人组件（⛔ 让下一任去猜哪一侧画表）').toContain('initialFocus={settingsGroup} keybindingsFace={<KeybindingsView />}');
    expect(shellB, '遮罩锚在册').toContain('data-workbench-settings-overlay');
    // 活闸 testid 家族一颗不动（p91/r195/r245/r339 的活锚——住 canvas 文件，本刀⛔ 碰它）。
    const panelB = read('src/canvas/SettingsPanel.tsx');
    expect(panelB, 'settings-panel 根锚在册').toContain('data-testid="settings-panel"');
    expect(panelB, '搜索框锚在册（VS Code Settings 首件）').toContain('data-testid="settings-search"');
    // css：编辑器形网格壳＋TOC 行＋面板浮动盒摊平覆写（!important 压内联定位）
    //     ＋双导航让位（面板自带 R466⑥ 左栏分类在场＝本壳 TOC :has 让位——两范式⛔ 同屏）。
    expect(cssB, '编辑器形网格壳').toContain('.ide-settings-shell {');
    expect(cssB, 'TOC 行样式').toContain('.ide-settings-toc-item {');
    expect(cssB, '面板浮动盒摊平').toContain(".ide-settings-pane [data-testid='settings-panel']");
    expect(cssB, 'position static 覆写在册').toContain('position: static !important;');
    expect(cssB, '面板自带导航在场＝本壳 TOC 让位（:has 探测零 JS）').toContain('.ide-settings-shell:has([data-workbench-settings-cats])');
    // en 新键（i18n 完备性闸同源）。
    expect(enB, 'en 键在场').toContain("'设置分类'");
    expect(enB, 'en 键在场').toContain("'全部设置'");
  });
});

/**
 * R466 A（用户验收①③⑤⑥）闸：UI chrome 三件套——AI 球摘除／设置入口重定位／顶部菜单扩展。
 * 口径＝源钉（与全闸同族——真机脸归 r-gate 手册）；与并行刀的界：R466② 的 SettingsWorkbench
 * 形壳、R466 交互四修（⑩⑪）各有 describe——本 describe 只钉 A 刀的三件事，⛔ 越界重复钉。
 */
describe('R466 A：UI chrome 三件套（①AI 球摘除・⑥设置入口重定位・③⑤菜单扩展）', () => {
  const shellA = stripComments(read('src/app/IdeShell.tsx'));
  const canvasA = read('src/canvas/CanvasApp.tsx');   // 原文（agent-entry 源钉咬含注释原文——tauriMirror ①-j 同口径）
  const canvasAcode = stripComments(canvasA);
  const docA = stripComments(read('src/doc/DocApp.tsx'));
  const tbA = stripComments(read('src/app/TitleBar.tsx'));
  const defsA = stripComments(read('src/app/commands/definitions.ts'));
  const regA = stripComments(read('src/app/commands/registry.ts'));
  const idxA = stripComments(read('src/app/commands/index.ts'));
  const treeA = stripComments(read('src/app/UnifiedTree.tsx'));
  const termA = stripComments(read('src/app/TerminalPanel.tsx'));
  const panelA = stripComments(read('src/canvas/SettingsPanel.tsx'));
  // F12／U11：改形壳也要现读——第九族的内容分流只许住在面板（活导航那侧），壳里再分一股＝两副脸轮流出没。
  const swA = stripComments(read('src/app/SettingsWorkbench.tsx'));
  const enA = read('src/i18n/en.ts');

  it('① AI 球摘除：壳内画布格⛔ 再有浮球/ChatPanel/设置浮钮（embedded 门控）＋独立页两脸照旧（活闸锚两不误）', () => {
    // 门控本体：球/面板/浮钮三处 embedded 条件——壳内永不渲染，独立画布页（不传 embedded）照旧。
    expect(canvasAcode, '浮球门控（embedded＝壳内⛔ 渲染）').toContain('isDesktopShell() && !embedded && !chatOpen');
    expect(canvasAcode, 'ChatPanel 门控同形').toContain('isDesktopShell() && !embedded && chatOpen');
    expect(canvasAcode, 'SettingsDock 门控（壳内摘浮钮）').toContain('{!embedded && <SettingsDock top={104} />}');
    expect(docA, '文档页浮钮同款门控').toContain('{!embedded && <SettingsDock top={56} />}');
    // 兑现腿：壳侧两格递 embedded（画布/文档面板都挂壳内＝摘除落到用户眼前的面上）。
    // R473：compileNonce 随行（同 src 再按「编译并查看电路」也强制重算闭包——绑定表现读现判）。
    expect(shellA, 'CanvasPanel 递 embedded').toContain("<CanvasApp key={src ?? ''} paneActive={!!props.api.isActive} embedded compileNonce={nonce}");
    expect(shellA, 'CanvasPanel 空态文件快开走模块 ref（函数⛔ 进 params JSON）').toContain('onOpenSourcePicker={() => canvasOpenFilesRef.current?.()}');
    expect(shellA, '模块 ref 接现有文件快开主人').toContain("canvasOpenFilesRef.current = () => openPalette('files');");
    expect(shellA, 'DocPanel 递 embedded + paneActive').toContain('<DocApp embedded paneActive={!!props.api.isActive} onDirtyChange={onDirtyChange} onSaveReady={onSaveReady} />');
    // 独立页两脸照旧：agent-entry 源钉仍在（tauriMirror ①-j 的字面钉——锚点纪律不破）；
    // settings-entry（活闸 boot marker，r164/r195/r245/r339/r92 的锚）住 SettingsDock 本体＝零碰。
    expect(canvasA, 'agent-entry 源钉仍在（tauriMirror ①-j）').toContain('data-testid="agent-entry"');
    expect(read('src/canvas/SettingsDock.tsx'), 'settings-entry 锚原样').toContain('data-testid="settings-entry"');
    // 反钉：壳内画布格⛔ 走画布自带 AI 脸（AI 功能＝壳 AI 面板/命令面板——浮球摘除的本意）。
    expect(canvasAcode.includes('isDesktopShell() && chatOpen'), '门控缺 embedded＝浮球回潮').toBe(false);
  });

  it('⑥ 设置入口重定位：顶部菜单首选项族摆全（设置＋键盘快捷键都在「文件」组）＋齿轮钮原样（a11y 源钉）＋底缘遮挡由 R466⑩ 翻转收', () => {
    // 「文件」菜单的首选项族：settings.open（A2 既有）＋ 键盘快捷键入列（本刀——左下角齿轮不再是唯一入口，
    // VS Code File▸Preferences 形）。两颗相邻（40/41）＝首选项族完整上得了顶栏。
    expect(defsA, '设置项在文件组（A2 既有）').toContain("menu: { group: 'file', order: 40, separatorBefore: true }");
    expect(defsA, '键盘快捷键入文件组（本刀）').toContain("menu: { group: 'file', order: 41 }");
    // 活动栏齿轮钮原样（a11ySurface 的源钉：data-workbench-open-gear＋aria 一颗不丢）。
    expect(shellA, '齿轮钮锚原样').toContain('data-workbench-open-gear');
    expect(shellA, '齿轮 aria 原样').toContain('aria-haspopup="menu" aria-expanded={!!gearMenu}');
    expect(shellA, '齿轮菜单仍走 ContextMenu（同一张皮）').toContain('menuId="ide-gear-menu"');
    // 「点击后的功能栏被遮挡」的正主＝底缘菜单向下开被夹剩几十像素——R466⑩（交互四修）翻转引擎收
    // （下溢出翻上方）。这里钉齿轮那颗消费同一张皮（⛔ 另造一张菜单皮）。
    expect(shellA, '齿轮菜单皮与全壳同源').toContain("import ContextMenu, { type ContextMenuItem } from '../components/ContextMenu'");
  });

  it('③⑤ 菜单扩展：终端(T)/帮助(H) 两颗新菜单＋文件组新建文件/夹——每颗真通道（⛔ 假菜单项）＋Alt+T/H 访问键', () => {
    // TitleBar：四颗菜单（括注字母＝访问键）＋←→ 对开扩到 terminal⇄help。
    expect(tbA, '终端(T) 在场').toContain("t('终端(T)')");
    expect(tbA, '帮助(H) 在场').toContain("t('帮助(H)')");
    expect(tbA, 'terminalMenu 投影').toContain("toMenuEntries('terminal', ctx)");
    expect(tbA, 'helpMenu 投影').toContain("toMenuEntries('help', ctx)");
    expect(tbA, '访问键 Alt+T（括注兑现）').toMatch(/e\.key === 't' \|\| e\.key === 'T'/);
    expect(tbA, '访问键 Alt+H').toMatch(/e\.key === 'h' \|\| e\.key === 'H'/);
    // R666j（c7）：八根环（Selection/Go/Run 入列）——旧五根形换账。
    expect(tbA, '←→＝MENU_ORDER 环（八根）').toContain('export const MENU_ORDER: readonly MenuId[] = [\'file\', \'edit\', \'selection\', \'view\', \'go\', \'run\', \'terminal\', \'help\']');
    // 注册表：菜单组型扩八颗（TitleBar 菜单＝名册投影，⛔ 第二份菜单真相）。
    expect(regA, 'MenuGroup 八组').toContain("export type MenuGroup = 'file' | 'edit' | 'selection' | 'view' | 'go' | 'run' | 'terminal' | 'help'");
    expect(regA, 'menuDefs 收四组').toContain('export function menuDefs(group: MenuGroup');
    expect(idxA, 'toMenuEntries 收四组').toContain('export function toMenuEntries(group: MenuGroup');
    // 命令在册＋组位（palette 同吃同一张名册）。
    expect(defsA, 'terminal.new 在册').toContain("id: 'terminal.new'");
    expect(defsA, 'terminal.new 落终端组').toContain("menu: { group: 'terminal', order: 10 }");
    expect(defsA, 'explorer.newFile/newFolder 在册').toContain("id: 'explorer.newFile'");
    expect(defsA).toContain("id: 'explorer.newFolder'");
    expect(defsA, '帮助族三颗在册').toContain("id: 'help.gettingStarted'");
    expect(defsA).toContain("id: 'help.readme'");
    expect(defsA).toContain("id: 'help.about'");
    expect(defsA, '文件组新命令有工程才亮（when 滤死项——⛔ 摆点不动的菜单）').toContain('when: (ctx) => !!ctx.projectRoot');
    // 真通道腿①：新建终端＝开面板切终端 tab（boot 自开第一颗＝bridgeTermOpen 真通道）；已在终端
    // tab＝派 vv-term-new 让 TerminalPanel 真开一颗（同一颗通道，⛔ 第二套开终端路）。
    expect(shellA, '新建终端臂在册').toContain('const newTerminalPanel');
    expect(shellA, '终端事件派发').toContain("window.dispatchEvent(new CustomEvent('vv-term-new'))");
    expect(termA, 'TerminalPanel 接 vv-term-new（真开一颗）').toContain("window.addEventListener('vv-term-new', onNew)");
    expect(termA, 'ref 现读（闭包⛔ 焊旧 tabs）').toContain('newSessionRef.current = newSession;');
    // 真通道腿②：新建文件/文件夹＝侧栏开到 explorer 档＋信封递树（树内 ExplorerOps openNamePrompt
    // 同一颗主人——⛔ 第二套新建流程）；落枪回执清信封（remount ⛔ 重放）。
    expect(shellA, 'explorer 信封主人').toContain("const openExplorerOp = (direct: 'new-file' | 'new-folder')");
    expect(shellA, '信封递 tree-u').toContain('externalOp={explorerOp}');
    expect(treeA, '树接信封＝同一颗 opReq 主人').toContain("setOpReq({ kind: 'u', nodeId: null, direct: externalOp.direct })");
    expect(treeA, '回执清信封').toContain('onExternalOpDone?.()');
    // 真通道腿③：帮助族＝内置文档格（正文随包走，⛔ 按当前工程根找 README/docs）；关于＝package.json 真版本。
    expect(shellA, '使用指南通道＝内置文档').toContain("openGettingStarted: () => requestIdeOpen({ kind: 'help', doc: 'getting-started' })");
    expect(shellA, 'README 通道＝内置文档').toContain("openReadme: () => requestIdeOpen({ kind: 'help', doc: 'readme' })");
    expect(shellA, '帮助文档格在册').toContain('docs: DocsPanel');
    expect(shellA, '帮助文档⛔ 再走工程根相对路径').not.toContain("requestIdeOpen({ kind: 'src', path: 'README.md' })");
    expect(shellA, '关于＝package.json 真版本（⛔ 手抄一份再养漂移）').toContain('const APP_VERSION: string = pkg.version;');
  });

  it('⑥ 设置面板左栏分类聚焦（VS Code Settings 分类栏）——名册派生＋同一颗判官＋锚纪律（⛔ data-testid 新增）', () => {
    // 左栏名册＝SETTINGS_GROUPS 派生＋settingsGroupOf 同一颗判官（⛔ 面板里再写第二份前缀判据）。
    expect(panelA, '分类过滤吃 settingsGroupOf').toContain('settingsGroupOf(h.row.spec.key)');
    expect(panelA, '名册派生').toContain('SETTINGS_GROUPS');
    // F12／U11：聚焦初值⛔ 硬写 'all'——齿轮「键盘快捷键」那一路的预选由调用方递（递了不吃＝点了白点）。
    expect(panelA, 'initialFocus 可选・默认 all（画布页⛔ 递这颗照旧全表）').toContain("initialFocus = 'all'");
    expect(panelA, '聚焦态初值＝调用方递的那颗').toContain("useState<SettingsGroupId | 'all'>(initialFocus)");
    // 第九族的落点＝**活的那副导航**（面板分类栏；壳 TOC 今天由 :has 让位＝display:none，探针实测）。
    expect(panelA, '快捷键那颗只在上游递了主人组件时摆（画布页摆＝点了长不出东西的假类目）').toContain('? keybindingsFace !== undefined');
    expect(panelA, '快捷键族不摆颗数（⛔ 填 0 冒充没键位）').toContain("count: g.id === 'keybindings' ? undefined");
    expect(panelA, '第九族右栏＝同一颗主人组件（⛔ 面板里再抄一张表）').toContain('<div data-workbench-settings-keybindings');
    expect(panelA, '主人组件由上游递进右栏').toContain('>{keybindingsNode}</div>');
    // 让位三面（行面／搜索栏／保存说明句）——摆一颗管不着屏幕上那列的控件＝U5a 同款假动作。
    expect(panelA, '行面让位').toContain("{cfg && focus !== 'keybindings' && (");
    expect(panelA, '在读提示让位').toContain("{!cfg && focus !== 'keybindings' &&");
    expect(panelA, '保存说明句让位').toContain("{focus !== 'keybindings' && (");
    // 锚纪律：新锚一律 data-workbench-*（TID_PIN 只收活闸引用的颗）；这颗也是 R466② :has 让位机制的探测面。
    expect(panelA, '分类栏锚（②刀 :has 探测面）').toContain('data-workbench-settings-cats');
    expect(panelA, '分类行锚').toContain('data-workbench-settings-cat={g.id}');
    expect(panelA.includes('data-testid="settings-cat'), '⛔ data-testid 新增（TID_PIN 纪律）').toBe(false);
    // ⛔ 第二套落点：内容分流只许住在面板（活导航那侧）——壳 TOC 里再分一股＝两副脸轮流出没。
    expect(swA.includes("active === 'keybindings'"), '⛔ SettingsWorkbench 再造一股 keybindings 内容分流').toBe(false);
    // 既有活闸 testid 家族一颗不动（r195/r245/r339/p91 的锚）。
    expect(panelA, 'settings-panel 根锚原样').toContain('data-testid="settings-panel"');
    expect(panelA, 'settings-search 锚原样').toContain('data-testid="settings-search"');
    // 调用点递什么（⛔ 只钉组件收得到、不钉上游真递）。
    expect(shellA, '桌面壳递第九族主人组件（两脸同源）').toContain('keybindingsFace={<KeybindingsView />}');
    expect(shellA, '桌面壳递预选族（齿轮那一路现写）').toContain('initialFocus={settingsGroup}');
    // en 新键（i18n 完备性闸同源）。
    expect(enA).toContain("'终端(T)': 'Terminal'");
    expect(enA).toContain("'帮助(H)': 'Help'");
    expect(enA).toContain("'使用指南'");
    expect(enA).toContain("'打开 README'");
    expect(enA).toContain("'关于'");
    expect(enA).toContain("'全部'");
    expect(enA, '键盘快捷键 en 在册（第九族族名上屏）').toContain("'键盘快捷键': 'Keyboard Shortcuts'");
  });
});

// ── 用户反馈③（2026-11-16）：源码格工具条改脸——VS Code 运行钮＋部件绑定显眼入口 ──────────
// 缺陷单：原「编译并查看电路」是文字钮（不像 VS Code 运行钮）；部件绑定只有资源管理器右键组/
// 命令面板等入口（用户原话「完全不显眼」）。修法三面：
//   a 编译钮＝VS Code 运行钮脸：icon-only 绿 ▶（codicon-play＋.vv-source-run 绿样式）＋tooltip/aria
//     保留「编译并查看电路」话术；🔒 DOM 首位＋.vv-source-act 类不动（r164/r370/p92 活闸点
//     .vv-source-head .vv-source-act 首匹配＝编译钮本体）；先存后编链（⑩d）原样。
//   b 新增「部件绑定」钮（codicon-link＋文字）：可绑域（isVerilogPath||isSandboxPath——.v/.sv/.vh
//     ＋.djs 沙盒档）才长；走 bindingMenu openBindingPicker 同一颗两级弹窗（⛔ 第二套绑定 UI）。
//   c CSS：.vv-source-run 绿 play（--vscode-icon-startForeground 回落 #89d185＝VS Code Run 同款）；
//     en.ts 新键「查看部件绑定」（i18n 完备性闸双向咬着）。
describe('用户反馈③：源码格工具条——VS Code 运行钮脸（绿 ▶ play）＋部件绑定显眼入口', () => {
  const shell = read('src/app/IdeShell.tsx');
  const shellCode = stripComments(shell);
  const css = read('src/app/ide.css');
  const en = read('src/i18n/en.ts');
  const spStart = shellCode.indexOf('function SourcePanel');
  const spBody = (() => {
    const ends = ['\nfunction ', '\nconst components', '\nexport default function']
      .map((m) => shellCode.indexOf(m, spStart + 1))
      .filter((n) => n > spStart);
    return shellCode.slice(spStart, ends.length === 0 ? shellCode.length : Math.min(...ends));
  })();
  const headStart = spBody.indexOf('vv-source-head');
  const headBody = spBody.slice(headStart, spBody.indexOf('</div>', headStart));

  it('③a 编译钮＝icon-only 绿 ▶ play：codicon-play＋tooltip 保留话术＋DOM 首位（活闸结构锚 ⛔ 挪）', () => {
    expect(spStart, 'SourcePanel 在场（⑦ 同款切片前置判）').toBeGreaterThan(-1);
    expect(headStart, '工具条 .vv-source-head 在场').toBeGreaterThan(-1);
    expect(headBody, '编译钮新锚（data-workbench-source-run）').toContain('data-workbench-source-run');
    expect(headBody, 'VS Code 运行钮脸（codicon-play）').toContain('codicon-play');
    expect(headBody.includes('codicon-circuit-board'), '旧脸回潮（电路板图标＋文字钮）').toBe(false);
    // icon-only 之后可达性靠 tooltip/aria——完整话术一颗不丢。
    expect(headBody, 'tooltip 保留完整话术').toContain("title={t('编译并查看电路')}");
    expect(headBody, 'aria-label 保留完整话术').toContain("aria-label={t('编译并查看电路')}");
    expect(headBody, '双类（.vv-source-act 活闸类＋.vv-source-run 绿脸）').toMatch(/vv-source-act vv-source-run/);
    // 🔒 DOM 首位＝活闸命根：head 内第一颗 .vv-source-act 必须是编译钮（r164/r370/p92 首匹配）。
    expect(headBody.indexOf('vv-source-act vv-source-run'), '编译钮＝工具条 DOM 首颗 .vv-source-act（活闸点首匹配）')
      .toBe(headBody.indexOf('vv-source-act'));
    expect(headBody, '存盘成功才开画布（⑩d：saveDirtyNow 分支臂）').toMatch(/await saveDirtyNow\(\)\) \{/);
    expect(headBody, '开画布主人（requestIdeOpen canvas）').toContain("requestIdeOpen({ kind: 'canvas', src: path, name: path });");
    expect(headBody, '运行伴开枪（用户反馈⑤：底面板 Output tab 跟画布同拍打开）')
      .toContain("new CustomEvent('vv-panel-focus-output')");
  });

  it('③b 部件绑定钮：可绑域才长＋openBindingPicker 同一颗两级弹窗＋deps 接线（flashNote/ideBus src）', () => {
    expect(headBody, '绑定钮新锚（data-workbench-source-bindings）').toContain('data-workbench-source-bindings');
    expect(headBody, 'codicon-link 脸').toContain('codicon-link');
    expect(headBody, '可绑域闸（.v/.sv/.vh＋.djs——沙盒档也吃子部件绑定）')
      .toMatch(/\(isVerilogPath\(path\) \|\| isSandboxPath\(path\)\)/);
    expect(headBody, '走 bindingMenu 同一颗（⛔ 第二套绑定 UI）').toContain('openBindingPicker(path,');
    expect(headBody, 'deps.note＝格内 transient 主人（flashNote）').toContain('note: flashNote');
    expect(headBody, 'deps.openFile＝ideBus src 档同一颗').toContain("openFile: (p: string) => requestIdeOpen({ kind: 'src', path: p })");
    // 域闸反钉：绑定钮 ⛔ 对域外文件（.md/.json/Makefile 等）长出来。
    expect(shellCode, 'isSandboxPath 谓词从域界主人引入（shared/verilogDomain）')
      .toMatch(/import \{ isVerilogPath, isSandboxPath, isDomainBridgePath \} from '\.\.\/\.\.\/shared\/verilogDomain'/);
    expect(shellCode, 'openBindingPicker 从 bindingMenu 引入（与 ExplorerOps 同源）')
      .toContain("from './bindingMenu'");
  });

  it('③c CSS 绿 play 样式＋en.ts 新键（i18n 完备性闸）', () => {
    expect(css, '.vv-source-run 绿 play（VS Code icon-startForeground 同族，回落 #89d185）')
      .toMatch(/\.vv-source-run \.codicon \{[^}]*--vscode-icon-startForeground, #89d185/);
    expect(en, 'en.ts 新键：查看部件绑定').toContain("'查看部件绑定': 'View part bindings'");
  });
});

// ── 用户反馈④（2026-11-16）：资源管理器「屏蔽文件」假象——已删目录的读失败被当成错误脸糊出来 ──
// 病灶：刷新/失效链（clearAndRefetch＋invalidateDirs）会对已载层全部目录强取 childrenOf；盘上已被
// 删/改名的目录（如 alu_top）回 os error 2，旧 catch 无差别糊「此目录没能读出来：[API_NOT_FOUND]…」
// 错误脸——用户读成「树把我的文件屏蔽了」（用户原话「我说了资源管理器栏不要屏蔽文件」）。
// 修法：目录「在盘上没了」＝真话是**行撤走**（⛔ 错误脸）——
//   a 判官唯一主人＝classifyDiskError（externalChange——⛔ 树里再写第二份 os error 判据）；
//   b 走 deleted 分支：本层缓存摘除＋父层强制重读（旧目录行随父清单一起消失——VS Code explorer 同款）；
//   c 根（''＝工程根）不在此列——根读不出来是真故障，错误脸照旧说真话；真读失败（拒绝访问等）错误脸原样。
describe('用户反馈④：已删目录的树刷新——行撤走（父层重读）而不是「没能读出来」错误脸', () => {
  const uCode = stripComments(read('src/app/UnifiedTree.tsx'));

  it('④a fetchDir 失败分流：deleted＝缓存摘除＋父层重读（⛔ 错误脸）；其余＝错误脸原样', () => {
    // catch 分流判据＋根豁免（rel !== '' 在前——根的真故障 ⛔ 被吞成静默空白）。
    expect(uCode, 'deleted 分流判据（classifyDiskError 唯一判官）').toContain("classifyDiskError(raw) === 'deleted'");
    expect(uCode, '根豁免（工程根读不出来＝真故障——错误脸照旧）').toMatch(/rel !== '' && classifyDiskError\(raw\) === 'deleted'/);
    expect(uCode, 'deleted 分支：本层缓存摘除（行数据源釜底抽薪）').toMatch(/classifyDiskError\(raw\) === 'deleted'\) \{[^}]*cacheRef\.current\.delete\(rel\)/);
    // 父层强制重读＝旧目录行随父清单一起消失（父链严格变短、根恒在＝收口 ⛔ 无封顶上飘）。
    // r90 单主闸：取父目录只许 vpath 的 parentDir 转发（⛔ 本文件手写 lastIndexOf 切片）。
    expect(uCode, '父层目录计算走唯一主人（parentDirOf——r90 单主闸）').toMatch(/fetchDir\(parentDirOf\(rel\), true\)/);
    expect(uCode.includes('lastIndexOf'), '树里私写取父切片回潮（主人＝vpath.parentDir）').toBe(false);
    // 真读失败（拒绝访问 os error 5/未知）错误脸原样——诚实腿不裁。
    expect(uCode, '其余失败错误脸原样').toContain("flash(t('此目录没能读出来：{msg}', { msg: errorText(e) })");
    // ⛔ 判据私写回潮（树里再写一份 os error 正则＝第二判官）。
    expect(uCode.includes('os error'), '树里私写 os error 判据回潮（判官唯一主人＝classifyDiskError）').toBe(false);
  });

  it('④b 判官接线：classifyDiskError 从 externalChange 引入（与 IdeShell 源码读失败同源）', () => {
    expect(uCode, 'classifyDiskError 引入（externalChange 唯一主人）').toMatch(/import \{[^}]*classifyDiskError[^}]*\} from '\.\/externalChange'/);
  });
});

// ── 用户反馈⑥（2026-11-16）：AI 面板美化（VS Code Copilot Chat 拉齐） ──────────────────
// 缺陷单：用户原话「AI 面板还是太丑」。美化四面（样式内联纪律照旧——ide.css 白名单外，
// 引 --ide-* 令牌双主题跟随）：
//   a 面板头：sparkle 图标＋「AI 助手」标题（VS Code 面板标题脸——原裸摆无题头）；
//   b 空态欢迎面：居中 sparkle＋引导句立式排（原一行小字裸摆——Copilot Chat 问候脸）；
//   c 输入面：发送钮带 send 图标＋圆角拉齐（Copilot 同族）；
//   d 用户气泡：radius 尾角形＋留白微调。
describe('用户反馈⑥：AI 面板美化（VS Code Copilot Chat 拉齐）', () => {
  const panel = read('src/app/AIPanel.tsx');
  const panelCode = stripComments(panel);
  const en = read('src/i18n/en.ts');

  it('⑥① 面板头：sparkle 图标＋「AI 助手」标题（VS Code 面板标题脸）', () => {
    expect(panelCode, '面板头锚（data-workbench-ai-header）').toContain('data-workbench-ai-header');
    expect(panelCode, 'sparkle 图标（Copilot 同族）').toContain('codicon-sparkle');
    expect(panelCode, '标题文案（t(AI 助手)）').toContain("t('AI 助手')");
    expect(en, 'en.ts 新键：AI 助手').toContain("'AI 助手': 'AI Assistant'");
  });

  it('⑥② 空态只留 sparkle（标题/引导由面板头与输入占位承担）', () => {
    // sparkle 两处在场（面板头＋空态欢迎——两颗都是美化本体）。
    expect((panelCode.match(/codicon-sparkle/g) ?? []).length, 'sparkle 恰两处（面板头＋空态）').toBe(2);
    expect(panelCode, '空态立式居中排（Copilot 问候脸）').toMatch(/ThreadPrimitive\.Empty>[\s\S]{0,600}?justifyContent: 'center'/);
    const at = panelCode.indexOf('data-workbench-ai-empty');
    const empty = panelCode.slice(at, panelCode.indexOf('</ThreadPrimitive.Empty>', at));
    expect(empty, '空态不再重复面板头标题').not.toContain("t('AI 助手')");
    expect(empty, '空态不再重复输入框占位句').not.toContain("t('问点什么，或让它改代码…')");
  });

  it('⑥③ 输入面：发送钮带 send 图标（圆角拉齐 Copilot 同族）', () => {
    expect(panelCode, '发送钮图标（codicon-send）').toContain('codicon-send');
  });

  it('⑥④ 用户气泡：尾角形 radius（聊天气泡脸——方形圆角混合原样退役）', () => {
    expect(panelCode, '气泡尾角形（4/10 混合 radius）').toContain("borderRadius: '4px 10px 10px 10px'");
  });
});
