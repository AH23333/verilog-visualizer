/**
 * VS Code Webview 侧的宿主实现（客户端协议 + 类型，
 * Extension Host 的处理器在 `extension/src/dispatch.ts`，本文件与它共用一份方法名表）。
 *
 * ── 为什么方法是 async RPC 而不是直接调 API ────────────────────────
 * Webview 里没有 `vscode.*`：配置、对话框、输出通道都在 Extension Host（Node）进程。
 * 唯一通道是 `acquireVsCodeApi().postMessage()`，一问一答要自己配对 ⇒ 这里实现成
 * 带序号的 RPC（`req/res` + pending map + 超时），⛔ 用"最后一条回复"当结果（并发调用会串号）。
 *
 * ── 三条实测/规范形状 ────────────────────────────────────────────
 * 1. **`acquireVsCodeApi()` 一个会话只准调一次**（VS Code 会抛"已调用过"）⇒ 结果缓存在模块里。
 * 2. **消息是 JSON 序列化的**：`Uint8Array` 直接发会变一串数字甚至丢类型 ⇒ 导出字节走 **base64**。
 * 3. **`saveExportFile` 等用户点对话框**，不能上短超时：这一颗给 5 分钟，其余 20 秒。
 *    用户在对话框里取消 ＝ 正常下落，Extension Host 回 `data:false`，⛔ 回 error。
 *
 * 宿主→webview 还有两条**单向推送**（不走 RPC 应答）：`{vvh:'push', op:'compile'|'sim'|'export'|
 * 'configChanged'}`（画布）与 `{vvh:'doc', op:'init'|'revert'}`（.djs 文档）——各自入口自己监听。
 */
import { HostUnsupported, type ExportReceipt, type HostConfig, type ProjectHost, type SnapshotList, type SnapshotRestore } from './host';

interface VsCodeApi {
  postMessage(message: unknown): void;
  getState<T = unknown>(): T | undefined;
  setState<T = unknown>(state: T): void;
}

declare global {
  interface Window { acquireVsCodeApi?: () => VsCodeApi }
}

let api: VsCodeApi | null = null;
function bridge(): VsCodeApi {
  if (api) return api;
  if (typeof window === 'undefined' || typeof window.acquireVsCodeApi !== 'function') {
    throw new HostUnsupported('acquireVsCodeApi', 'vscode');
  }
  api = window.acquireVsCodeApi();
  return api;
}

/** **一颗会话只准 acquire 一次**（真宿主实锤：第二次抛 "An instance of the VS Code API has already been
 *  acquired"——修前 DocApp 的 bridge 与这里各拿各的，doc 画布 ready/edit/completeBindings 全哑火）。
 *  所有要碰 vscode API 的模块都从这里取，⛔ 再 window.acquireVsCodeApi()。非壳环境（浏览器闸门）回 null。 */
export function getVsCodeApiOrNull(): VsCodeApi | null {
  try { return bridge(); } catch { return null; }
}

let seq = 0;
const pending = new Map<string, { resolve: (v: any) => void, reject: (e: any) => void, timer: ReturnType<typeof setTimeout> }>();

/** 宿主拒单交回的Error：除正文外还要带上**机读那一维**（R165，§4#18 的前端半颗）。
 *  修前这里只 `new Error(d.error)` ⇒ 扩展壳发了 `code`/`hint`/`trace` 而⛔ 一位听众（现读：`src/` 里无消费点），
 *  画布与 agent 只剩现象，分不出"被闸拦下"与"文件没了"——§9.5"最坏情况下 agent 自查"就靠这一维。
 *  ⚠ message⛔ 变（老调用方 `.message`/`String(e)` 的读数逐字同一颗），新键只在有值时挂。 */
export type HostRejected = Error & { code?: string, hint?: string, traceId?: string };
function hostReject(d: { error?: string, code?: string, hint?: string, trace?: string }): HostRejected {
  const err = new Error(d.error || 'Extension Host 返回失败') as HostRejected;
  if (d.code) err.code = d.code;
  if (d.hint) err.hint = d.hint;
  if (d.trace) err.traceId = d.trace;
  return err;
}

/** 收到 Extension Host 的应答：按 id 认领，认领不到的忽略（可能是上一批会话的尾巴） */
function onMessage(ev: MessageEvent) {
  const d = ev.data as { vvh?: string, id?: string, ok?: boolean, data?: any, error?: string, code?: string, hint?: string, trace?: string } | undefined;
  if (!d || d.vvh !== 'res' || !d.id) return;
  const wait = pending.get(d.id);
  if (!wait) return;
  pending.delete(d.id);
  clearTimeout(wait.timer);
  if (d.ok) wait.resolve(d.data);
  else wait.reject(hostReject(d));
}
if (typeof window !== 'undefined') window.addEventListener('message', onMessage);

// R666c（c3）：export＝桌面 bridgeSaveAsText 共用这颗主人（⛔ 第二份分块 base64 手搓）。
export const bytesToBase64 = (bytes: Uint8Array): string => {
  let bin = '';
  const CH = 0x8000;                       // 分块：String.fromCharCode(...大数组) 会栈溢出
  for (let i = 0; i < bytes.length; i += CH) bin += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + CH)));
  return btoa(bin);
};

export async function rpc<T>(method: string, args?: unknown, timeoutMs = 20000): Promise<T> {
  const id = `req${++seq}`;
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`VS Code 宿主调用超时：${method}`));
    }, timeoutMs);
    pending.set(id, { resolve, reject, timer });
    try {
      bridge().postMessage({ vvh: 'req', id, method, args });
    } catch (e) {
      clearTimeout(timer);
      pending.delete(id);
      reject(e instanceof Error ? e : new Error(String(e)));
    }
  });
}

export const vscodeHost: ProjectHost = {
  id: 'vscode',

  getConfig: () => rpc<HostConfig>('getConfig'),
  // R203/#155：就地改一颗——写前验证在宿主那颗折叠主人（类型/名单/上下限拒单带 why），回包＝新鲜全量
  updateConfig: (key: string, value: string | number | boolean) => rpc<HostConfig>('updateConfig', { key, value }),
  // 5 分钟：等用户在"另存为"对话框里操作（R299／#192 起回包是三颗各说一件事的对象：
  // 取消＝`cancelled:true`・写成＝`savedAs` 带落点・覆盖过＝`snapshot` 交出留下的版号）
  saveExportFile: async (bytes, defaultName, mime) =>
    rpc<ExportReceipt>('saveExportFile', { base64: bytesToBase64(bytes), defaultName, mime }, 300000),

  // 片 4（R135）：Problems/Output 的 workbench 接管——Extension Host 侧落
  // DiagnosticCollection / OutputChannel（dispatch 的 publishProblems/appendOutput 分支）。
  publishProblems: (items) => rpc<void>('publishProblems', { items }),
  appendOutput: (text) => rpc<void>('appendOutput', { text }),

  // 片 5-B2：主电路+子部件一批落成工作区 .djs（扩展侧做重名 (n) 递增；沙盒树经 watcher 自刷）
  copyToSandbox: (files) => rpc<string[]>('copyToSandbox', { files }),

  // 片 5-B1：旧 localStorage 档一次性迁成工作区真文件
  importLegacyData: (items) => rpc<string[]>('importLegacyData', { items }),

  // 片 5-B3 → R137：绑定关系按目录链解析（doc=文档相对路径；不传＝项目根表兼容旧调用）
  getAllBindings: (doc) => rpc<Record<string, string>>('getAllBindings', doc ? { doc } : {}),
  setDocBindings: (docName, bindings) => rpc<string>('setDocBindings', { docName, bindings }),

  // 片 5：画布双击器件 → 宿主开文本编辑器并滚到那一行
  jumpToSource: (file, line) => rpc<void>('jumpToSource', { file, line }),

  // R212·§4#2 收尾（一键开目录）：无实参＝闸（落点只在宿主手里，桥上⛔ 传路径）；
  // 会话里还没导出过＝宿主拒（NOT_FOUND），由调用方上屏
  revealLastExport: () => rpc<void>('revealLastExport', {}),

  // R289／#191 回退网消费端两臂（泛型实参写**命名接口**：内联对象带分号会截断 vscodeShell 那颗
  // 「前端调用表」尺的抽取，宿主名册上就会多出一颗"没人调"的方法而闸门看不见——desktop.ts 头部记过同款坑）
  listSnapshots: (path) => rpc<SnapshotList>('listSnapshots', { path }),
  restoreSnapshot: (path, seq) => rpc<SnapshotRestore>('restoreSnapshot', { path, seq }),
};

/**
 * 画布就绪握手（编译画布 Panel 侧，与 DocApp 的 doc ready 同族）：
 * 宿主在 html 赋值后立刻 postMessage 会被丢（webview 没装载完，真机实测＝首编译"还没有电路"）——
 * 挂载完先发 ready，宿主这才回推挂起的那颗编译单（compilePanel.flushPendingCompile）。
 * 复用上面已缓存的 bridge（⛔ 二次 acquireVsCodeApi 会抛）。
 */
export function notifyReady(): void {
  try { bridge().postMessage({ vvh: 'push', op: 'ready' }); }
  catch { /* 非壳环境：没有编译单可等 */ }
}
