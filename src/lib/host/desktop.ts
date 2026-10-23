/**
 * 桌面壳文件桥调用点（R161）：方法名集中此文件——vscodeShell 的「前端调用表」读本文件为第三源，
 * Home/DocApp ⛔ 自行拼字符串调这颗方法（调用面漂移＝桌面壳静默 404）。
 */
import { rpc } from './vscodeHost';
import { installApprovalDock } from './approvalClient';
import { installStatusDock } from './statusDock';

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
/** `writeTextFile` 回包（命名 interface——泛型实参⛔ 带分号会被「前端调用表」那把尺的抽取截断，先例＝SourceBody 注）。 */
export interface WriteReceipt { path: string, bytes: number, created: boolean, replacedBytes: number | null }
/** `status` 回包（命名 interface——泛型⛔ 带分号，先例＝SourceBody/WriteReceipt）。 */
/** 工程 `.vv/api.json` 在桌面上折出来的那段读数（R200／#116）。`narrowed` 的口径＝**生效字段变了**，⛔ 等于"文件在场"。 */
export interface OverlayReadout { present: boolean; narrowed: boolean; rejects: string[]; closedSurfaces: string[] }

export interface ShellStatus { shell: string, gatesPresent: boolean, bridgeListening: boolean, pendingApprovals: number, override?: OverlayReadout }
/**
 * R199／#116：`getConfig` 回包里"这批值从哪来、哪几颗没认"那四颗（桌面首页要说这句）。
 * 命名 interface 的理由同 `SourceBody`（泛型实参带分号会截断「前端调用表」那把尺的抽取）。
 * `sourceKind` 四档＝`project-file`（工程那份文件）／`host-settings`（vscode 设置）／`defaults`（没那份文件）／`unreadable`（读不成）。
 */
export interface ConfigProvenance {
  sourceKind?: 'project-file' | 'host-settings' | 'defaults' | 'unreadable';
  sourcePath?: string | null;
  sourceError?: string | null;
  ignored?: Array<{ key: string, why: 'type' | 'range' | 'enum' | 'unknown' }>;
}
export function bridgeConfigProvenance(): Promise<ConfigProvenance> {
  return rpc<ConfigProvenance>('getConfig', {});
}
/** 读壳的姿态（R195 第 19 颗）：角标那句的数据源。⛔ 轮询——每读进账；刷新由事件驱动。 */
export function bridgeStatus(): Promise<ShellStatus> {
  return rpc<ShellStatus>('status', {});
}

/** 审批回执（R163-C 第 18 颗）：浮卡上的人结论送回桥线程。摘不到在途颗＝NOT_FOUND 抛（卡自收）。 */
export function bridgeAgentApproval(approvalId: string, approved: boolean): Promise<{ resolved: boolean }> {
  return rpc<{ resolved: boolean }>('agentApproval', { approvalId, approved });
}

/** 把整段正文写进工程内一档（桌面桥）：六道拒单与扩展壳 fs.writeTextFile 同一实现体（R163-A）。 */
export function bridgeWriteTextFile(path: string, content: string, overwrite?: boolean): Promise<WriteReceipt> {
  return rpc<WriteReceipt>('writeTextFile', { path, content, ...(overwrite === undefined ? {} : { overwrite }) });
}
/** ?src=<relpath> 参数（home→index.html 的交接口：这颗画布该编译工程里的哪份源码）；无则 null。 */
export function srcParam(): string | null {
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

// R163-C：桌面壳审批浮卡——**模块加载即装**（import 这颗桥的窗＝要用宿主 RPC 的窗，审批该看得见）。
// ⛔ 让调用方各自记得 install：漏一处＝那条线上 agent 的写面永远等不到人（fail-closed 超时拒，安全但没人知道为什么）。
installApprovalDock();
// R195：姿态角标同装（左下角一行小字——"我在哪颗壳、闸账在不在场"上屏，§4#15 收口）。
installStatusDock();
