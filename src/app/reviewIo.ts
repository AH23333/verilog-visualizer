/**
 * R590（#19 扩展壳审阅面）：逐块审阅面那两条动手腿的**能力分岔正本**。
 *
 * 为什么要有这颗档（立案＝真读源码，⛔ 猜）：`DiffReviewCard` 原先直摸 `bridgeReadAnyText`／
 * `bridgeWriteTextFile`／`bridgeDeletePath` 三颗桥。而 `src/lib/fileService/capabilities.ts` 的
 * `PROVIDER_CAPS.vscode = ['domainRead','write']` 写明：扩展壳在册的只有 `readSource`＋`writeTextFile`
 * 两颗，`readAnyText`／`deletePath` 都在 `DESK_LOCAL_RPC`（`tests/unit/vscodeShell.test.ts:339`）＝
 * **桌面本地**。`providers.ts` 头注又把这条口径钉死了：扩展壳直摸那两颗＝「运行期宿主拒单」——
 * 于是同一张脸在扩展壳会挂着一排按不动的钮＋一条「写回失败」错误行＝看起来像坏了。
 * 修法⛔ 在卡片里再判一次壳（那是第二套探测，host.ts 形状 1 那族病）：判据交回 `fileService.resolve()`
 * ——它复用现行判据（`isDesktopShell()`），消费方只认 provider 身份。
 *
 * 三条口径：
 *  · **对质腿**＝有 `anyText` 用 `readAnyText`（桌面：门面写可落域外文本档），否则退
 *    `readText`（扩展壳：`readSource` 的域界＝编译域 ∪ 部件，而扩展壳的门面写正落在这个域里——
 *    `toolsFs.writeSourceText` 与 `dispatch.ts:703` 那臂同一实现体，⛔ 拿「读得到一切」当承诺）。
 *  · **写回腿**＝`writeText(path, next, true)`——两壳在册，语义同一颗实现体（六道拒单＋写前快照网）。
 *  · **删档腿**＝只在有 `crud` 的壳交回；扩展壳交 `undefined`＝卡片**不出那张脸**（见 DiffReviewCard
 *    里那条「⛔ 摆一颗按不动的钮」）。这一态今天**两臂都进不来**（`writeReviewOf` 挡 `old===''`、
 *    AIPanel 的 file_edit 臂要 `old` 非空），留它只为「将来有臂交来 old=''」那一发不演假面。
 */
import { PROVIDER_CAPS, resolve, type IFileService } from '../lib/fileService';

/** 审阅面动手所需的三条腿（读＝现文对质、写＝回退落盘、删＝全新文件退档；缺哪条就不摆哪条钮）。 */
export interface ReviewIo {
  /** 盘上现文（对质用）。读不成＝抛（⛔ 回空串——空串会被当成「盘上就是空」而盖掉真内容）。 */
  read(path: string): Promise<string>;
  /** 整段正文盖回（overwrite＝true：这是用户亲手点的回退，不是 agent 抢写）。 */
  write(path: string, content: string): Promise<unknown>;
  /** 删档（进回收站）。缺席＝这颗壳没有这条腿。 */
  del?: (path: string) => Promise<unknown>;
}

/**
 * 按现行壳探测交回三条腿。`svc` 仅供测试注入（真跑一律走 `resolve`，⛔ 在调用点写第二套判据）。
 */
export function reviewIo(svc: IFileService = resolve({ require: ['domainRead', 'write'] })): ReviewIo {
  const caps = PROVIDER_CAPS[svc.id];
  const anyText = caps.includes('anyText');
  const crud = caps.includes('crud');
  return {
    read: async (path) => (anyText ? (await svc.readAnyText(path)).content : (await svc.readText(path)).content),
    write: (path, content) => svc.writeText(path, content, true),
    ...(crud ? { del: (path: string) => svc.deletePath(path) } : {}),
  };
}
