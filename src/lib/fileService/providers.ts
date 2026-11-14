/**
 * fileService 的两颗 provider（#202 R365 四切最后一颗）：**委托面**——把 IFileService 的每颗方法
 * 接到既有桥上，⛔ 在这里写第二套探测/第二套 RPC。调查实况（先读后写，2026-11-14）：vscodeHost.ts
 * 是两壳共用的 rpc **传输层**（Tauri 垫片注入同一颗 acquireVsCodeApi，协议一致＝故意的），文件族
 * 的调用点全住 desktop.ts（R161 名册纪律）——所以两 provider 的委托目标同是 desktop.ts 那套桥；
 * 壳间真正分的是**宿主实现覆盖面**（扩展壳 RPC_METHODS 22 颗，deskLocal 族只在桌面）——那份分岔
 * 的合同记在 capabilities.ts（PROVIDER_CAPS），本文件⛔ 假装抹平它。
 */
import {
  bridgeChildrenOf,
  bridgeCopyPath,
  bridgeCreateFile,
  bridgeCreateFolder,
  bridgeDeletePath,
  bridgeReadAnyText,
  bridgeReadSource,
  bridgeReadSources,
  bridgeRenamePath,
  bridgeWriteTextFile,
} from '../host/desktop';
import type { IFileService } from './types';

/**
 * 桌面壳 provider：桌面宿主实现文件族全部臂（RPC_METHODS ∪ DESK_LOCAL_RPC，见 tauriMirror.test.ts
 * 的登记册），能力位＝全量（capabilities.ts 的 PROVIDER_CAPS.tauri）。
 * ⛔ 死抽象：十颗方法逐颗接桥，没有一颗是摆设。
 */
export const tauriProvider: IFileService = {
  id: 'tauri',
  readText: (path) => bridgeReadSource(path),
  readTexts: (paths) => bridgeReadSources(paths),
  readAnyText: (path) => bridgeReadAnyText(path),
  childrenOf: (path) => bridgeChildrenOf(path),
  writeText: (path, content, overwrite) => bridgeWriteTextFile(path, content, overwrite),
  renamePath: (from, to) => bridgeRenamePath(from, to),
  copyPath: (from, to, overwrite) => bridgeCopyPath(from, to, overwrite),
  createFile: (path, content) => bridgeCreateFile(path, content),
  createFolder: (path) => bridgeCreateFolder(path),
  deletePath: (path) => bridgeDeletePath(path),
};

/**
 * 扩展壳 provider：委托面同一套（调用点只有 desktop.ts 一处）。在册缺口（childrenOf/readSources/
 * readAnyText/CRUD 五颗等 deskLocal 族）＝运行期宿主拒单——今天直摸桥也是这一枪（拒单还进 executeTool
 * 的账，§9.5「每次调用必进账」），⛔ 在这里前置假抛把那笔账演没了。调用方该看的是 capabilities.ts
 * 的 PROVIDER_CAPS.vsu／resolve({require})，⛔ 拿方法在场当能力承诺。
 */
export const vscodeProvider: IFileService = {
  id: 'vscode',
  readText: (path) => bridgeReadSource(path),
  readTexts: (paths) => bridgeReadSources(paths),
  readAnyText: (path) => bridgeReadAnyText(path),
  childrenOf: (path) => bridgeChildrenOf(path),
  writeText: (path, content, overwrite) => bridgeWriteTextFile(path, content, overwrite),
  renamePath: (from, to) => bridgeRenamePath(from, to),
  copyPath: (from, to, overwrite) => bridgeCopyPath(from, to, overwrite),
  createFile: (path, content) => bridgeCreateFile(path, content),
  createFolder: (path) => bridgeCreateFolder(path),
  deletePath: (path) => bridgeDeletePath(path),
};
