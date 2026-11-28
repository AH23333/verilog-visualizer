/**
 * fileService 抽象层（#202 R365 四切最后一颗）——消费方碰文件族的**唯一入口**。
 *
 * ── 为什么这层存在 ─────────────────────────────────────────────────────────
 * 文件族的桥调用点此前全住 `../host/desktop.ts`：消费方直摸 host 桥＝两壳分歧的扩散点——
 * 「这颗桥桌面有、扩展壳有没有」的知识散在每个调用点，谁都不对账，桥面一动就得全仓追人。
 * 本层把三样收成一份：
 *   · 接口面     IFileService（types.ts——十颗方法逐颗对桥，⛔ 发明宿主没有的能力）；
 *   · 委托实现   Tauri/Vscode 两 provider（providers.ts——委托面同一套，⛔ 第二套探测/RPC）；
 *   · 能力合同   CapKey/PROVIDER_CAPS（capabilities.ts——两壳覆盖面用 capabilities 说话）。
 * 消费方 `import { resolve } from '../lib/fileService'` 后壳不感知：auto 按壳探测、require 补不齐
 * 当场抛带说明的错（⛔ 拿运行期宿主拒单当"支持"）。resolve 每次现算（⛔ 记档/单例——探测必须
 * 每次现读，host.ts 形状 1 同款）；两 provider 无状态。
 *
 * ── RPC 名册随行（本层引用的每颗桥——加/摘/改名一颗都算名册事件）──────────────
 * 桥面调用点仍只有 desktop.ts 一处（R161 纪律：vscodeShell 的「前端调用表」读本文件为第三源），
 * 本层⛔ 直调 rpc()——名册闸读到的调用表零变化；「随行」的形态＝下面这张对照表（逐颗壳覆盖面
 * 的判据＝extension/src/dispatch.ts 的 RPC_METHODS，fileService.test.ts 拿 CAP_BRIDGES 两向钉）：
 *   readText     ← bridgeReadSource    （readSource    · 两壳在册）
 *   readTexts    ← bridgeReadSources   （readSources   · deskLocal 桌面独有）
 *   readAnyText  ← bridgeReadAnyText   （readAnyText   · deskLocal 桌面独有）
 *   childrenOf   ← bridgeChildrenOf    （childrenOf    · deskLocal 桌面独有）
 *   writeText    ← bridgeWriteTextFile （writeTextFile · 两壳在册）
 *   renamePath   ← bridgeRenamePath    （renamePath    · deskLocal 桌面独有）
 *   copyPath     ← bridgeCopyPath      （copyPath      · deskLocal 桌面独有）
 *   createFile   ← bridgeCreateFile    （createFile    · deskLocal 桌面独有）
 *   createFolder ← bridgeCreateFolder  （createFolder  · deskLocal 桌面独有）
 *   deletePath   ← bridgeDeletePath    （deletePath    · deskLocal 桌面独有）
 *
 * 消费方名单（本层在册的第二颗）：
 *   ① src/app/renameCrossFile.ts——采集读链 walkQuickOpenFiles＋逐颗 readText 走 resolve()；
 *      执行/撤销腿照旧桥直用（R365 只切读链，行为零变化）。
 *   ② src/app/reviewIo.ts（R590／#19）——逐块审阅面 `DiffReviewCard` 的三条动手腿按能力分岔：
 *      `anyText` 决定读腿（桌面 readAnyText ⇄ 扩展 readSource）、`write` 两壳同腿、`crud` 决定
 *      删档腿有无（扩展壳交 `undefined`＝那张脸不出）。消费方只认 provider 身份，⛔ 在组件里再判一次壳。
 */
export type {
  FileProviderId,
  IFileService,
} from './types';
export {
  CAP_BRIDGES,
  CAP_METHODS,
  PROVIDER_CAPS,
  resolve,
} from './capabilities';
export type { CapKey, ResolveOpts } from './capabilities';
export { tauriProvider, vscodeProvider } from './providers';
