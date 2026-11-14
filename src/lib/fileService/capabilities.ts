/**
 * 能力合同（#202 R365 四切最后一颗）：哪些桥两壳都有、哪些桌面独有——判据以调查为准，
 * 正本＝extension/src/dispatch.ts 的 `RPC_METHODS`（扩展壳名册 RPC_METHODS 那 22 颗，vscodeShell.test.ts
 * 那把对账锁的另一半）＋tests/unit/tauriMirror.test.ts 的 `DESK_LOCAL_RPC`（桌面单侧登记册）。
 * 本文件把那份名册折成 provider 级能力位：resolve({require}) 按它放行；fileService.test.ts 拿
 * CAP_BRIDGES 对 dispatch.ts 名册两向对账——名册动了，这层跟着动，这就是「RPC 名册随行」的落点。
 *
 * 调查在案、⛔ 别造的能力位：
 *  · `excludedDirsGate`——childrenOf 是**列示全量**（.git 照列，desktop.ts 原注），排除集闸住消费端
 *    （quickOpen walk 吃 shared/projectScan.isExcludedDirName，与 scan_rels/search.rs 同一颗尺）：
 *    那是走树纪律，⛔ 记成宿主能力。
 *  · `exists`——宿主没有这颗桥（同名探测走 childrenOf，externalDrop 先例），⛔ 凭空补位。
 */
import { isDesktopShell } from '../host/desktop';
import type { FileProviderId, IFileService } from './types';
import { tauriProvider, vscodeProvider } from './providers';

/** 能力位（六颗——IFileService 十颗方法按"两壳都有/桌面独有"分组的收口，逐组的方法与桥名见下两张表）。 */
export type CapKey = 'domainRead' | 'batchRead' | 'anyText' | 'tree' | 'write' | 'crud';

/**
 * 能力位 → 接口方法。对账尺：六组的并集必须与 IFileService 的方法集（id 外）**恰好齐平**——
 * 多了＝接口有方法没归组（能力表漏盖），少了＝能力位指到不存在的方法（死能力位）。
 * fileService.test.ts 用反射两向钉死。
 */
export const CAP_METHODS: Record<CapKey, readonly string[]> = {
  domainRead: ['readText'],
  batchRead: ['readTexts'],
  anyText: ['readAnyText'],
  tree: ['childrenOf'],
  write: ['writeText'],
  crud: ['createFile', 'createFolder', 'renamePath', 'copyPath', 'deletePath'],
};

/**
 * 能力位 → 既有桥名（RPC 名册随行的对账数据）：vscode 壳在册的能力 ⇔ 这几颗桥名都在 dispatch.ts
 * 的 `RPC_METHODS` 上；deskLocal 能力 ⇔ 桥名只长在桌面（DESK_LOCAL_RPC）。fileService.test.ts 拿
 * dispatch.ts 源码两向钉——名册进/摘一颗，这表与 PROVIDER_CAPS 必须同批随行。
 */
export const CAP_BRIDGES: Record<CapKey, readonly string[]> = {
  domainRead: ['readSource'],
  batchRead: ['readSources'],
  anyText: ['readAnyText'],
  tree: ['childrenOf'],
  write: ['writeTextFile'],
  crud: ['createFile', 'createFolder', 'renamePath', 'copyPath', 'deletePath'],
};

/**
 * provider 能力合同。tauri＝全量（桌面宿主实现 RPC_METHODS ∪ DESK_LOCAL_RPC）；
 * vscode＝扩展壳名册在册的两项（readSource/writeTextFile——采集读链与盖写够用；
 * 走树/批量/域外读/CRUD 是桌面独有）。vscode ⊂ tauri 是当前事实，fileService.test.ts 钉着。
 */
export const PROVIDER_CAPS: Record<FileProviderId, readonly CapKey[]> = {
  tauri: ['domainRead', 'batchRead', 'anyText', 'tree', 'write', 'crud'],
  vscode: ['domainRead', 'write'],
};

export interface ResolveOpts {
  /** 'auto'（缺省）＝按壳探测；'tauri'/'vscode'＝指名取 provider（探测器照样只认现行判据）。 */
  prefer?: 'auto' | 'tauri' | 'vscode';
  /** 能力底线：所选 provider 缺其中任何一颗＝抛带说明的错（fallback:true 时改放行）。 */
  require?: CapKey[];
  /** true＝require 缺而不抛，交回探测/指名的 provider 让调用方自担降级（缺口可查 PROVIDER_CAPS[service.id]）。 */
  fallback?: boolean;
}

/**
 * 取文件服务（本层唯一入口——消费方⛔ 直摸 host 桥）。**每次现算**（⛔ 记档/单例：探测必须每次
 * 现读——host.ts 形状 1 同款纪律，测试桩注入/运行期壳切换都要能当场看见）；provider 本体无状态。
 *
 * 壳探测**复用现行判据**，⛔ 第二套：desktop ⇔ `isDesktopShell()`（desktop.ts 是 `__TAURI__` 的
 * 唯一主人——R166/R167b 闸）；非 desktop 一律落 vscodeProvider——host.ts 口径「两壳在统一调用层
 * 同属 'vscode' 档」，browser 无壳时 provider 方法调用时与直摸桥同款抛 HostUnsupported（host.ts
 * 形状 2：⛔ 兜假成功），本层不在 resolve 时抢跑那颗抛（前置抛＝把调用点挪走＝行为分家）。
 */
export function resolve(opts: ResolveOpts = {}): IFileService {
  const prefer = opts.prefer ?? 'auto';
  const picked: FileProviderId = prefer === 'auto' ? (isDesktopShell() ? 'tauri' : 'vscode') : prefer;
  const require = opts.require ?? [];
  const missing = require.filter((k) => !PROVIDER_CAPS[picked].includes(k));
  if (missing.length > 0 && opts.fallback !== true) {
    throw new Error(
      `fileService.resolve：provider '${picked}' 缺能力 [${missing.join(', ')}]`
      + `（require=[${require.join(', ')}]；两壳覆盖面＝PROVIDER_CAPS，桌面独有桥＝CAP_BRIDGES 的 deskLocal 族）`,
    );
  }
  return picked === 'tauri' ? tauriProvider : vscodeProvider;
}
