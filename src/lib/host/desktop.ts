/**
 * 桌面壳文件桥调用点（R161）：方法名集中此文件——vscodeShell 的「前端调用表」读本文件为第三源，
 * Home/DocApp ⛔ 自行拼字符串调这颗方法（调用面漂移＝桌面壳静默 404）。
 */
import { rpc, bytesToBase64 } from './vscodeHost';
import type { AgentBackend, AgentConfig, AgentTestConnectionResult } from './agentHost';
// 解耦刀2：五颗 dock/ingress 装配归位 src/app/hostDockBoot.ts（桥层反向 import 消费层＝depgraph 实测 2 环病根；「模块加载即装」纪律由 boot 聚合器承接，防漏装面改由三窗接线钉＋反钉看住）。

/** R172：两颗列表都带"一共几颗/帽有没有咬下去"。⚠ 页面那句"共 {n} 份""只读出前 {m} 份"只许读这两颗键，
 *  ⛔ 由卡片数自己算（卡片数＝首页画得下几颗，与工程里有几颗是两件事）。 */
export interface DocsList { docs: string[], total: number, truncated: boolean }
export function bridgeListDocs(): Promise<DocsList> {
  return rpc<DocsList>('listDocs', {});
}
export function bridgeOpenDoc(path: string): Promise<{ opened: string }> {
  return rpc<{ opened: string }>('openDoc', { path });
}
/** 新建一份**工程里的** .djs 并当场打开（桌面壳没有宿主资源管理器，工程为空时这是唯一一条真文件起步路）。 */
export function bridgeNewDoc(name: string): Promise<{ opened: string }> {
  return rpc<{ opened: string }>('newDoc', { name });
}
/** ?open=<relpath> 参数（home→doc.html 的交接口）；无则 null。 */
export function openParam(): string | null {
  const m = /[?&]open=([^&]+)/.exec(location.search);
  if (!m) return null;
  try { return decodeURIComponent(m[1]); } catch { return null; }
}

/* ── R164 桌面编译通路的两个原语（闭包引擎搬到 `shared/` 之后，宿主只欠这两颗 fs 能力）──────
 * 为什么要它们：`{vvh:'push',op:'compile'}` 那颗推送只有 VS Code 的编译面板会发（编辑器标题栏的
 * 「编译并查看电路」），桌面壳⛔ 那颗按钮 ⇒ 独立桌面上"编译 Verilog"⛔ 发生过（PRODUCT_FORM §4#12）。
 * 修法不是往 Rust 里再写一遍闭包/绑定/`.djs` 转换（第三份实现＝本项目反复登记的那一族），
 * 而是画布吃 `shared/compileClosure.ts` 那颗同一份引擎，把 fs 接到这两颗 RPC 上。 */
export interface SourcesList { sources: string[], total: number, truncated: boolean }
/** `readSource` 的回包形状。⚠ 这颗必须写成命名接口：泛型实参里的 `{ name: string; content: string }`
 *  带分号，而 vscodeShell 那颗「前端调用表」尺用的是 `rpc\b[^;]*?\('方法名'` ——分号会把抽取截断，
 *  于是宿主名册上多出一颗"没人调"的方法而闸门⛔ 看不见（本批第一跑就是这么红的）。 */
export interface SourceBody { name: string, content: string }
/** 工程编译域源码清单（域界主人＝`shared/verilogDomain.ts`：.v/.sv/.vh）。 */
export function bridgeListSources(): Promise<SourcesList> {
  return rpc<SourcesList>('listSources', {});
}
/** 读一份源码/部件正文（闭包引擎的 `readText` 接口）。射程与字节帽由宿主守：越界/缺档/超帽都抛，⛔ 回空串。 */
export function bridgeReadSource(path: string): Promise<SourceBody> {
  return rpc<SourceBody>('readSource', { path });
}
/** `readSources` 的回包形状（批量读源——一枪 N 份；failed 逐颗折叠⛔ 整批毙）。命名 interface 同 SourceBody 纪律。 */
export interface SourcesBatch { files: { name: string, content: string }[], failed: { name: string, error: string }[] }
/** 批量读源（2026-11-08 性能批①·闭包引擎的 `readTexts` 接口）：一枪 N 颗摊掉逐颗回路
 *  （真机显微串行 p50 9.8ms/枪 ⇒ 闭包 N 颗＝N×10ms 纯开销）。回包 Map<根相对名, 正文|null>——
 *  failed/缺席＝null＝与 readText 抛同款下落（引擎折 bindingErrors 同规⛔ 双尺）。 */
export async function bridgeReadSources(paths: string[]): Promise<Map<string, string | null>> {
  const r = await rpc<SourcesBatch>('readSources', { paths });
  const m = new Map<string, string | null>();
  for (const f of r.files) m.set(f.name, f.content);
  for (const f of r.failed) m.set(f.name, null);
  return m;
}

/* ── R441／#205（sys.ctxSnapshot 交真相）：工作台→宿主上下文上行面 ─────────────────────
 *  修的谎：桌面工作台在场而宿主对 agent 恒答「什么都没有」（activeEditor/lastTextUri/
 *  visibleTabs 恒 null/[]）。三面形状镜像扩展壳真相（extension/src/toolsDomain.ts——两壳
 *  同键同语义）；路径推**根相对**（rpc 实参纪律），宿主折绝对斜杠形（与 activeSandboxDoc.name 同形）。 */
/** 上行载荷三面（命名 interface——泛型实参⛔ 带分号会截断 vscodeShell「前端调用表」尺的抽取，先例＝SourceBody）。 */
export interface WorkbenchCtxReport {
  /** 活动源码格（根相对）＋语言——null＝活动格不是源码格/无活动格（VS Code activeTextEditor 同语义，⛔ 粘性）。 */
  activeEditor: { path: string; languageId: string } | null;
  /** 粘滞最近源码格（根相对）——null＝本会话还没开过源码格（workbenchFocus 同款粘性：非 src 格抢焦点不清）。 */
  lastTextUri: string | null;
  /** 页签面（全组逐格）：label＝剥 `● ` 脏前缀、kind＝'editor'|'custom:verilogViz.doc'|'other'、active＝活动格。 */
  visibleTabs: { label: string; kind: string; active: boolean }[];
}
/** 工作台上下文上行（fire-and-forget——上行失败静默，下一拍 dockview 事件照补；⛔ 阻 UI 等宿主回执）。
 *  `null`＝工作台离场清槽（卸载/换根——旧上下文留宿主＝下一发 ctxSnapshot 报过期假话）。 */
export function bridgeReportWorkbenchContext(ctx: WorkbenchCtxReport | null): void {
  void rpc('reportWorkbenchContext', ctx).catch(() => { });
}

/** `writeTextFile` 回包（命名 interface——泛型实参⛔ 带分号会被「前端调用表」那把尺的抽取截断，先例＝SourceBody 注）。
 *  `snapshot`＝这一盖留的第几版（新建＝null）；两壳同一颗实现体，桌面 Rust 与本壳 dispatch 都交这颗（R294／#193）。 */
export interface WriteReceipt { path: string, bytes: number, created: boolean, replacedBytes: number | null, snapshot: number | null }
/** `status` 回包（命名 interface——泛型⛔ 带分号，先例＝SourceBody/WriteReceipt）。 */
/** 工程 `.vv/api.json` 在桌面上折出来的那段读数（R200／#116）。`narrowed` 的口径＝**生效字段变了**，⛔ 等于"文件在场"。
 *  `readError`（R434／#204）＝三态的第三态：那份档在盘上而读不动（权限／被占用／它是颗目录）时交事实串，
 *  其余两态交 `null`。两壳同键名（桌面 `gates::summary`・扩展壳 `apiSurface.apiOverrideSnapshot`），⛔ 用 `undefined`
 *  ——JSON 里那颗键整颗消失＝两壳键集分岔，`rpcReplyFaces` 那把成对尺当场红。 */
export interface OverlayReadout { present: boolean; narrowed: boolean; rejects: string[]; closedSurfaces: string[]; readError: string | null }
export interface GrantsReadout { present: boolean; active: boolean; boundSubjects: string[]; notes: string[]; readError: string | null }
/**
 * 审计通道现状（R200／#117）：字段名与扩展壳 `apiAudit.ts::auditChannelState()` 逐字同套。
 * ⚠ 两颗⛔ 同义，读的人要分得开：桌面一枪一行直写、⛔ 内存缓冲⇒`pending` 恒 0（同形⛔ 同语义）；
 * `ready` 只答"账目录此刻在不在盘上"——扩展壳那颗答的是"工程开户没开户（⛔ 开户＝整条通道静默）"。
 */
export interface AuditReadout { ready: boolean; pending: number; lost: number; lastError: string | null }
/**
 * agent 后端读数（R200／#115）：`backend`＝现在真正在答的那颗（此前面板⛔ 从不知道，只会写"AI:"），
 * `rows`＝名册与这台机器的可用性，来自**唯一真源** `shared/agentBackends.json`（两壳同一份）。
 * ⚠ `row.label`/`row.why` 是名册里的**数据**（⛔ 由 `t()` 翻，与契约的 title 同一口径）；
 *    `apiKeyPresent` 只说"填了没有"——密钥原值⛔ 上屏也⛔ 进账（与 `argsDigest` 同一条底线）。
 */
export interface AgentRowReadout { id: string; label: string; bin: string; envKey: string; available: boolean; why: string }
export interface AgentReadout { backend: string; model: string | null; apiKeyPresent: boolean; baseUrl?: string | null; permissionMode?: string | null; rows: AgentRowReadout[] }

export interface ShellStatus { shell: string, gatesPresent: boolean, bridgeListening: boolean, pendingApprovals: number, override?: OverlayReadout, grants?: GrantsReadout, audit?: AuditReadout, agent?: AgentReadout,
  /** R200／#157：现在开的**哪颗目录**（桌面＝生效工程根・扩展壳＝工作区文件夹），两壳同键各报自己的真值。
   *  R666b（D5）：桌面 `noProjectChosen` 档报 `null`——首启没选工程时⛔ 拿 exe 安装目录冒充工作区。 */
  projectRoot?: string | null,
  /** 那颗目录是怎么被选中的：`launchedWith`／`lastProject`／`noProjectChosen`／`swappedIn`（桌面）或 `workspaceFolder`（扩展壳）；认不到的值界面照原文念出来。 */
  projectRootSource?: string }
/**
 * R199／#116：`getConfig` 回包里"这批值从哪来、哪几颗没认"那四颗（桌面首页要说这句）。
 * 命名 interface 的理由同 `SourceBody`（泛型实参带分号会截断「前端调用表」那把尺的抽取）。
 * `sourceKind` 四档＝`project-file`（工程那份文件）／`host-settings`（vscode 设置）／`defaults`（还没有工程配置文件）／`unreadable`（读不成）。
 */
export interface ConfigProvenance {
  sourceKind?: 'project-file' | 'host-settings' | 'defaults' | 'unreadable';
  sourcePath?: string | null;
  sourceError?: string | null;
  ignored?: Array<{ key: string, why: 'type' | 'range' | 'enum' | 'unknown' }>;
  /**
   * R200／#120 前半：同一颗 `getConfig` 回包里那些**当前值**也钉进类型（此前类型只写出处四颗，
   * 值是靠 `HostConfig` 另一条路读的 ⇒ 那块只读面板一次问两颗出口会拼出两份真值）。
   * 全用可选：⛔ 在这里补默认值（默认由宿主交，界面念"没读到"就完了——#116 那颗假权威的反面）。
   */
  compile?: Partial<{ topModule: string; yosysOptions: string; noFlatten: boolean; noOpt: boolean; autoRecompile: boolean; timeoutMs: number }>;
  sandbox?: Partial<{ gridSize: number; showGrid: boolean; snapToGrid: boolean; wireStyle: string; defaultBits: number; autoStartSim: boolean; simSpeedMs: number; foldConstants: boolean }>;
  bindings?: { policy: string };
  /** 束12 那颗新键：`verilogViz.agent.backend` 的当前值（名单主人＝`shared/agentBackends.json`） */
  agent?: { backend: string };
  editorFontSize?: number | null;
  /**
   * R200／#158：`verilogViz.language` 那颗键的**原始值**（两壳同键各报自己的事实・没写＝null）。
   * ⚠ 这里⛔ 判断——取舍只许住 `shared/languageOwner.ts`（Rust 再写一份折法＝#147/#154 那族"两套真值"回来）。
   * 桌面壳的前端在**渲染前**读它（`src/lib/host/locale.ts::bootLocale`）；扩展壳那条线走 `<meta name="vv-locale">`。
   */
  languageRaw?: string | null;
}
export function bridgeConfigProvenance(): Promise<ConfigProvenance> {
  return rpc<ConfigProvenance>('getConfig', {});
}
/**
 * R203 第 21 颗：就地改一颗 verilogViz 设置（#155 后半）。写前验证在宿主的折叠主人——
 * 类型/名单/上下限不合＝拒单带 why；回包＝新鲜 getConfig 同形（出处/当前值/没认一并刷新，
 * 一次往返连"改完念新值"都带上，⛔ 再发一枪 getConfig）。
 */
export function bridgeUpdateConfig(key: string, value: string | number | boolean): Promise<ConfigProvenance> {
  return rpc<ConfigProvenance>('updateConfig', { key, value });
}
/** compileLogSnapshot 回包（R202 第 20 颗；命名 interface，先例＝SourceBody/WriteReceipt/ShellStatus）。 */
export interface CompileLogSnapshot { log: string, problems: unknown[], archivedAt: number | null, note?: string }
/** 读编译留档（桌面宿主侧 .vv/logs）：束2 的 CanvasApp 起手还原吃这颗。 */
export function bridgeCompileLogSnapshot(): Promise<CompileLogSnapshot> {
  return rpc<CompileLogSnapshot>('compileLogSnapshot', {});
}

/** 读壳的姿态（R195 第 19 颗）：角标那句的数据源。⛔ 轮询——每读进账；刷新由事件驱动。 */
export function bridgeStatus(): Promise<ShellStatus> {
  return rpc<ShellStatus>('status', {});
}

/** 审批回执（R163-C 第 18 颗）：浮卡上的人结论送回桥线程。摘不到在途颗＝NOT_FOUND 抛（卡自收）。 */
export function bridgeAgentApproval(approvalId: string, approved: boolean): Promise<{ resolved: boolean }> {
  return rpc<{ resolved: boolean }>('agentApproval', { approvalId, approved });
}

/** 三选一卡的回执（§2.3 第二梯队·工程外三档）：同一颗 RPC 的 `choice` 键（session/permanent/deny）。 */
export function bridgeAgentApprovalChoice(approvalId: string, choice: string): Promise<{ resolved: boolean }> {
  return rpc<{ resolved: boolean }>('agentApproval', { approvalId, choice });
}

/** 把整段正文写进工程内一档（桌面桥）：六道拒单与扩展壳 fs.writeTextFile 同一实现体（R163-A）。 */
export function bridgeWriteTextFile(path: string, content: string, overwrite?: boolean): Promise<WriteReceipt> {
  return rpc<WriteReceipt>('writeTextFile', { path, content, ...(overwrite === undefined ? {} : { overwrite }) });
}

/** R666c（c3・另存为）：把一段正文交**宿主原生另存框**落盘——复用画布导出那颗在册方法
 *  （桌面 dispatch `saveExportFile` ⇒ `save_export_ui_at`：pick_export + write_with_snapshot +
 *  record_landing，两壳同形・⛔ 新命令名〔调用表/契约零漂移〕）。5 分钟超时＝等用户点框
 *  （vscodeHost.saveExportFile 同款口径）；回包 savedAs＝落点显示名（根内相对名/根外绝对路径——
 *  export_display_name 那颗主人），cancelled＝正常下落⛔ 报成错。 */
export interface SaveAsReceipt { savedAs: string | null, cancelled: boolean, snapshot: number | null }
export function bridgeSaveAsText(defaultName: string, content: string): Promise<SaveAsReceipt> {
  return rpc<SaveAsReceipt>('saveExportFile', { base64: bytesToBase64(new TextEncoder().encode(content)), defaultName, mime: 'text/plain' }, 300000);
}

/* ── R368（审查 P0-4）：文件操作族四颗（deskLocal——只长在桌面 vvh_request 臂上）──────────
 * 名册形状与 why 见 protocol.rs::create_file_at 头上那段（⛔ 进 shared/apiRequired.json 的理由、
 * 分岔登记在 tauriMirror 的 DESK_LOCAL_RPC 与 vscodeShell 那把锁的 DESK_ONLY_RPC）。
 * 分工（两颗主人）：建画布文档 .djs 走 bridgeNewDoc；这四颗管源码/文本的建、夹的建、改名与删除。
 * ⛔ 动 UI：调用点归 E 刀/后续刀消费，本刀只交桥面。
 */

/** `createFile` 回包（命名 interface——泛型实参⛔ 带分号会被「前端调用表」那把尺的抽取截断，先例＝SourceBody 注）。 */
export interface CreateFileReceipt { path: string, bytes: number, created: boolean, snapshot: number | null }
/** 新建一颗工程内空档（射程＝writeTextFile 同一张白名单；已存在＝拒——覆盖走 bridgeWriteTextFile）。 */
export function bridgeCreateFile(path: string, content?: string): Promise<CreateFileReceipt> {
  return rpc<CreateFileReceipt>('createFile', { path, ...(content === undefined ? {} : { content }) });
}
/** `createFolder` 回包：`created:false`＝幂等重跑（mkdir -p 式，已在＝ok）。 */
export interface CreateFolderReceipt { path: string, created: boolean }
/** 新建一层目录（缺的中间层一起补；重跑同一枪 ok——VS Code 语义）。 */
export function bridgeCreateFolder(path: string): Promise<CreateFolderReceipt> {
  return rpc<CreateFolderReceipt>('createFolder', { path });
}
/** `renamePath` 回包：`rebound`＝随档搬走的绑定条目数、`relinked`＝就地改指的值引用数（.djs 的层表随迁）。 */
export interface RenameReceipt { from: string, to: string, rebound: number, relinked: number }
/** 工程内改档/改夹名（to 已在＝拒、to 的后缀要过写面射程＋.djs；改 .djs 时绑定表随档走，⛔ 留孤儿表）。 */
export function bridgeRenamePath(from: string, to: string): Promise<RenameReceipt> {
  return rpc<RenameReceipt>('renamePath', { from, to });
}
/** `deletePath` 回包：`removed`＝数出来的颗数（目录＝递归）；`snapshot`＝删前留的第几版（空目录＝null＋why）。 */
export interface DeleteReceipt { path: string, removed: { files: number, dirs: number }, snapshot: number | null, snapshotWhy?: string }
/** 删一颗档/一层目录（目录＝整树先进快照网再摘；删 .djs 时绑定表同步清干净，⛔ 留孤儿条目）。 */
export function bridgeDeletePath(path: string): Promise<DeleteReceipt> {
  return rpc<DeleteReceipt>('deletePath', { path });
}

/* ── R387／#202：资源管理器三栏（①「资源管理器」＝工程**全量**文件树）四颗桥（deskLocal 家族）────
 * U 刀并行落宿主（protocol.rs 臂），签名逐字照并行契约、⛔ 改名；⛔ 本刀动 src-tauri——只交桥面，
 * 消费端住 UnifiedTree.tsx／ExplorerOps.tsx（explorer 树与右键菜单的正主）。命名 interface 的纪律
 * 同 SourceBody 注：泛型实参里⛔ 带分号，会被「前端调用表」那把尺（vscodeShell 闸的 rpc 正则）截断。
 */

/** `childrenOf` 回包里的目录条目（命名 interface——先例＝SourceBody 注）。 */
export interface ChildrenDirEntry { name: string, rel: string }
/** `childrenOf` 回包里的文件条目（`size`＝字节——排序宿主已做，size 只是给将来留着）。 */
export interface ChildrenFileEntry { name: string, rel: string, size: number }
/** `childrenOf` 回包（命名 interface——先例同上）。 */
export interface ChildrenList { path: string, dirs: ChildrenDirEntry[], files: ChildrenFileEntry[], truncated: boolean }
/** 懒加载一目录的**直接子层**（path=''＝工程根；一次一层——⛔ 一次拉全仓，node_modules 会炸，懒是硬要求）。
 *  全量不排除：.json／node_modules／隐藏档等一切照交（listSources 的编译域界在这颗**不适用**——
 *  资源管理器＝文件树不是源码清单）；`truncated`＝该目录超过宿主清单帽（帽值宿主定），树节自己诚实注。 */
export function bridgeChildrenOf(path: string): Promise<ChildrenList> {
  return rpc<ChildrenList>('childrenOf', { path });
}
/** `readAnyText` 回包（命名 interface——先例同上）。 */
export interface AnyTextBody { name: string, content: string }
/** 任意文本读（R388——统一文件栏域外文件：.json/Cargo.toml 等 readSource 域外扩展名；二进制宿主拒／2MB 帽）。 */
export function bridgeReadAnyText(path: string): Promise<AnyTextBody> {
  return rpc<AnyTextBody>('readAnyText', { path });
}
/** `copyPath` 回包（命名 interface——先例同上）。 */
export interface CopyReceipt { path: string, bytes: number }
/** 字节复制（无扩展名限制——.json/.png 照拷；目录整夹递归＝宿主 copyPath 递归核（R419），拒单 why 原文进错误脸）。
 *  `overwrite` 缺席＝目标已在即拒（目录支无 overwrite：落点已在＝整单拒 ⛔ merge）——「name 副本」「name (1)」让位命名是消费端（ExplorerOps 粘贴）的事。 */
export function bridgeCopyPath(from: string, to: string, overwrite?: boolean): Promise<CopyReceipt> {
  return rpc<CopyReceipt>('copyPath', { from, to, ...(overwrite === undefined ? {} : { overwrite }) });
}
/** `setDocRole` 回包（命名 interface——先例同上）。 */
export interface DocRoleReceipt { doc: string, role: string }
/** .djs 文档角色（'part'＝绑成部件〔门注册表按文件名认〕；'circuit'＝退回普通电路文档）。 */
export function bridgeSetDocRole(doc: string, role: 'part' | 'circuit'): Promise<DocRoleReceipt> {
  return rpc<DocRoleReceipt>('setDocRole', { doc, role });
}
/** `materializeBindings` 回包（命名 interface——先例＝SourceBody 注）。`done`＝固化条目（形「名 → 部件基名」）。 */
export interface MaterializeReceipt { done: string[] }
/**
 * 固化自动绑定（W3／R407·deskLocal 家族）：把「未录入且能自动同名命中」的解析写进文档目录表。
 * 实现体＝宿主侧与 mcp 线同一颗 `materialize_bindings_at`；已录入⛔ 动、有固化⇒宿主广播 bindingsChanged。
 * 消费端住 ExplorerOps（资源管理器右键「固化绑定」的接线，步④）。
 */
export function bridgeMaterializeBindings(doc: string): Promise<MaterializeReceipt> {
  return rpc<MaterializeReceipt>('materializeBindings', { doc });
}
/** `initProject` 回包（命名 interface——先例＝SourceBody 注）。`created`/`kept`＝根相对名清单（幂等报告）。 */
export interface InitProjectReceipt { created: string[], kept: string[] }
/**
 * 初始化 .vv/ 工程骨架（W3／R409·deskLocal 家族）：幂等建声明档＋规则表两件（.vv/ 下），
 * 已存在一颗不覆只补缺。语义主人＝扩展壳 `vvProject.ts`（命令 verilogViz.initProject）；
 * 桌面镜像＝宿主 `init_project_at`。消费端住 Home「初始化 .vv 骨架」按钮。
 */
export function bridgeInitProject(): Promise<InitProjectReceipt> {
  return rpc<InitProjectReceipt>('initProject', {});
}

/**
 * W3／R411（MAP #8·示例画廊）的桌面桥：把**前端那份示例正文**交宿主落进 `examples/`，回包＝那颗
 * 现成的 `WriteReceipt`（宿主腿内含 `write_text_at` 同一实现体＝六道拒单＋写前快照，落点/字节/是否新建
 * 都在那五颗键里）——⛔ 为这条线另声明一张形状（那是"两份实现各说各话"的起手式）。
 * 目录本体＝`shared/examples.ts`（TS 侧唯一主人，扩展壳 `examples.ts::openExamples` 也读它），所以
 * 正文由这里交过去而⛔ 在 Rust 再抄一份；宿主只回真落点，打开与编译走 `requestIdeOpen` 那两档现成进路。
 * @param fileName 裸档名（例 `example_and.v`）——宿主只取末段，且那颗名要在**编译域**里
 *                 （判据＝`protocol.rs` 的 `VERILOG_EXT`，与 `listSources` 同一颗；⛔ 在这里另写一份 `.v`）
 * @param source   示例正文；空正文＝那颗数据坏了，宿主当场 BAD_ARGS（⛔ 落一颗 0 字节档回成功）
 */
export function bridgeOpenExamples(fileName: string, source: string): Promise<WriteReceipt> {
  return rpc<WriteReceipt>('openExamples', { fileName, source });
}

/** W3／R412·MAP#10：在系统文件管理器里把工程里那一颗亮出来（桌面本地臂 `revealPath`）。
 *  机制⛔ 新写：宿主侧复用 `reveal_last_export_at`（R212）那两条腿——`explorer_select_arg`＋`fx.open_path`，
 *  这颗只是把"路径从哪来"换成调用方指名。⛔ 递绝对路径／`..`：判据＝`protocol.rs::api_rel`
 *  （R192／#112① 那条分工——指名要哪一颗的实参⛔ 悄悄改写，与 `readSource` 同规）。
 *  agent 面⛔ 有这颗（deskLocal＝⛔ 进契约，R170 反尺：没人坐在屏幕前时弹资源管理器窗）。 */
export interface RevealReceipt {
  ok: true;
  /** 宿主实际亮出去的那颗（根相对名，回包说＝⛔ 前端自己拼绝对路径） */
  path: string;
}
export function bridgeRevealPath(path: string): Promise<RevealReceipt> {
  return rpc<RevealReceipt>('revealPath', { path });
}

/** R413／MAP#10 后半颗：打开**当前工程根**那一层（桌面本地臂 `revealProjectDir`＝扩展壳
 *  `verilogVisualizer.revealProjectDir` 那颗命令的孪生，⛔ 在契约＝命令面）。
 *  ⛔ 传路径：root 由宿主自己拿（与 `revealLastExport` 同款更强的闸——根本没有路径可收）。
 *  与上一颗的分别是 explorer 的形状：那颗 `/select,<东西>`（把一颗选出来），这颗裸路径（进这一层）。 */
export function bridgeRevealProjectDir(): Promise<RevealReceipt> {
  return rpc<RevealReceipt>('revealProjectDir', {});
}

/** R415／W4 前半→R416 扩全：把编辑器里那份**还没落盘的正文**交回宿主那几颗运行期主人折一遍
 *  （桌面本地臂 `checkConfigText`——api/grants 交 `gates::fold_api_overlay`／`fold_api_grants`，
 *  层表／声明档交 `bindings_chain`／`doc_role_of` 那族读侧主人的形状）。
 *  判据⛔ 在 SPA 复写一份：回包里的句子就是角标／`sys.selfCheck` 念的那几句（两份说明书＝#124 那一族）。
 *  deskLocal＝⛔ 进契约（agent 拿不到这颗，它也只读缓冲、⛔ 写盘、⛔ 改生效账——读 defaults 那半是
 *  拿在册 id 词表所必需，归 `gates::effective` 那颗主人，这里⛔ 另开一本册）。 */
export interface ConfigTextReceipt {
  kind: 'api' | 'grants' | 'meta' | 'project';
  /** 逐颗点名的告警（合法且没毛病＝空数组）；R416 起**每句带自己的严重度**（层表可以同帧
   *  一段坏形红＋几个词错黄——顶层一颗布尔盖不住，原 `ineffective` 位折进每句的 error）。 */
  notes: { message: string; error: boolean }[];
}
export function bridgeCheckConfigText(path: string, text: string): Promise<ConfigTextReceipt> {
  return rpc<ConfigTextReceipt>('checkConfigText', { path, text });
}

/* ── 批次 C1：工程内全文搜索（deskLocal 家族）──────────────────────────────────────
 * 宿主实现体＝`src-tauri/src/search.rs`（走树＋降噪跳读＋四颗预算帽＋线性时间 regex）。
 * 扩展壳的对应物是 workbench 内建搜索（⛔ 经 webview RPC＝不进契约，名册见 tauriMirror 的
 * DESK_LOCAL_RPC）。列/长度都是**字符列**（1 起），超长行文本由宿主折帽并标 textTruncated。
 */

/** `searchInProject` 回包里的一处命中（命名 interface——泛型实参⛔ 带分号，先例＝SourceBody 注）。 */
export interface SearchHitRow {
  /** 行号（1 起）。 */
  line: number;
  /** 命中起点列（1 起，字符列）。 */
  col: number;
  /** 命中长度（字符数）。 */
  len: number;
  /** 命中行文本（宿主折帽后，可能截短）。 */
  text: string;
  /** 行文本被 SEARCH_LINE_CHARS_CAP 截短（高亮越界由前端钳，见 searchLogic）。 */
  textTruncated: boolean;
}
/** 一颗文件的命中组（file＝根相对名，'/' 分隔）。 */
export interface SearchFileRow { file: string; hits: SearchHitRow[] }
/** `searchInProject` 回包。`truncatedReason`＝"match"|"file"|"scan"|"bytes"|null——
 *  哪颗帽咬下去点名哪颗（⛔ 把"没搜完"演成"没有更多"）。 */
export interface SearchReceipt {
  results: SearchFileRow[];
  matchCount: number;
  truncated: boolean;
  truncatedReason: string | null;
  scannedFiles: number;
}
/** 搜索开关（三颗都缺省 false＝VS Code 缺省档：不敏感、字面量、不全词）。 */
export interface SearchOptions { caseSensitive: boolean; regex: boolean; wholeWord: boolean; include?: string[]; exclude?: string[] }
/** 全文搜索一枪（空查询⛔ 发——宿主 BAD_ARGS 拒，前端自己先拦＝⛔ 拿整仓灌通道）。
 *  B69：include/exclude globs 可选（宿主 search.rs::arg_globs 本就收〔前端原未递——
 *  缺省不交 ⛔ 编形状〕；exclude 恒赢〔宿主优先级原话〕）。 */
export function bridgeSearchInProject(query: string, opts: SearchOptions): Promise<SearchReceipt> {
  return rpc<SearchReceipt>('searchInProject', {
    query, caseSensitive: opts.caseSensitive, regex: opts.regex, wholeWord: opts.wholeWord,
    ...(opts.include !== undefined ? { include: opts.include } : {}),
    ...(opts.exclude !== undefined ? { exclude: opts.exclude } : {}),
  });
}

/* ── P5-5：工程内替换（deskLocal 家族——搜索面板的另一半，同一趟走树；写盘走宿主快照网）── */

/** `replaceInProject` 回包里一颗被改的文件（count＝该文件换了几处）。 */
export interface ReplaceFileRow { file: string; count: number }
/** `replaceInProject` 回包。`truncatedReason`＝"replace"|"scan"|"bytes"|"error"|null——
 *  哪颗帽咬下去点名哪颗（searchInProject 同族纪律⛔ 静默截断）。
 *  `batchId`（R501／wb37 §1 修法 2）：这趟替换起的宿主撤销批号（.vv/undo-batch/&lt;id&gt;
 *  写前字节逐档在册）——&gt;0 可打 undoReplaceBatch 整批盖回；0＝零改动（没有可撤销的批）。
 *  `failedFile`/`failedReason`（R521·G1）：truncatedReason=="error"（替换半途单档写炸——
 *  档被独占/盘满）时点名那颗＋宿主原话；其余恒 null。已换的档真被换了——batchId 照递，撤销照挂。 */
export interface ReplaceReceipt {
  filesChanged: number;
  replacements: number;
  files: ReplaceFileRow[];
  filesTruncated: boolean;
  truncated: boolean;
  truncatedReason: string | null;
  scannedFiles: number;
  batchId: number;
  failedFile: string | null;
  failedReason: string | null;
}
/** 替换开关（SearchOptions 三颗＋include/exclude 文件 globs〔可选——缺省不交，⛔ 编形状〕）。 */
export interface ReplaceOptions extends SearchOptions { include?: string[]; exclude?: string[] }
/** 全仓替换一枪（query 空⛔ 发〔宿主原话：空查询命中一切＝全仓插一遍替换串——⛔ 替用户写灾难〕；
 *  replacement 要删命中就**显式**交空串〔缺省替你决定才是事故〕；regex 模式的 $ 展开宿主走
 *  JS String.replace 同词表）。 */
export function bridgeReplaceInProject(query: string, replacement: string, opts: ReplaceOptions): Promise<ReplaceReceipt> {
  return rpc<ReplaceReceipt>('replaceInProject', {
    query, replacement,
    caseSensitive: opts.caseSensitive, regex: opts.regex, wholeWord: opts.wholeWord,
    ...(opts.include !== undefined ? { include: opts.include } : {}),
    ...(opts.exclude !== undefined ? { exclude: opts.exclude } : {}),
  });
}

/** `undoReplaceBatch` 回包（R501／wb37 §1 修法 2）：`restored`＝盖回档数；`failed`＝没盖回的
 *  逐颗带档名与原因（非空 ⇒ 宿主撤销包留着——重试＝再打同一颗 batchId）。
 *  84-1：`stale`＝替换后又被改过的档（宿主已拒绝覆盖，⛔ 盖回；重试同一批也不会变，走「上一版」）。 */
export interface UndoReplaceReceipt {
  restored: number;
  failed: { file: string; reason: string }[];
  stale?: { file: string; reason: string }[];
}
/** 全换的宿主侧撤销一枪：按回包 batchId 把那批写前字节逐档盖回（盖回这枪自己也走快照网＝
 *  撤销错了还能再退）。批次不在了（新批顶掉／已撤销过／零改动）＝宿主 NOT_FOUND 照实抛。 */
export function bridgeUndoReplaceBatch(batchId: number): Promise<UndoReplaceReceipt> {
  return rpc<UndoReplaceReceipt>('undoReplaceBatch', { batchId });
}

/* ── P5-7：集成终端控制面（deskLocal 一颗臂全收 op 分派——Windows ConPTY；默认关＝宿主
 *  ALLOW_CLOSED〔verilogViz.terminal.enabled 显式开〕）──
 * 输出**事件推送**⛔ 一问一答轮灌：新数据宿主推 `{vvh:'push',op:'term-data',id,seq}`
 * （只发**信号**——字节本体 read {id,since:seq} 来领〔环缓冲背压，lost 照实说〕）；
 * 进程退出推 `{vvh:'push',op:'term-exit',id,exitCode}`。订阅面在 app 侧（window
 * message——fsChanged 同通道同过滤形，⛔ 桥里再开监听）。 */

/** open 回包（id＝会话号〔递增〕；pid＝宿主 shell 进程号；token＝会话凭证〔RT-32②——五族 op 全过
 *  own_session 校验，⛔ 进日志/审计/事件 payload〕）。 */
export interface TermOpenReceipt { id: number; pid: number; cols: number; rows: number; token: string }
/** read 回包（data＝base64 环切片；from/to＝seq 区间；lost＝被环覆盖丢掉的区间〔背压照实说〕；
 *  exited/exitCode＝生死面）。 */
export interface TermReadReceipt { data: string; from: number; to: number; exited: boolean; exitCode?: number; lost?: { from: number; to: number } }
/** list 的一颗会话（R457 瘦身＝{id, exited}＋Windows 遥测——**凭证⛔ 进名单**，own_session 硬话）。 */
export interface TermSessionRow { id: number; exited: boolean; emitted?: number; supTotal?: number }
export interface TermEnableReceipt { enabled: boolean }

export function bridgeTermEnable(): Promise<TermEnableReceipt> {
  return rpc<TermEnableReceipt>('termControl', { op: 'enable' });
}

/** 开会话（cols/rows 缺省不交＝宿主 80×24，夹界 [2,400]×[2,200]；帽 TERM_SESSION_CAP 在宿主）。 */
export function bridgeTermOpen(opts?: { cols?: number; rows?: number }): Promise<TermOpenReceipt> {
  return rpc<TermOpenReceipt>('termControl', {
    op: 'open',
    ...(opts?.cols !== undefined ? { cols: opts.cols } : {}),
    ...(opts?.rows !== undefined ? { rows: opts.rows } : {}),
  });
}
/** 写 stdin（dataBase64——⛔ 裸串〔控制字符/二进制同台；编码归调用方〕；单次帽 TERM_WRITE_CAP 在宿主）。
 *  R394：五族全带 token（RT-32② own_session 校验——缺/错＝NOT_APPROVED；凭证主人＝sessionStorage
 *  那侧的 TerminalPanel）。 */
export function bridgeTermWrite(id: number, dataBase64: string, token: string): Promise<{ accepted: number }> {
  return rpc<{ accepted: number }>('termControl', { op: 'write', id, token, data: dataBase64 });
}
/** 领输出切片（since＝上次 read 的 to——term-data 信号驱动，⛔ 轮询灌通道）。 */
export function bridgeTermRead(id: number, since: number, token: string): Promise<TermReadReceipt> {
  return rpc<TermReadReceipt>('termControl', { op: 'read', id, token, since });
}
/** 改尺寸（ConPTY ResizePseudoConsole——UI 实测格数原样交，夹界在宿主）。 */
export function bridgeTermResize(id: number, cols: number, rows: number, token: string): Promise<{ id: number; cols: number; rows: number }> {
  return rpc<{ id: number; cols: number; rows: number }>('termControl', { op: 'resize', id, token, cols, rows });
}
/** 关会话（幂等⛔ 装没这回事——不在册＝宿主 NOT_FOUND 真话，吞/呈归调用方）。 */
export function bridgeTermClose(id: number, token: string): Promise<{ closed: number }> {
  return rpc<{ closed: number }>('termControl', { op: 'close', id, token });
}
/** 会话清单（画「先关旧的」脸的数据源——帽在宿主）。 */
export function bridgeTermList(): Promise<{ sessions: TermSessionRow[] }> {
  return rpc<{ sessions: TermSessionRow[] }>('termControl', { op: 'list' });
}

/** `termControl` interrupt 回包（命名 interface——泛型实参⛔ 带分号，先例＝SourceBody 注）。
 *  ⚠ `interrupted` 的真语义＝**前台进程树已终止**（本机 ConPTY 不投递控制台控制事件——平台限制
 *  〔⛔ 设计取舍〕，term.rs 档头 L19-L23 钉死）；界面文案只许「已终止前台进程」族，⛔「已发送中断」。 */
export interface TermInterruptReceipt { id: number; interrupted: boolean; killed?: number[]; note?: string }
/** Ctrl+C 的落点（缺陷一：`\x03` 字节进 ConPTY 输入管不产生 CTRL_C_EVENT——钉死的死路 ⛔ 走；
 *  中断＝interrupt op〔杀前台子树，shell 本体不碰〕）。 */
export function bridgeTermInterrupt(id: number, token: string): Promise<TermInterruptReceipt> {
  return rpc<TermInterruptReceipt>('termControl', { op: 'interrupt', id, token });
}

/** `clipboardReadText` 回包（命名 interface——泛型实参⛔ 带分号会被「前端调用表」那把尺截断，先例＝SourceBody 注）。 */
export interface ClipboardTextReceipt { text: string }
/** 读宿主席剪贴板文本（与 termControl 同线直调；宿主只认 CF_UNICODETEXT——逐字回，编码判据在宿主，
 *  剪贴板无文本文本＝空串，⛔ 前端自己编内容）。 */
export function bridgeClipboardReadText(): Promise<ClipboardTextReceipt> {
  return rpc<ClipboardTextReceipt>('clipboardReadText', {});
}
/**
 * R367／#202：`?src=` 的免 URL 覆盖。画布/文档要嵌进 dockview 工作台——嵌进子面板的窗
 * 改不了自己的 location.search ⇒ 编译目标由宿主塞进内存这颗覆盖值交，URL 正则只兜
 * 独立开窗的老路。`null`＝撤覆盖、回到 URL 行为；⚠ 判据用 `!== null`（null 是签名
 * `v: string | null` 里唯一的『没覆盖』哨兵），其余值原样照传——判空/校验是消费点的
 * 事，这里⛔ 加戏。
 */
let srcOverride: string | null = null;
/** 写 `?src=` 的内存覆盖值（R367／#202）；`null`＝撤覆盖。 */
export function setSrcOverride(v: string | null): void {
  srcOverride = v;
}

/** ?src=<relpath> 参数（home→index.html 的交接口：这颗画布该编译工程里的哪份源码）；无则 null。
 *  R367／#202：有覆盖值（setSrcOverride 塞过非 null）⇒ 直接返回它，下面的 URL 正则不跑——
 *  真值主人只有这一处，⛔ 让调用点各自再判一遍覆盖。 */
export function srcParam(): string | null {
  if (srcOverride !== null) return srcOverride;
  const m = /[?&]src=([^&]+)/.exec(location.search);
  if (!m) return null;
  try { return decodeURIComponent(m[1]); } catch { return null; }
}

/**
 * 这是不是**桌面壳**那一扇窗。⚠ ⛔ 用 `hostId()` 分：Tauri 侧的垫片注入的正是
 * `acquireVsCodeApi`，两壳在统一调用层里同属 'vscode' 档（协议一致＝故意的），
 * 于是"两壳共用一张脸"的时候能成对，**要按壳换一句话**的时候只有这颗认得。
 * 上一批这句话在 3 处各写一遍 `(window as any).__TAURI__`（R166 收成一颗主人）。
 */
export function isDesktopShell(): boolean {
  return !!(window as any).__TAURI__;
}

/**
 * R355／#202：首页→Rust 的桌面本地通道（Tauri command 面，⛔ 走 vvh_request 那张 RPC 名册）。
 * 为什么⛔ 塞进名册：那张表是两壳镜像的对账锁（两壳各自实现每一颗 method），桌面壳本地窗
 * 操作进名册＝VS Code 那头也被迫答"不支持"。command 面与 RPC 面分家是 `vvh_request`
 * 立项时就定下的规矩。`(window as any).__TAURI__` 只许这颗主人摸（R166 同款纪律）。
 * 桥不在（VS Code webview 误载/浏览器预览）＝回一颗已 resolve 的 undefined（调用方
 * 只画给桌面壳，空档静默）；R357 起带回传（`vvh_recent_projects` 要读清单）。
 */
export function desktopInvoke<T = void>(name: string, args?: Record<string, unknown>): Promise<T | undefined> {
  const tauri = (window as any).__TAURI__;
  return tauri?.core?.invoke?.(name, args ?? {}) ?? Promise.resolve(undefined);
}

/** 桥错误压一行（102-1：宿主拒单真因要上屏；密钥由连接配置出口再遮一道）。 */
function bridgeFailureText(error: unknown): string {
  const raw = (error as { message?: unknown } | null | undefined)?.message;
  const text = typeof raw === 'string' ? raw : typeof error === 'string' ? error : '';
  return text.replace(/\s+/g, ' ').trim().slice(0, 160);
}

/** 远端连接测试必须经 desktopInvoke；102-1：桥不在／回包形坏／宿主拒单三因分流，⛔ 混成一句。 */
export async function desktopAgentTestConnection(
  backend: AgentBackend,
  config: AgentConfig,
): Promise<AgentTestConnectionResult> {
  let result: AgentTestConnectionResult | undefined;
  try {
    result = await desktopInvoke<AgentTestConnectionResult>('agent_test_connection', { backend, config });
  } catch (error) {
    const detail = bridgeFailureText(error);
    throw new Error(detail ? `桌面连接测试调用失败：${detail}` : '桌面连接测试调用失败：宿主没有给出原因');
  }
  if (result === undefined) throw new Error('桌面连接测试桥不可用：请从桌面应用窗口重试');
  if (!result || typeof result !== 'object' || typeof result.ok !== 'boolean'
    || (result.status !== undefined && (!Number.isInteger(result.status) || result.status < 0 || result.status > 599))
    || (result.message !== undefined && typeof result.message !== 'string')
    || (result.models !== undefined && (!Array.isArray(result.models) || result.models.some((id) => typeof id !== 'string')))) {
    throw new Error('桌面连接测试返回了无效结果：宿主与界面版本可能不一致');
  }
  return {
    ok: result.ok,
    ...(result.status === undefined ? {} : { status: result.status }),
    ...(result.message === undefined ? {} : { message: result.message }),
    ...(result.models === undefined ? {} : { models: result.models }),
  };
}

/**
 * F6（15 号档甲·诊断）：`agent_oc_abort` 的诚实回执面。旧形（AIPanel 内联
 * `desktopInvoke('agent_oc_abort').then(() => true)`）两处穿谎：桥不在（VS Code webview 误载/
 * 浏览器预览）＝desktopInvoke 静默 resolve undefined → then 恒真＝「回执非真杀」诊断线整段打穿
 * （屏上没谎，诊断编了一个 killed）；桥在但 invoke 面缺（core.invoke 不是函数）＝同一条静默路。
 * 修法＝回执三态归一成 boolean，判据在通道本身：invoke 面不在/调用失败＝false（没杀成就是没杀
 * 成，⛔ 装杀成）；只认后端 literal true（命令受理≠目标已死）。sessionId 缺场也回 false，
 * ⛔ 把前端脱订阅当成整颗后端的停止回执。`__TAURI__` 只许这颗主人摸（R166 同款纪律；desktopSetZoom
 * 先例：专用桌面操作收口成具名函数，⛔ 调用点各自摸桥）。
 */
export type AgentRunState = 'active' | 'clear' | 'unknown';

export async function desktopAgentRunState(sessionId?: string): Promise<AgentRunState> {
  try {
    const invoke = (window as any).__TAURI__?.core?.invoke;
    if (typeof invoke !== 'function') return 'unknown';
    const state = await invoke('agent_oc_run_state', { sessionId: sessionId?.trim() || null });
    return state === 'active' || state === 'clear' ? state : 'unknown';
  } catch {
    return 'unknown';
  }
}

export async function desktopAgentAbort(sessionId?: string): Promise<boolean> {
  if (!sessionId) return false;
  try {
    const invoke = (window as any).__TAURI__?.core?.invoke;
    if (typeof invoke !== 'function') return false;
    const killed = await invoke('agent_oc_abort', { sessionId });
    return killed === true;
  } catch {
    return false;
  }
}

/** B20 窗口缩放的真 zoom 后端（windowZoom.registerZoomBackend 的桌面注册件）：Tauri
 *  `webviewWindow.setZoom`——**视口 CSS 尺寸随缩放变**（100vh 布局跟随＝状态栏不被推出视口）＋
 *  `devicePixelRatio` 变（Monaco/minimap 重栅化不糊）——p89 真机取证（T5/T6）钉出的 CSS `zoom`
 *  属性两病的根治。回 false＝桥不在/webviewWindow 面缺/**权限未开**（`core:webview:allow-set-webview-zoom`
 *  ＝开闸归 Rust 线〔capabilities/default.json〕——未开前 windowZoom 照旧 CSS 兜底，两病残余在案）。 */
export async function desktopSetZoom(factor: number): Promise<boolean> {
  try {
    const ww = (window as any).__TAURI__?.webviewWindow?.getCurrentWebviewWindow?.();
    if (!ww || typeof ww.setZoom !== 'function') return false;
    await ww.setZoom(factor);
    return true;
  } catch { return false; }
}

// 解耦刀2：此处原为五颗 dock/ingress「模块加载即装」（R163-C/R195/§2.3 纪律注随迁 src/app/hostDockBoot.ts）。
