/**
 * 宿主中立调用层。
 *
 * ── 为什么要有这一层 ──────────────────────────────────────────────
 * 电路画布（digitaljs/joint）与全部 React 渲染代码在 VS Code webview 里跑，换宿主⛔ 要重写它们。
 * 真正要换的只有"谁提供配置、另存对话框、Problems/Output 通道"。
 * 片 5（全面原生）后接口从 18 颗收到 **9 颗**（＝宿主 dispatch 的 RPC 面，两侧由 vscodeShell 的
 * 对账锁钉成同一份）：文件管理归原生 Explorer、配置归
 * contributes.configuration、剪贴板归编辑器——旧 React UI 的那批 RPC 随退役一起删了
 * （找回旧接口：`git log` 到"弃旧 UI"之前的提交）。
 *   · `vscodeHost`   Webview 里经 `postMessage` 走 Extension Host（**唯一主宿主**）
 *   · `browserHost`  浏览器（dev / 无头闸门）——**必须"抛错"而不是返回空结果**，见下
 *
 * ── 三条不能错的形状（都是读代码/实测确认的，⛔ 猜的）────────────
 * 1. **探测必须每次现读**：`r12-export` 的 [F] 三格是在**点击前**往 window 上注入
 *    `acquireVsCodeApi` 桩，用来验证"生产路径走宿主原生另存为、⛔ `<a download>`"。
 *    模块加载期求值会把那三格变成永远测不到 vscode 分支。
 * 2. **browserHost 的能力类方法要 reject，⛔ 返回空结果**：调用方 `.catch(console.warn)` 靠
 *    rejection 区分"宿主没有"与"宿主说没有"；返回空表/空串会把失败伪装成成功。
 * 3. **消息是 JSON 序列化的**：`Uint8Array` 直接发会变一串数字甚至丢类型 ⇒ 导出字节走 **base64**。
 */

export type HostId = 'vscode' | 'browser';

import type { SandboxSettings } from '../../store/settingsStore';
import { t } from '../../i18n';

/** Settings UI（contributes.configuration）的全量快照（dispatch.getConfig 的形状） */
export interface HostConfig {
  compile: {
    topModule?: string;
    yosysOptions?: string;
    noFlatten: boolean;
    noOpt: boolean;
    autoRecompile: boolean;
    /** CO-H1：编译 worker 看门狗硬时限（毫秒）——挂死的综合到点被停（foldVVSettings 从 `compile.timeoutMs` 折进来） */
    timeoutMs: number;
  };
  sandbox: SandboxSettings;
  /** R146 绑定策略（verilogViz.bindings.policy）：auto＝同名兜底+可见；strict＝未录入⛔ 兜底 */
  bindings?: { policy: 'auto' | 'strict' };
  /** 画布字号跟随原生 editor.fontSize（不给自选项） */
  editorFontSize?: number;
  /**
   * R199／#116：这批值的**出处**（两壳同一口径）。四档＝
   * `project-file`（工程根那份 `.vscode/settings.json`）／`host-settings`（VS Code 设置，含用户级）／
   * `defaults`（还没有工程配置文件）／`unreadable`（那份读不成，原因在 `sourceError`）。
   * ⛔ 让桌面壳再交回一颗写死的字面量冒充"用户的配置"——那副脸是"改了没生效也没人 say"。
   */
  sourceKind?: 'project-file' | 'host-settings' | 'defaults' | 'unreadable';
  sourcePath?: string | null;
  sourceError?: string | null;
  /** 没被认下的那几颗（类型不合／上下限外／名单外／拼错），界面据此说一句；⛔ 静默吞。 */
  ignored?: Array<{ key: string; why: 'type' | 'range' | 'enum' | 'unknown' }>;
  /** R245／#172：只写不折的语言键原值（未设＝null，⛔ 编成 auto）。dispatch.getConfig 回包带的这颗此前只有 R247／#129 成对尺抓到正本没登记——形状⛔ 分家。 */
  languageRaw?: string | null;
}

/** 宿主不支持某个能力时抛这一颗：调用方现有的 `.catch(console.warn)` 全部照旧生效。 */
export class HostUnsupported extends Error {
  constructor(method: string, host: HostId) {
    super(t('宿主 {host} 不支持 {method}', { host, method }));
    this.name = 'HostUnsupported';
  }
}

/**
 * 统一调用层的接口面（片 5 起 9 颗＋R212 一键开目录 1 颗＝10 颗，与宿主 dispatch 的 case 表同账）。
 * 所有方法都是"尽力而为"：失败要么抛 `HostUnsupported`，要么抛宿主原始错误，
 * 由调用方决定吞掉还是提示。
 */
/** 回退网的一版＝索引一行＋那颗槽在不在（#191）。键名与两壳回包逐颗同：`seq`／`at`／`oldBytes`／`newBytes`／`present`。 */
export interface SnapshotVersion { seq: number; at: number; oldBytes: number; newBytes: number; present: boolean }
/** 版本清单。三颗数各答一件事：`versions`＝这次列得出几颗、`total`＝帽前匹配到的颗数、`truncated`＝帽有没有咬下去。 */
export interface SnapshotList {
  path: string;
  versions: SnapshotVersion[];
  total: number;
  truncated: boolean;
  /** 「从没留过」与「读不到」分开说（⛔ 折成同一颗空列表＝R167a 那一族）。 */
  indexPresent: boolean;
  /** 索引里读不懂／缺关键字段的行数（报数，⛔ 静默跳过＝#167 那一族）。 */
  unreadableRows: number;
  /** 保留帽（主人交回，界面那句「最多留 N 版」⛔ 自己手打数字）。 */
  keep: number;
}
/** 退回一版的回包。`snapshot`＝这一枪自己留下的新版号（`null`＝目标本来不存在＝没有上一版可留）。 */
export interface SnapshotRestore { path: string; bytes: number; restoredFrom: number; snapshot: number | null; created: boolean }

/**
 * `saveExportFile` 的回包（R299／#192 对象化）。旧形状是 `string | false`：那颗 `false` 同时被读成
 * 「用户在另存框按了取消」与「落点是个假值」⇒ 调用方永远无法把"宿主没写"与"宿主写了却说不出写到哪"分开
 * （`exportUtils` 那一折就是把两者并成一句「导出已取消」＝把程序自身的失职报成用户的动作）。
 * 三颗各说一件事：`savedAs`＝落点（取消时 `null`）・`cancelled`＝用户主动放弃（**只有人面会真**，
 * agent 面⛔ 弹框＝`mcpserver.rs` 那颗注）・`snapshot`＝覆盖前留下的版号（新建／工程根外直写＝`null`，
 * 与那颗网的第②支同口径；**⛔ 恒 null 的装饰键**——这颗只长在真会覆盖既有文件的下落上）。
 */
export interface ExportReceipt { savedAs: string | null; cancelled: boolean; snapshot: number | null }

export interface ProjectHost {
  readonly id: HostId;

  /* Settings UI → 画布：启动拉一次全量；后续由宿主推送 configChanged（settingsStore patch） */
  getConfig(): Promise<HostConfig>;

  /* R203/#155：就地改一颗 verilogViz 设置（写前验证在宿主的折叠主人；回包＝新鲜 getConfig 同形，
     一次往返连刷新都带上）。束2 的设置面板逐键走这颗（per-key commit，拒单带 why）。 */
  updateConfig(key: string, value: string | number | boolean): Promise<HostConfig>;

  /* "另存为"式导出。**交回落点**（根相对；用户存到工程外＝绝对路径），取消走 `cancelled:true` 那一格
      （⛔ 报错——取消是正常下落；也⛔ 让"取消"与"落点是假值"共用一颗值，见 `ExportReceipt`）。R166 前这颗回 `true`：
      桌面壳不弹对话框、直接落工程根，于是"导出"按下去屏幕上一个字都不出现，用户只能自己去翻目录（PRODUCT_FORM §4#2）。
      mime 是给调用方语义用的（文件类型与某些浏览器的另存行为靠它）。 */
  saveExportFile(bytes: Uint8Array, defaultName: string, mime: string): Promise<ExportReceipt>;

  /* R212·§4#2 收尾（一键开目录）：把最近一次**人面**导出的落点在系统文件管理器里亮出来。
     **无实参＝闸**：桥上⛔ 传路径（那道「只许开工程根以内」收成更强的一颗——根本没有路径可收），
     落点只在宿主手里（写盘成功那一刻记，工程外挑的也认）。会话里还没导出过＝宿主拒（NOT_FOUND）。 */
  revealLastExport(): Promise<void>;

  /* R289／#191 回退网的消费端（两壳同名臂）：这一档留过哪几版・把某一版写回去。
     ⚠ 界面那句「共几版／只列出几版」只许读 total/truncated，⛔ 由 versions 长度自己算（同一口径）。
     每颗版本带 present＝那颗槽此刻还在不在盘上：⛔ 摆一颗按下去才知道是空的退路。 */
  listSnapshots(path: string): Promise<SnapshotList>;
  restoreSnapshot(path: string, seq: number): Promise<SnapshotRestore>;

  /* Problems/Output 的 workbench 接管（片 4）：vscode 档落 DiagnosticCollection / OutputChannel。 */
  publishProblems(items: ProblemItem[]): Promise<void>;
  appendOutput(text: string): Promise<void>;

  /* 画布 → 沙盒：主电路 + 全部子部件一批落成工作区 `.djs`（`folder/name` 形式），
     返回落盘名（沙盒树经 watcher 自刷）。片 5-B2：子部件化回到这一颗。 */
  copyToSandbox(files: Array<{ name: string; content: string }>): Promise<string[]>;

  /* 旧版 localStorage 档 → 工作区真文件（一次性迁移，B1）：宿主按名落盘，返回落盘名。
     X18：条目除 `name`/`content` 外还可以带**身份**三颗——`key`（旧档批内 id，只当这批的连接键）、
     `role:'part'`（这颗是部件）、`bindings`（celltype → 同批里那颗部件的旧 id）。宿主拿它们落所在目录的
     绑定表（`setBindingInDir` 单层合并）；⛔ 在这里就把 id 换成名字——重名会带 (n)、消毒会改字，
     只有宿主知道每颗最后落成了什么名。 */
  importLegacyData(items: Array<{ name: string; content: string; key?: string; role?: 'part'; bindings?: Record<string, string> }>): Promise<string[]>;

  /* 绑定关系（R137 目录级）：celltype→部件文件，落**各目录**的 `.verilogviz.json` bindings 段
     （仿 .vscode/settings.json 层级：文档目录 → … → 项目根逐级合并，近层覆盖；值相对本层目录）。
     getAllBindings(doc)：带文档名走链合并（webview 画布用）；不带＝项目根表（兼容）。 */
  getAllBindings(doc?: string): Promise<Record<string, string>>;
  /** 写一份文档的绑定表。**交回那张表的根相对路径**（`sub/.verilogviz.json`；工程根＝`.verilogviz.json`），
   *  无名文档（`docName` 为空）没资格写表 ⇒ 回 `''` 且一颗字节不动（R158 事故：静默建根表）。
   *  与 `copyToSandbox`/`importLegacyData` 同一口径：写面要说它动了哪颗文件（⛔ 回 void/true）。 */
  setDocBindings(docName: string, bindings: Record<string, string>): Promise<string>;

  /* 画布双击器件 → 跳回源码行 */
  jumpToSource(file: string, line: number): Promise<void>;
}

/** 一条编译问题（line=null 表示给不出行，⛔ 冒充第 1 行） */
export interface ProblemItem {
  fileName: string;
  line: number | null;
  message: string;
  severity: 'error' | 'warning';
}

/** VS Code Webview 里注入的取桥函数（一个会话只允许调用一次，见 vscodeHost 的缓存） */
const vscodeBridgeMarker = (): boolean =>
  typeof window !== 'undefined' && typeof (window as any).acquireVsCodeApi === 'function';

/**
 * 当前该用哪个宿主。**每次调用现读**（见文件头形状 1）。
 * 两个实现各自惰性 import：浏览器与测试环境里不许把宿主代码强推进主包。
 */
let cached: { id: HostId, host: ProjectHost } | null = null;
export async function getHost(): Promise<ProjectHost> {
  const id: HostId = vscodeBridgeMarker() ? 'vscode' : 'browser';
  if (cached && cached.id === id) return cached.host;
  const host: ProjectHost = id === 'vscode'
    ? (await import('./vscodeHost')).vscodeHost
    : (await import('./browserHost')).browserHost;
  cached = { id, host };
  return host;
}

/** 同步版：只回答"这是什么宿主"（同样每次现读）。 */
export function hostId(): HostId {
  return vscodeBridgeMarker() ? 'vscode' : 'browser';
}

/**
 * 后台尽力而为（fire-and-forget）——写 Problems/Output 全是这个形状：不等结果、失败 `console.warn`。
 * 第一个参数原样当 warn 的前缀文本用：那些 `'Failed to ...'` 语句是有人在读的，⛔ 换措辞。
 */
export function hostFire(warnPrefix: string, run: (h: ProjectHost) => Promise<unknown>): void {
  getHost()
    .then(run)
    .catch((err) => console.warn(warnPrefix, err));
}
