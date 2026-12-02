/**
 * VS Code 壳（Extension Host 侧）。骨架照微软官方 sample `webview-sample`
 * （`createWebviewPanel` + `localResourceRoots` + `asWebviewUri` + `cspSource` + nonce +
 * `onDidReceiveMessage`），片 5（全面原生）后的形态：
 *   · **编译画布 Panel**（`verilogVisualizer`）——空态引导，收 compilePanel 推来的编译单；
 *   · **`.djs` custom editor**（`verilogViz.doc`，./customEditors.ts）——交互电路文档；
 *   · **侧边栏三板块**（./trees.ts）+ 命令/菜单/设置全部 `contributes`（package.json）；
 *   · webview 不再装旧 React 应用：RPC 面收到的一整批（./dispatch.ts，颗数由 vscodeShell 的对账锁钉住＝⛔ 在这里写死），
 *     文件管理归原生 Explorer。
 */
import * as vscode from 'vscode';
import { writeWithSnapshotFs } from './snapshots';   // R280／#179
import { broadcastConfigChanged, broadcastBindingsChanged, broadcastWriteReview, dispatchAndReply, projectRoot, registerWebviewSink, unregisterWebviewSink, vscodeFs } from './dispatch';
import { clearActiveCanvas, pushToActiveCanvas, setActiveCanvas } from './activeCanvas';
import { deliverCanvasAck } from './canvasAck';   // R502 A1：画布回执（sim.* 六颗回程路）的 panel 线递送口
import { loadWebviewHtml, webviewRoots } from './webviewAssets';
import { AUTOOPEN_ENV, isBuiltIntoThisApp, shouldAutoOpen } from './startupPolicy';
import { t } from './i18n';   // i18n：中文原文即键（I18N_DESIGN §二）
import { ModuleTree, HierarchyTree, SandboxTree, FileTreeDragAndDrop, openAtModule, getActiveSandboxDocUri,
  CodeFilesTree, SandboxPartsTree, SandboxHierarchyTree, onActiveSandboxDocChange } from './trees';
import { DOC_VIEW_TYPE, VvDocProvider, refreshAllDocSiblings } from './customEditors';
import { compileAndShow, recompileOnSave, flushPendingCompile, recompileOnExternalChange, trackLastTextEditor, getLastTextUri, resetCompilePanelForRootSwitch, type EnsurePanel } from './compilePanel';
import { newVerilogFile, newSandboxFile, newSandboxFolder, openExamples } from './examples';
import {
  openDoc, getCircuitsSet, openBindingConfig,
  normalizeBindingsDisk, workspaceWriteTrusted, META_FILE,
  scanDirChoices, importFilters, describeDeletion, ensureDirsMeta,
  migrateAfterExternalRename, migrateAfterExternalDelete, makeHierBindingResolver
} from './sandboxFiles';
import { openBindingPicker } from './bindingPanel';
import { loadApiContract, refreshApiContract } from './apiSurface';
import { freshGrants } from './apiGrants';
import { initProject } from './vvProject';
import { flushAudit } from './apiAudit';
import { uniqueName } from './naming';
import { executeTool, CALLER_UI, onToolExecuted, toolFailToast, toolErrText } from './toolRegistry';
import { registerFilesystemTools } from './toolsFs';
import { registerDomainTools, setCompileRunner, loadUserToolsAtStartup } from './toolsDomain';
import { resetProjectTools } from './userTools';   // 换工程清场（P1-① 同族：工程级 user.* 只认旧根的盘）
import { UserToolsTree } from './userToolsView';   // #13 P3-c：自建工具清单页（活动栏树视图＋行内摘除钮）
import { registerShellTools } from './toolsShell';   // R250／#176：T3 逃生舱独立一档（surfaces 只有 mcp；闸＋审批＋账三件套都走现成链）
import { registerRpcTools, appendHostLog } from './dispatch';   // appendHostLog＝#13 P3-c：启动装载的 skipped 落 OutputChannel 唯一主人
// R344（用户硬尺②）：`./agentRuntime` 的 import（那颗「挑后端」命令与"设置→运行期"那一步）随扩展侧
// agent 运行时整颗摘除——扩展⛔ 自带 AI 交流框；名单主人 `shared/agentBackends.json` 与折叠主人
// `shared/hostConfig.ts` 照旧（桌面壳消费）。
import { startMcpBridge, restartMcpBridgeForRootSwitch } from './mcpBridge';
import { registerUpdateCheckCommand } from './updateCheckExt';   // R665：ext-v 线检查更新命令
import { markActivationStart, markActivated } from './activationTrail';
import { hostState } from './hostState';
import { ProjectStore } from './projectStore';
import { watcherGlobs, isBindablePath, rootRel } from './verilogDomain';

const VIEW_TYPE = 'verilogVisualizer';

let currentPanel: vscode.WebviewPanel | undefined;

  /** `workspace.fs` 的各方法回的是 `Thenable`（不是 Promise）⇒ 必须 await 一次再回 */
const then = <T>(t: { then(onOk: (v: T) => void, onErr?: (e: unknown) => void): void }): Promise<T> =>
  new Promise<T>((res, rej) => t.then(res, (e) => rej(e)));

export function activate(context: vscode.ExtensionContext) {
  markActivationStart();       // R160 批次四（P1 半活假象终结者）：航行记录仪归零重启
  registerFilesystemTools();   // 统一调用层批次一：文件系统十工具上账（幂等）
  registerDomainTools();
  registerShellTools();              // R250／#176：shell.exec（契约说 mcp-only，闸②信契约）       // 批次二：bindings/circuits/res/compile/sys 四族十四工具（§15 范式）
  registerRpcTools();          // 阶段三第一刀：RPC 面那批也上同一张执行器（闸与账没有两套；在册名单由 vscodeShell 三向对账锁钉）
  markActivated('tools');
  // #13 P3-c：装回工程级 user.*（.vv/tools/）——后台跑不拦 activate；坏行逐颗落 OutputChannel（⛔ 静默吞）。
  void loadUserToolsAtStartup(projectRoot(context).fsPath, appendHostLog).catch((e) => appendHostLog(`[user.*] 启动装载整批失败：${String((e as Error)?.message ?? e)}\n`));
  // R276／#179 那颗进路：写盘适配器只许一颗主人（旧形这里另抄了一份与 `dispatch.vscodeFs` 逐字相同的
  // `vscodeFsLike`＝同一件事各挂一条线，改一处另一处照旧＝回退网照一颗挂会漏掉另一颗）。
  const storeFactory = () => new ProjectStore(vscodeFs(projectRoot(context)), '@root');
  const moduleTree = new ModuleTree();
  const hierarchyTree = new HierarchyTree(makeHierBindingResolver(context));
  const sandboxTree = new SandboxTree(storeFactory, () => getCircuitsSet(context));
  const codeFilesTree = new CodeFilesTree(storeFactory);
  const sandboxPartsTree = new SandboxPartsTree(storeFactory, () => getCircuitsSet(context));
  const sandboxHierarchyTree = new SandboxHierarchyTree(makeHierBindingResolver(context));
  markActivated('trees');

  const ensurePanel: EnsurePanel = (ctx) => openPanel(ctx);

  /** view/item/context 的实参形状（真宿主三种都见过：带 resourceUri 的项传 Uri、整颗 TreeItem、
   *  以及 **provider 的数据节点 Node{label,uri,kind}**——2026-10-18 用户实锤：树右键「部件绑定」
   *  「编译并查看电路」报"先在文件上右键"＝第三种没接住，uri 静默丢光全走兜底）。 */
  const menuUri = (arg: any): vscode.Uri | undefined => {
    if (arg?.fsPath) return arg;
    if (arg?.resourceUri) return arg.resourceUri;
    if (arg?.uri?.fsPath) return arg.uri;                  // 数据节点形（trees.ts 的 Node{uri}）
    return undefined;
  };

  /** R160（审计错报案·真机实锤）：双域绑定命令（bindParts/materialize/audit/complete/openBindingConfig）
   *  的目标解析链＝菜单实参 → **活动文本编辑器（在可绑域内）** → 沙盒粘滞档 → 最后文本 uri。
   *  旧序沙盒粘滞压过活动编辑器 ⇒ 开着 top.v 从命令面板跑「检查绑定完整性」，审的却是 child.djs。
   *  ⚠ menuUri 不吃 isBindablePath 过滤：右键文件夹「打开绑定配置」传的就是目录 uri。 */
  const bindTargetUri = (arg: any): vscode.Uri | undefined => {
    const ed = vscode.window.activeTextEditor?.document.uri;
    return menuUri(arg)
      ?? (ed && isBindablePath(ed.fsPath) ? ed : undefined)
      ?? getActiveSandboxDocUri()
      ?? getLastTextUri();
  };

  /** root 相对 posix 名（绑定链/目录表的定位键） */
  // 根相对名转交一颗主人（这颗原是"截前缀"的一份：盘符大小写一漂就交半截路径）
  const rel = (root: vscode.Uri, uri: vscode.Uri): string => rootRel(root, uri);

  /** 树刷新总闸：watcher 增删、refreshTrees 命令、新建命令都汇到这（六树一盘账）。
   *  R160（问题S）：顺带把最新部件源推给所有活画布——新建/删除/改名 .djs 不再要重开页。 */
  const refreshAllTrees = () => {
    moduleTree.refresh(); hierarchyTree.refresh(); sandboxTree.refresh();
    codeFilesTree.refresh(); sandboxPartsTree.refresh(); userToolsTree.refresh();
    void refreshAllDocSiblings(context);
  };

  /** R525（21 号档 W4/W10）：watcher 风暴的防抖折流——autosave 500ms×200 文件＝每秒数发
   *  全量重扫的病根；三臂（增/删/改）的树刷都过这颗 trailing 一发（250ms 窗内的整批折一次），
   *  且刷的是 refreshAllTrees 全账（W10：codeFiles/sandboxFiles 的 KB 副标不再停在旧值）。
   *  ⛔ 命令路径的显式 refreshAllTrees 不防抖（单发用户动作＝立即反馈归它）。 */
  let refreshTreesTimer: ReturnType<typeof setTimeout> | undefined;
  const refreshTreesDebounced = () => {
    if (refreshTreesTimer !== undefined) clearTimeout(refreshTreesTimer);
    refreshTreesTimer = setTimeout(() => { refreshTreesTimer = undefined; refreshAllTrees(); }, 250);
  };

  // X6 域设防（2026-10-17）：导入命令按入口分域——对话框归命令层，机械体走 fs.import 工具
  // （域过滤/落盘/落表/审计全在工具内）；跨界文件当面告示 skipped。
  const doImport = (exts: string[]) => async (arg: any) => {
    const uri = menuUri(arg);
    let dir = projectRoot(context);
    if (uri) {
      const isDir = await then(vscode.workspace.fs.stat(uri)).then((s) => (s as any).type === 2, () => false);
      dir = isDir ? uri : vscode.Uri.joinPath(uri, '..');   // 目录右键＝落进目录；文件右键＝落进它所在目录
    }
    const picked = await vscode.window.showOpenDialog({ canSelectMany: true, openLabel: t('导入'), filters: importFilters(exts) as any });
    if (!picked || !picked.length) return;
    const result = await executeTool(context, CALLER_UI, 'fs.import', { destDir: dir.fsPath, sources: picked.map((u) => u.fsPath), exts }) as { written: string[]; skipped: number };
    if (result.written.length) {
      refreshAllTrees();
      void vscode.window.showInformationMessage(
        t('已导入 {count} 个文件：{list}', { count: result.written.length, list: result.written.slice(0, 3).join('、') }) + (result.written.length > 3 ? '…' : '') +
        (result.skipped ? t('（另有 {count} 个非本域文件已跳过）', { count: result.skipped }) : ''));
    } else if (result.skipped) {
      void vscode.window.showInformationMessage(t('没有可导入的文件：所选文件都不属于本视图的域（编译域＝.v/.sv/.vh，沙盒域＝.djs）。'));
    }
  };

  // 活动栏**双容器**（用户裁决：编译与沙盒分家，各自 文件/模块(部件)/层次结构 三视图）：
  //   · 「代码编译」（">_" 图标）：codeFiles / modules / hierarchy —— .v 世界的三棵
  //   · 「沙盒编辑」（沙盒图标）：sandboxFiles / sandboxParts / sandboxHierarchy —— .djs 世界的三棵
  // ⚠ 必须 createTreeView（⛔ registerTreeDataProvider）：只有前者认 `showCollapseAll: true`，
  //   基座 TreeViewPane 才把自带的「折叠全部」标题按钮点亮（treeView.ts 自动注册的
  //   workbench.actions.treeView.<id>.collapseAll，受 treeView.<id>.enableCollapseAll 上下文键门控）。
  // F 族（F1/F3/F4/F6）接线：树内拖移走共源 moveToFile（G1 迁移/自环拒/(n) 去重与 C9 一条路），
  // OS 拖入走 E6 同口径域过滤 + (n) 落盘；完成统一刷树+广播（G3/G4——⛔ 只指望 watcher 竞速）。
  // ⚠ 本仓 @types/vscode(1.140) 的拖拽 API 是 **TreeViewOptions.dragAndDropController**（构造参数），
  //   ⛔ 当 TreeView 可写属性赋（TS2339 实测）。
  const moveDropped = async (srcs: vscode.Uri[], destDir: vscode.Uri, skipped: number) => {
    let moved = 0;
    let failed = 0;
    let lastErr = '';
    for (const src of srcs) {
      try { await executeTool(context, CALLER_UI, 'fs.move', { src: src.fsPath, destDir: destDir.fsPath }); moved++; }
      catch (e) { failed++; lastErr = toolErrText(e); }   // X12（20 号档）：拒单计数＋留因——不再静默吞（全败＝屏幕零反应）
    }
    // X12：全败也要有脸（参照 doImport 对零写入的专句）；部分败把颗数与原因附在句尾。
    const failNote = failed ? t('；{count} 项移动失败：{err}', { count: failed, err: lastErr }) : '';
    if (moved || skipped) {
      const destName = rel(projectRoot(context), destDir) || t('项目根');
      const note = skipped ? t('；另有 {count} 个非本域文件被域限制拦下', { count: skipped }) : '';
      void vscode.window.showInformationMessage(t('已移动 {count} 项到「{dest}」{note}（绑定记录随迁）。', { count: moved, dest: destName, note }) + failNote);
    } else if (failed) {
      void vscode.window.showWarningMessage(t('没有移动任何项：{count} 项移动全失败：{err}', { count: failed, err: lastErr }));
    }
  };
  const writeDropped = async (files: Array<{ name: string; bytes: Uint8Array }>, destDir: vscode.Uri, skipped: number) => {
    // X20（20 号档·2026-11-21）：OS 拖入直写盘是**没走工具层的直调写面**——受限模式（工程不受
    // 信任）⛔ 落盘（openBindingConfig/examples 同款 workspaceWriteTrusted 前置闸；feature 名走
    // t()——英文宿主的受限提示里露脸）。
    if (!workspaceWriteTrusted(t('拖入导入'))) return;
    const written: string[] = [];
    for (const f of files) {
      const final = await uniqueName(destDir, f.name);
      const uri = vscode.Uri.joinPath(destDir, final);
      await writeWithSnapshotFs(uri, f.bytes);   // R280／#179 拖放导入
      written.push(rel(projectRoot(context), uri));
    }
    await ensureDirsMeta(context, written);          // 「目录有部件就有表」与 E6 导入同口径
    if (written.length) refreshAllTrees();
    if (written.length || skipped) {
      void vscode.window.showInformationMessage(t('已拖入 {count} 个文件{extra}。', { count: written.length, extra: skipped ? t('（另有 {count} 个非本域文件已跳过）', { count: skipped }) : '' }));
    }
  };
  const codeDrop = new FileTreeDragAndDrop('verilogViz.codeFiles', ['v', 'sv', 'vh'], moveDropped, writeDropped);
  const sandboxDrop = new FileTreeDragAndDrop('verilogViz.sandboxFiles', ['djs'], moveDropped, writeDropped);

  const treeViewOf = (
    id: string,
    provider: vscode.TreeDataProvider<any>,
    drop?: vscode.TreeDragAndDropController<vscode.TreeItem>,
  ) => vscode.window.createTreeView(id, { treeDataProvider: provider, showCollapseAll: true, ...(drop ? { dragAndDropController: drop } : {}) });
  // F 族：两棵文件树要挂拖拽控制器（构造参数进 TreeViewOptions）
  const codeFilesTv = treeViewOf('verilogViz.codeFiles', codeFilesTree, codeDrop);
  const modulesTv = treeViewOf('verilogViz.modules', moduleTree);
  const hierarchyTv = treeViewOf('verilogViz.hierarchy', hierarchyTree);
  const sandboxFilesTv = treeViewOf('verilogViz.sandboxFiles', sandboxTree, sandboxDrop);
  const sandboxPartsTv = treeViewOf('verilogViz.sandboxParts', sandboxPartsTree);
  const sandboxHierarchyTv = treeViewOf('verilogViz.sandboxHierarchy', sandboxHierarchyTree);
  // #13 P3-c：自建工具清单页（名字/版本/来源/摘除钮＝USER_TOOLS §11）——数据源＝userTools 名册（同一颗源喂
  //   user.listTools 与 sys.listTools 的 userRegistry 段），刷新走名册变动通知点。
  const userToolsTree = new UserToolsTree();
  const userToolsTv = treeViewOf('verilogViz.userTools', userToolsTree);
  // R161 批次六：「编译并查看电路」工具孪生的执行体注入（工具本体注册在 toolsDomain——元数据完备闸扫得到；
  //   ensurePanel 归 activate 域，这里只把"怎么跑"递进去，一把主人与命令面板同颗 compileAndShow）。
  setCompileRunner((c, uri) => compileAndShow(c, uri, ensurePanel));
  context.subscriptions.push(
    codeFilesTv, modulesTv, hierarchyTv, sandboxFilesTv, sandboxPartsTv, sandboxHierarchyTv, userToolsTv,
    // #13 P3-c：摘除钮（清单页行内）——走 executeTool(CALLER_UI)＝审批卡与账全在闸门那边
    //   （R524·W11：CALLER_UI isOwnUi 豁免 ⇒ NOT_APPROVED 到不了这里；拒单/炸单一律 toolFailToast 上脸，
    //    ⛔ 再吞成"点了没反应"）
    vscode.commands.registerCommand('verilogViz.uninstallUserTool', async (item: any) => {
      const name = typeof item?.toolName === 'string' ? item.toolName : '';
      if (!name) return;
      await executeTool(context, CALLER_UI, 'user.uninstallTool', { name }).catch((e) => toolFailToast(t('卸载自建分析工具'), e));
    }),
    // 沙盒层次树的数据源：活动 .djs 文档的子电路实例（customEditors init/edit 时上报）
    onActiveSandboxDocChange(() => sandboxHierarchyTree.refresh()),
    vscode.commands.registerCommand('verilogVisualizer.refreshTrees', refreshAllTrees),
    // 树项点击的两颗落点（trees.ts 的 item.command 引用；⛔ 只引用不注册＝"点了报 command not found"）
    vscode.commands.registerCommand('verilogViz.openModuleAt', (uri, mod) => openAtModule(uri, String(mod))),
    vscode.commands.registerCommand('verilogViz.openFile', (uri) => void vscode.window.showTextDocument(uri)),
    // 右键菜单里的「打开定义」：view/item/context 只递一颗 TreeItem（实参 a——modules 与
    // hierarchy 两张菜单共用本命令）。R526·21 号档 W6：层次树的 TreeItem 现在带 mod（模块
    // 类型名——它的 label 是实例名「u0」，拿 label 搜＝跳不到定义）；ModuleTree 的项没有
    // mod（label 本就是模块名）⇒ 回落 label，旧行为零变化。
    vscode.commands.registerCommand('verilogViz.openModuleItem', (a: any, b: any) => {
      const uri = menuUri(a) ?? menuUri(b);
      const mod = typeof a?.mod === 'string' && a.mod ? a.mod
        : typeof b?.mod === 'string' && b.mod ? b.mod
        : String(b?.label ?? a?.label ?? '');
      if (uri && mod) void openAtModule(uri, mod);
    }),

    // .v → 画布（编译单由这里推；入口＝标题按钮 / Ctrl+F5 / 命令面板带参）
    // 真机实锤（2026-10-18）：view 右键传的是数据节点（Node{uri}），⛔ 当 Uri 直喂——
    //   过 menuUri 三形通吃（explorer 右键＝Uri、标题钮＝无参走活动档、树右键＝Node）。
    vscode.commands.registerCommand('verilogViz.compileAndShow', (arg?: any) => compileAndShow(context, menuUri(arg), ensurePanel)),
    // 标题栏按钮 → 活动画布（Panel 或 custom editor；没人听就静默落空）
    vscode.commands.registerCommand('verilogViz.sim.togglePause', () => void pushToActiveCanvas({ vvh: 'push', op: 'sim', action: 'togglePause' })),
    vscode.commands.registerCommand('verilogViz.sim.stepOnce', () => void pushToActiveCanvas({ vvh: 'push', op: 'sim', action: 'stepOnce' })),
    vscode.commands.registerCommand('verilogViz.exportSvg', () => void pushToActiveCanvas({ vvh: 'push', op: 'export', format: 'svg' })),
    // R144：这三颗也接目录右键实参（menuUri 宽容：标题钮时实参是 view 对象⇒undefined⇒落根）
    vscode.commands.registerCommand('verilogViz.newVerilogFile', (arg: any) => newVerilogFile(context, menuUri(arg)).then(refreshAllTrees)),
    vscode.commands.registerCommand('verilogViz.newSandboxFile', (arg: any) => newSandboxFile(context, (uri) => openDoc(uri), menuUri(arg)).then(refreshAllTrees)),
    vscode.commands.registerCommand('verilogViz.newSandboxFolder', (arg: any) => newSandboxFolder(context, menuUri(arg)).then(refreshAllTrees)),
    vscode.commands.registerCommand('verilogViz.openExamples', () => openExamples(context, (uri) => compileAndShow(context, uri, ensurePanel))),

    // 沙盒树的文件右键（片 5-B：旧 SandboxFileTree 菜单的原生落点；role 存项目根 .verilogviz.json）
    // ⚠ 菜单实参形状宽容（menuUri）：右键来自 view/item/context 时可能是 Uri 也可能是 TreeItem
    vscode.commands.registerCommand('verilogViz.openDoc', (arg: any) => { const uri = menuUri(arg); if (uri) void openDoc(uri); }),
    // 统一调用层批次一：文件命令=「UI（输入框/确认弹窗）+ executeTool 薄壳」；机械体/迁移/审计在工具内，
    // 刷树由 onToolExecuted 订阅统一做（sideEffects≠none），广播在 handler 内——命令层⛔ 再各自刷。
    vscode.commands.registerCommand('verilogViz.renameFile', async (arg: any) => {
      const uri = menuUri(arg); if (!uri) return;
      const name = uri.path.split('/').pop() || uri.fsPath;
      const next = await vscode.window.showInputBox({ prompt: t('重命名'), value: name });
      if (!next || next === name) return;
      await executeTool(context, CALLER_UI, 'fs.rename', { uri: uri.fsPath, newName: next }).catch((e) => toolFailToast(t('重命名'), e));
    }),
    vscode.commands.registerCommand('verilogViz.deleteFile', async (arg: any) => {
      const uri = menuUri(arg); if (!uri) return;
      const name = uri.path.split('/').pop() || uri.fsPath;
      const { isDir, files } = await describeDeletion(context, uri);
      // X7/G6：目录删除的确认要亮出规模（子的规模 + 绑定记录将同葬的警告——不让人盲删）
      const pick = isDir
        ? await vscode.window.showWarningMessage(t('删除目录「{name}」？其中含 {count} 个文件；指向目录内文件的部件记录与绑定将一并清除。', { name, count: files }), { modal: true }, t('删除'))
        : await vscode.window.showWarningMessage(t('删除「{name}」？', { name }), { modal: true }, t('删除'));
      if (pick !== t('删除')) return;
      await executeTool(context, CALLER_UI, 'fs.delete', { uri: uri.fsPath }).catch((e) => toolFailToast(t('删除'), e));
    }),
    vscode.commands.registerCommand('verilogViz.duplicateFile', async (arg: any) => {
      const uri = menuUri(arg); if (!uri) return;
      await executeTool(context, CALLER_UI, 'fs.duplicateFile', { uri: uri.fsPath });
      refreshAllTrees();   // X5：命令体主动张榜（onToolExecuted 也会刷，双保险口径不变）
    }),
    vscode.commands.registerCommand('verilogViz.togglePartRole', async (arg: any) => {
      const uri = menuUri(arg);
      if (!uri) return;
      // 2026-11-08：直调改走工具层（circuits.toggle）——审计/受限模式闸统一过（旧直调两样都缺；
      //  契约 requiresApproval=false⇒零弹窗，行为只差「留账＋受限模式被拦」）。
      await executeTool(context, CALLER_UI, 'circuits.toggle', { uri: uri.fsPath }).catch((e) => toolFailToast(t('翻转部件角色'), e));
      sandboxTree.refresh(); sandboxPartsTree.refresh();
    }),
    // 部件绑定（用户多次强调）：两模式文件右键的「部件绑定…」都走这颗——
    //   .djs ⇒ 解析文档里的子电路实例；.v ⇒ 解析依赖闭包里的子模块；
    //   QuickPick 两级（选实例 → 选部件文件）后写**文档目录层**的 `.verilogviz.json`。
    //   R144「自动兜底显形」：一级列表逐项标注当前生效解析（已录入/自动同名/无来源），
    //   ⛔ 再出现"表看不见、行为却正常"的暗魔法。
    vscode.commands.registerCommand('verilogViz.bindParts', async (arg: any, focusArg?: any) => {
      const uri = bindTargetUri(arg);
      if (!uri) { void vscode.window.showInformationMessage(t('先在文件（.djs 或 .v/.sv/.vh）上右键。')); return; }
      if (!isBindablePath(uri.fsPath)) {
        void vscode.window.showInformationMessage(t('只能在编译域（.v/.sv/.vh）或沙盒域（.djs）文件上打开部件绑定。'));
        return;
      }
      // 层次树行（点击 command 带第二参＝实例名 / 右键传行 Node{label}，本层⛔ 挂文件 uri）
      //   ⇒ 弹窗打开后**定位到那一条**（修用户实锤"点 alu_top 弹到别的、找不到那颗行"）。
      const focus = typeof focusArg === 'string' && focusArg
        ? focusArg
        : (!menuUri(arg) && typeof arg?.label === 'string' ? arg.label : undefined);
      await openBindingPicker(context, uri, focus);
    }),

    // R144「固化绑定」：机械体已上账为 bindings.materialize 工具（批次二）——命令=薄壳+告示。
    // 已录入的条目⛔ 覆盖（手编内容珍贵）；固化后行为不变——变的是"文件说的和画布做的终于对得上"。
    vscode.commands.registerCommand('verilogViz.materializeBindings', async (arg: any) => {
      const uri = bindTargetUri(arg);
      if (!uri) { void vscode.window.showInformationMessage(t('先在文件（.djs 或 .v）上右键。')); return; }
      const docRel = rel(projectRoot(context), uri);
      const r = await executeTool(context, CALLER_UI, 'bindings.materialize', { doc: docRel })
        .catch((e) => { toolFailToast(t('固化自动绑定'), e); return undefined; }) as { done: string[] } | undefined;
      if (!r) return;   // 拒单/炸单已上脸——不再落进「没有需要固化」的谎脸（R524·W11）
      void vscode.window.showInformationMessage(r.done.length
        ? t('已固化 {count} 条自动绑定进该目录的 {file}：{list}', { count: r.done.length, file: META_FILE, list: r.done.slice(0, 3).join('、') }) + (r.done.length > 3 ? '…' : '')
        : t('没有需要固化的自动绑定（未录入的要么已按记录走，要么无同名可解）。'));
    }),

    // R146 绑定完整性·核查：全层枚举「⛔ 表里没录、靠同名兜底」的实例——配置不齐当场可见。
    // 带直达动作：［写全配置］一键落表（等同 complete 命令），［打开配置］直开该层文件。
    // R160 API 层收编：数据动作走 executeTool（bindings.audit/complete 工具），命令＝UI 薄壳；
    //   刷树由 onToolExecuted 订阅、广播在 handler 内——命令层⛔ 再各自刷。
    vscode.commands.registerCommand('verilogViz.auditBindings', async (arg: any) => {
      const uri = bindTargetUri(arg);
      if (!uri || !isBindablePath(uri.fsPath)) { void vscode.window.showInformationMessage(t('先在编译域（.v/.sv/.vh）或沙盒域（.djs）文件上右键。')); return; }
      const docRel = rel(projectRoot(context), uri);
      const { hits } = await executeTool(context, CALLER_UI, 'bindings.audit', { doc: docRel }) as { hits: Array<{ ctx: string; name: string; file: string }> };
      if (!hits.length) { void vscode.window.showInformationMessage(t('「{name}」的绑定配置是完整的：全部子部件实例都有记录（或本就无实例）。', { name: docRel })); return; }
      const sample = hits.slice(0, 4).map((h) => `${h.ctx === docRel ? '' : `${h.ctx}::`}${h.name}→${h.file}`).join('、');
      const act = await vscode.window.showWarningMessage(
        t('「{name}」有 {count} 个子部件实例未录入绑定配置，正靠同名兜底解析：{sample}{more}', { name: docRel, count: hits.length, sample, more: hits.length > 4 ? ' …' : '' }),
        t('写全配置'), t('打开绑定配置'));
      if (act === t('写全配置')) {
        const { written } = await executeTool(context, CALLER_UI, 'bindings.complete', { doc: docRel }) as { written: string[] };
        void vscode.window.showInformationMessage(t('已写全 {count} 条：绑定配置现在是这张电路的完整图景（可打开核对/手改）。', { count: written.length }));
      } else if (act === t('打开绑定配置')) await openBindingConfig(context, uri);
    }),

    // R146 绑定完整性·写全：一键把全层自动命中落进文档目录的 .verilogviz.json
    //（画布上的实时提示条走 doc 消息通道回宿主；这颗命令＝不打开画布也能用，与核查同落表逻辑）。
    // R160 API 层收编：机械体＝bindings.complete 工具（audit+写全+广播），命令只余目标解析与告示。
    vscode.commands.registerCommand('verilogViz.completeBindings', async (arg: any) => {
      const uri = bindTargetUri(arg);
      if (!uri || !isBindablePath(uri.fsPath)) { void vscode.window.showInformationMessage(t('先在编译域（.v/.sv/.vh）或沙盒域（.djs）文件上右键。')); return; }
      const docRel = rel(projectRoot(context), uri);
      const { written } = await executeTool(context, CALLER_UI, 'bindings.complete', { doc: docRel }) as { written: string[] };
      void vscode.window.showInformationMessage(written.length
        ? t('已写全 {count} 条绑定进「{dir}」的 {file}。', { count: written.length, dir: docRel.includes('/') ? docRel.slice(0, docRel.lastIndexOf('/')) : t('项目根'), file: META_FILE })
        : t('无需写全：{name} 的实例解析记录已是完整状态。', { name: docRel }));
    }),

    // 审计通道催落（测试收口/排障手催；正常运行靠 30 行/5 秒批量自动）
    vscode.commands.registerCommand('verilogViz.auditFlush', async () => flushAudit(context)),

    // 协议步⑥：.vv/ 工程骨架初始化（幂等——已有文件一颗不覆，只补缺）
    vscode.commands.registerCommand('verilogViz.initProject', async (arg: any) => {
      // Workspace Trust（2026-11-08）：建 .vv 骨架＝写面——受限模式拦（⛔ 建完报「已初始化」误导）。
      // （R526·W19：feature 名走 t()——英文宿主的受限提示里露脸）
      if (!workspaceWriteTrusted(t('初始化 .vv/ 工程骨架'))) return;
      const r = await initProject(context);
      void vscode.window.showInformationMessage(r.created.length
        ? t('已初始化 .vv/：{created}{kept}', { created: r.created.map((p) => p.split('/').pop()).join(' + '), kept: r.kept.length ? t('（{count} 个已存在，保持原样）', { count: r.kept.length }) : '' })
        : t('工程配置就绪，无需初始化（.vv/project.json 与规则表都在位）。'));
      void arg;
    }),

    // R144 右键补全家（照旧 UI 清单）：复制文件夹（目录右键定位落点，标题钮＝项目根）
    vscode.commands.registerCommand('verilogViz.duplicateFolder', async (arg: any) => {
      const uri = menuUri(arg);
      if (!uri) return;
      await executeTool(context, CALLER_UI, 'fs.duplicateFolder', { uri: uri.fsPath });
      refreshAllTrees();
    }),
    // 导入三分域（X6）：定义在 push 体外的 doImport 工厂（menuUri/refreshAllTrees 闭包共享）
    vscode.commands.registerCommand('verilogViz.importFiles', doImport(['v', 'sv', 'djs'])),
    vscode.commands.registerCommand('verilogViz.importVerilogFiles', doImport(['v', 'sv', 'vh'])),
    vscode.commands.registerCommand('verilogViz.importSandboxFiles', doImport(['djs'])),
    // R344（用户硬尺②）：`verilogViz.agent.pickBackend`（命令面板那颗「挑后端」）随扩展侧 agent 面整颗摘除——
    // 扩展⛔ 自带 AI 交流框；`verilogViz.agent.backend` 那颗**设置键**照旧在册（桌面壳读它，折叠主人 shared/hostConfig.ts）。
    // C9「移动到…」：QuickPick 选目标目录（含「项目根」）→ fs.move 工具（(n) 去重 + G1 随迁）
    vscode.commands.registerCommand('verilogViz.moveTo', async (arg: any) => {
      const uri = menuUri(arg);
      if (!uri) { void vscode.window.showInformationMessage(t('先在文件/目录上右键再选「移动到…」。')); return; }
      const dirs = await scanDirChoices(context);
      const pick = await vscode.window.showQuickPick(
        dirs.map((d) => ({ label: d.rel || t('项目根（磁盘顶层）'), description: d.rel || undefined, dir: d })),
        { placeHolder: t('移动到哪个目录？（绑定记录随迁）') },
      );
      if (!pick) return;
      await executeTool(context, CALLER_UI, 'fs.move', { src: uri.fsPath, destDir: pick.dir.uri.fsPath }).catch((e) => toolFailToast(t('移动到…'), e));
    }),
    // C10/C11：工具层管剪贴板/定位，命令层只管告示（根相对口径在告示里同亮）
    vscode.commands.registerCommand('verilogViz.copyPath', async (arg: any) => {
      const uri = menuUri(arg); if (!uri) return;
      const r = await executeTool(context, CALLER_UI, 'fs.copyPath', { uri: uri.fsPath }) as { path: string };
      void vscode.window.showInformationMessage(t('已复制路径：{rel}（绝对＝{abs}）', { rel: rel(projectRoot(context), uri), abs: r.path }));
    }),
    vscode.commands.registerCommand('verilogViz.revealInOS', (arg: any) => {
      const uri = menuUri(arg);
      if (uri) void executeTool(context, CALLER_UI, 'fs.revealInOS', { uri: uri.fsPath });
    }),

    // R137：「打开绑定配置」——目录级 .verilogviz.json 直开原生编辑器（无则建空表）。
    // 入口：树文件/文件夹右键、explorer .djs/.v 右键、命令面板。手改保存 → watcher 广播回灌画布。
    vscode.commands.registerCommand('verilogViz.openBindingConfig', async (arg: any) => {
      const uri = bindTargetUri(arg);
      await openBindingConfig(context, uri ?? null);
    }),

    // ⛔ 让人去猜"文件落在哪"：这颗命令直接开那个目录，并把路径抄进剪贴板（真机点验第 4 格要用）
    vscode.commands.registerCommand('verilogVisualizer.revealProjectDir', async () => {
      const root = projectRoot(context);
      try { await vscode.workspace.fs.createDirectory(root); } catch { /* 已存在也算成功 */ }
      try { await vscode.commands.executeCommand('revealFileInOS', root); } catch { /* 某些平台不支持 ⇒ 下面仍给路径 */ }
      await vscode.env.clipboard.writeText(root.fsPath);
      void vscode.window.showInformationMessage(t('项目根目录：{path}（路径已复制）', { path: root.fsPath }));
    }),
  );

  // 统一调用层联动：任何 fs.* 工具成功执行 ⇒ 有副作用的刷六树（命令层⛔ 再各自刷；广播在 handler 内）
  context.subscriptions.push(onToolExecuted(({ toolId, review }) => {
    if ((loadApiContract().tools[toolId]?.sideEffects ?? 'none') !== 'none') refreshAllTrees();
    if (review) void broadcastWriteReview(review);
  }));

  // 树的刷新时机（trees.ts 头注释承诺的那三条）：
  //   ① 工作区里 .v/.sv/.vh/.djs 的增删改 ⇒ 三棵树都重建（模块树读 .v、沙盒树读 .djs）
  //   ② 打开/切换文件夹 ⇒ 项目根换了，三棵树的数据源整体换轨
  //   ③ 活动编辑器变化 ⇒ 层次树的根跟随当前 .v 文件
  // X2（2026-10-17）：`**/*.v` 一颗挡不住 .sv——改名/新建 .sv 不自动刷新的窟窿补上三域各自一颗。
  // 片 C2 起这一排 glob 由 `verilogDomain` 从两颗域界**生成**（在这里再列一遍扩展名＝第三份主人）。
  for (const glob of [...watcherGlobs(), '**/.verilogviz.json']) {
    const watcher = vscode.workspace.createFileSystemWatcher(glob);
    // R525（W4/W10）：三臂全走防抖折流（风暴折 trailing 一发）＋六树一把刷（KB 副标随存盘动）
    watcher.onDidCreate(refreshTreesDebounced);
    watcher.onDidChange((uri) => {
      refreshTreesDebounced();
      // R160（批1问题H）：外部改盘（agent/Write 直写 .v）⛔ 走编辑器保存事件——此前诊断永远挂旧账。
      //   闭包内的 .v 盘变更补同一脚重编译（lastJob 不在＝从未编译 ⇒ recompileOnSave 自带守卫）。
      // X10（20 号档）：编译泵 void 调用点补 .catch——ensurePanel 造板失败上脸，⛔ unhandledRejection 零感知。
      // X10（20 号档）：编译泵 void 调用点补 .catch——ensurePanel 造板失败上脸，⛔ unhandledRejection 零感知。
      void recompileOnExternalChange(context, uri, ensurePanel).catch((e) => {
        void vscode.window.showErrorMessage(t('自动重编译失败：{err}', { err: toolErrText(e) }));
      });
      if (glob.includes('verilogviz')) broadcastBindingsChanged();
    });
    watcher.onDidDelete(() => { refreshTreesDebounced(); if (glob.includes('verilogviz')) broadcastBindingsChanged(); });
    context.subscriptions.push(watcher);
  }
  // R160 假 API 案（真宿主 harness 实锤）：这里曾插过一颗 `workspace.onDidFilesChange`——
  //   **该 API 在 extHost 公开面上不存在**（src 与 out/ 双查无；台架桩是我写的假件，自证陷阱又咬一口）。
  //   更险的是它**炸在 activate 中段**：抛错点之前的命令/watcher 照常注册＝扩展"半活"假象
  //   （上屏 H 闭环全过），抛错点之后的改名/删除迁移监听⛔ 挂上＝X 修复静默失踪。
  //   外部改盘重编译的真根因是**闭包收缩死锁**（bindingRefs 射程集已修，watcher.onDidChange 本就触发）。
  // R160（批3问题X）：Explorer 的 F2 改名/Del 删除走 workbench 原生编辑，⛔ 经过扩展的 fs.* 工具
  //   ⇒ 此前绑定账完全不知情（真机实锤：adder.v→adder2.v 根表仍指旧名）。补两颗监听：
  //   盘上搬家 workbench 已做完，这里只补 G1 迁移 + 刷树广播（与 fs.rename/fs.delete 同一把账）。
  context.subscriptions.push(
    vscode.workspace.onDidRenameFiles(async (e) => {
      for (const { oldUri, newUri } of e.files) {
        try { await migrateAfterExternalRename(context, oldUri, newUri); } catch { /* 单颗失败不拦整批 */ }
      }
      refreshAllTrees(); broadcastBindingsChanged();
    }),
    vscode.workspace.onDidDeleteFiles(async (e) => {
      for (const uri of e.files) {
        try { await migrateAfterExternalDelete(context, uri); } catch { /* 同上 */ }
      }
      refreshAllTrees(); broadcastBindingsChanged();
    }),
  );
  // 协议⑤：工程层 .vv/api.json 契约覆盖（只收窄/只关开关；固有属性越权＝整份拒）。
  // ⚠ 这一拍现在只为两件事：**开机把"被拒的原因"说给用户听**＋**给下面那颗桥决定开不开门排队**（R242／#174）。
  //   判定用的生效账＝每一发决策头上 `refreshApiContract` 现读（`executeTool` 与文档通道那颗写面），
  //   ⛔ 再在这里写"改档要重载窗口"那一类话（卷首禁项）。
  void refreshApiContract(context).then((rejects) => {
    if (rejects.length) {
      void vscode.window.showWarningMessage(t('API 工程覆盖被拒绝：') + rejects.join('；') + t('（已沿用默认账）'));
    }
  }).catch(() => { /* 读不到工程覆盖＝默认账，常态 */ }).then(() => {
    // 批次三 A 案：MCP 活编辑器桥——契约落定后才决定开不开门（surfacesGlobal.mcp 且开了文件夹）。
    // 闸/账/HITL 全在 executeTool（caller 传输固化＝mcp/agent/非交互），本行只负责起收。
    void startMcpBridge(context)
      .then((d) => markActivated(d ? 'bridge:listening' : 'bridge:off'))
      .catch(() => markActivated('bridge:error'));
  });

  // 协议⑨闸③：工程授权档案 .vv/api.grants.json（可选提交；缺席＝闸不生效）。
  // ⚠ 这一拍**只为开机就把坏档说给用户听**（弹窗会消失，所以同一句还留在 `sys.selfCheck` 的 notes 里）；
  //   判定吃的那份折结果＝每一枪在 `executeTool` 头上现读（R240／#116 余下半）——改完档案下一枪即生效，
  //   ⛔ 再在这里写"要重载窗口"那一类话（本仓卷首禁项：请用户重启＝缺陷）。
  void freshGrants(context).then((g) => {
    if (g.notes.length) {
      void vscode.window.showWarningMessage(t('API 授权档案告警：') + g.notes.join('；') + t('（该条不生效，详见 .vv/api.grants.json）'));
    }
  }).catch(() => { /* 读档案失败＝无闸；闸 1/2 照办 */ });

  // Workspace Trust 可见性（2026-11-08 用户拍板）：受限模式挂状态栏常驻牌——用户随时看得见
  // 「为什么写/执行被拦」，点击直达「管理工作区信任」；受信任＝不挂（⛔ 常态噪音）。
  // 授予后即时摘牌（工具闸本就逐枪现读 isTrusted＝授予即放行）；通知首拦那颗在 toolRegistry。
  if (!vscode.workspace.isTrusted) {
    const trustBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 90);
    trustBar.text = t('$(shield) 受限模式');
    trustBar.tooltip = t('当前工作区未受信任：写操作与执行已禁用（只读面照常）。点击管理工作区信任。');
    trustBar.command = 'workbench.trust.manage';
    trustBar.show();
    context.subscriptions.push(trustBar);
    context.subscriptions.push(vscode.workspace.onDidGrantWorkspaceTrust(() => trustBar.dispose()));
  }

  // M7 归一清扫（一次性、幂等）：盘上 `x.djs.djs` 裁尾 + 各层绑定表值归一写回（前缀键随迁）。
  // 后台跑不拦 activate；零改动不打扰（有改动才广播+轻报）——第二遍起必然静默。
  // Workspace Trust（2026-11-08）：受限模式**整颗跳过**——它会给敌工程写表（激活期未经同意的写）。
  if (vscode.workspace.isTrusted) void normalizeBindingsDisk(context).then((r) => {
    if (!r.files.length && !r.tables.length) return;
    broadcastBindingsChanged(); refreshAllTrees();
    void vscode.window.showInformationMessage(
      t('绑定盘归一：{files} 个双后缀文件已裁尾、{tables} 张配置表值已归一（记录语义不变）。', { files: r.files.length, tables: r.tables.length }));
  }).catch(() => { /* 后台清扫失败不拦启动；表值读取侧本就归一，功能不受阻 */ });
  context.subscriptions.push(
    vscode.workspace.onDidChangeWorkspaceFolders(() => {
      // R525（21 号档 W9）：换根＝树数据源整体换轨——六树一把刷（refreshAllTrees 自己立的账；
      //  旧形只刷三棵，codeFiles/sandboxParts 显示旧工程的文件清单与 KB 副标）
      refreshAllTrees();
      // 换工程＝同进程换根（⛔ 重启 host）：工程级 user.* 只认旧根的盘——清场后按新根重装，
      // ⛔ 让新工程的 agent 调到旧工程的工具（P1-① 同族；会话级留册＝生命周期是窗口不是工程）。
      resetProjectTools();
      resetCompilePanelForRootSwitch();   // 同族第四颗：旧根的「最近编译单」元数据不能漏到新工程的查询臂
      // 同族第五颗（2026-11-08 换根口径对账）：MCP 桥换根重 ensure——旧根管退役＋新根三闸重判
      // （⇔ 桌面 claim_bridge；旧形 activate 一起定终身＝移除/重排第一颗文件夹后老管替新根回话）。
      void restartMcpBridgeForRootSwitch(context);
      void loadUserToolsAtStartup(projectRoot(context).fsPath, appendHostLog)
        .catch((e) => appendHostLog(`[user.*] 换工程重装整批失败：${String((e as Error)?.message ?? e)}\n`));
    }),
    vscode.window.onDidChangeActiveTextEditor((ed) => { hierarchyTree.refresh(); trackLastTextEditor(ed?.document.uri); }),
    // 设置（contributes.configuration）改了 → 所有活画布各自 patch
    vscode.workspace.onDidChangeConfiguration((e) => {
      // R344（用户硬尺②）：`verilogViz.agent.backend` 改了当场换后端那一拍随扩展侧 agent 运行时摘除——
      // 扩展壳已无 agent 面在跑（运行时 `agentRuntime.ts` 删），那颗设置键的消费者只剩桌面壳（`agent.rs::effective`）。
      if (e.affectsConfiguration('verilogViz') || e.affectsConfiguration('editor.fontSize')) broadcastConfigChanged();
    }),
    // `.v` 保存 → 画布开着就自动重编译（verilogViz.compile.autoRecompile，默认开）
    // X10（20 号档）：同族第二颗 void——理由同上（⛔ unhandledRejection）。
    vscode.workspace.onDidSaveTextDocument((doc) => {
      if (!doc) return;
      void recompileOnSave(context, doc, ensurePanel).catch((e) => {
        void vscode.window.showErrorMessage(t('自动重编译失败：{err}', { err: toolErrText(e) }));
      });
    }),
  );
  // R665：扩展壳检查更新（ext-v 线·宿主命令）——与桌面 v* 线分账，纯判据吃 shared/updateLines。
  registerUpdateCheckCommand(context);
  markActivated('commands-watchers');
  // R344（用户硬尺②）：启动时从设置吃后端那一拍随扩展侧 agent 运行时摘除——
  // 扩展壳已无 agent 运行期；`verilogViz.agent.backend` 的运行期消费者只剩桌面壳（`agent.rs::effective_with`）。

  // `.djs` 电路文档 = custom editor（双击即开交互画布，原生软盘保存）
  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(DOC_VIEW_TYPE, new VvDocProvider(context), {
      webviewOptions: { retainContextWhenHidden: true },
    }),
  );
  markActivated('editors');

  if (vscode.window.registerWebviewPanelSerializer) {
    vscode.window.registerWebviewPanelSerializer(VIEW_TYPE, {
      async deserializeWebviewPanel(panel) {
        currentPanel = panel;
        wirePanel(context, panel);
      },
    });
  }
  markActivated('serializer');
  // 开发宿主（官方 flag `--extensionDevelopmentPath`，或 F5）与**我们自己的二进制**里直接把窗口弹出来：
  // 被别人安装的扩展⛔ 抢着开——那是别人的编辑器。规则本体在 `./startupPolicy.ts`（无 vscode 依赖，可无头判）。
  if (shouldAutoOpen({
    extensionMode: context.extensionMode,
    developmentMode: vscode.ExtensionMode.Development,
    builtIntoThisApp: isBuiltIntoThisApp(context.extensionUri.fsPath, vscode.env.appRoot),
    envFlag: process.env[AUTOOPEN_ENV],
  })) {
    void openPanel(context);
  }
  markActivated('done');       // 同步体跑完＝活到底（桥等异步补点排在 done 之后，登记簿语义见 activationTrail）
}

/** X11（20 号档）：deactivate 不再是空体——关窗/停用那一刻，内存审计缓冲（30 行/5s 阈值）补一发催落盘：
 *  agent 打一发写盘→5s 内关窗＝那次写盘没账的丢行窗由此关上。返回 thenable＝宿主会等它（写入窗口争取到）。 */
export function deactivate(): Thenable<number> {
  return flushAudit().catch(() => 0);
}

/* ============ 编译画布 Panel（空态引导；编译单由 compilePanel 推） ============ */

function openPanel(context: vscode.ExtensionContext): vscode.WebviewPanel {
  const column = vscode.window.activeTextEditor?.viewColumn ?? vscode.ViewColumn.One;
  if (currentPanel) { currentPanel.reveal(column); return currentPanel; }
  const panel = vscode.window.createWebviewPanel(
    VIEW_TYPE,
    'Verilog Visualizer',
    { viewColumn: column, preserveFocus: false },
    {
      enableScripts: true,
      // 画布与仿真循环在后台：切到别的编辑器⛔ 停表（retainContext 一关，回来就是重新加载、电路没了）
      retainContextWhenHidden: true,
      localResourceRoots: webviewRoots(context),
    },
  );
  currentPanel = panel;
  wirePanel(context, panel);
  return panel;
}

function wirePanel(context: vscode.ExtensionContext, panel: vscode.WebviewPanel) {
  const webview = panel.webview;
  hostState.panelOpen = true;   // R160 批次四（P10）：两条装载路（新开/重启恢复）都过这颗——ctxSnapshot 的 panel.open 只认这里

  // 释放登记**必须两条装载路都做**（新开 = openPanel，窗口重启 = serializer）。
  // 加 `=== panel` 守卫：旧面板的 dispose ⛔ 抹掉新面板的登记。
  // R524（21 号档 W13）：装载竞态旗——`WebviewPanel` 公开面没有 `disposed` 属性（@types/vscode 实证），
  //   面板关闭的唯一官方信号就是这颗 dispose 事件；装载 IIFE 在 await 复苏后要先看它
  //   （用户在 index.html 还没读完时关面板＝常态：慢盘/网络盘/大 html——旧形照旧写 html＋
  //   setActiveCanvas＋registerWebviewSink ＝给一颗死面板登记活画布，消息路由进坟里）。
  let panelDisposed = false;
  panel.onDidDispose(() => {
    panelDisposed = true;
    if (currentPanel === panel) { currentPanel = undefined; hostState.panelOpen = false; }
    clearActiveCanvas(webview);
    unregisterWebviewSink(webview);
  }, null, context.subscriptions);

  (async () => {
    const html = await loadWebviewHtml(context, webview, 'index.html');
    if (panelDisposed) return;   // W13：面板已关——不再写 html/登记画布（沉 sink 的僵尸登记）
    webview.html = html ?? `<!DOCTYPE html><html lang="zh-CN"><body style="font-family:var(--vscode-font-family);padding:2em">
      找不到前端构建产物。<br><br>
      先跑 <code>pnpm build</code>（产出 <code>dist/index.html</code> 与 <code>dist/doc.html</code>），开发态即可直接打开；
      打包分发时再跑 <code>pnpm webview:sync</code> 把产物复制进 <code>extension/webview/</code>。
    </body></html>`;
    setActiveCanvas(webview, 'panel');
    registerWebviewSink(webview);
  })().catch((e) => {
    if (panelDisposed) return;   // 面板已关＝这次装载没人等（不拿"打不开"吓活人）
    void vscode.window.showErrorMessage(t('打不开 Verilog 可视化窗口：{err}', { err: String(e instanceof Error ? e.message : e) }));
  });

  panel.webview.onDidReceiveMessage(async (msg: any) => {
    if (!msg || typeof msg.vvh !== 'string') return;
    // 画布就绪握手（首编译推送被丢的修法，与 doc ready 同族）：ready → 补推挂起的编译单
    // X10（20 号档）：同族第三颗 void——补推失败（入口档已删/改名）上脸，⛔ 静默。
    if (msg.vvh === 'push' && msg.op === 'ready') {
      void flushPendingCompile(context, panel).catch((e) => {
        void vscode.window.showErrorMessage(t('补推挂起的编译单失败：{err}', { err: toolErrText(e) }));
      });
      return;
    }
    // R502 A1：画布回执（sim.* 六颗的回程路）——vvh='res' 的信封 ⛔ 走 dispatch，递进 canvasAck
    // 等待表（deliver 自滤 op='canvasAck'＋非空 id；panel 线上行只此一族会发 res）。
    if (msg.vvh === 'res') { deliverCanvasAck(msg); return; }
    if (msg.vvh !== 'req' || typeof msg.id !== 'string') return;
    // 回包形状（含被闸拦下时那串 `trace`）只有一份主人——见 dispatch.ts 的 dispatchAndReply。
    await dispatchAndReply(context, (m) => { void webview.postMessage(m); }, msg);
  }, null, context.subscriptions);
}

/* ============ 小工具 ============ */

// R276／#179：`workspace.fs` → `FsLike` 那颗进路只许一颗主人，住在 `extension/src/dispatch.ts` 的 `vscodeFs`。
// 旧形这里另抄了一份逐字相同的 `vscodeFsLike`（＝"同一形状各挂一条线"）：符号链接记号那一族当初就是两边各改一遍才凑齐的。
