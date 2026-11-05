/**
 * Agent 地基线·批②块⑤：**工作现场采集**——发话那一刻把「用户屏幕上正在发生什么」采成
 * 结构化 context（当前文件/选区＋工程树清单），经 agentRun args 随行（排版进 prompt 归
 * sidecar `formatContextBlock`——采集与排版分家，两边都是纯函数可直测）。
 *
 * 与 quickOpen 的走树**不同族**：那是「一次性盘点喂 palette」（帽 20k 文件/5k 目录），
 * 这是**每轮 prompt 都走一遍**的现场快照——延迟预算压着小帽（200 文件/120 目录/并发窗 8），
 * 帽自立（⛔ 拿 palette 的预算当现场的预算＝大工程每发一句话白走 5k 枪 RPC）。
 * 判据同源纪律照旧：跳目录集＝`shared/projectScan.isExcludedDirName` 同一颗、深度帽＝SCAN_DEPTH
 * 同一颗（⛔ 第二把尺）；任一帽咬下即停＋帽名照实注（search.rs「任一咬下即停＋点名」同族）。
 *
 * 开关（`vvh.ai.contextInject`，默认开）：关＝调用方**不带 context 字段**（字段缺席＝「没采」，
 * 与「采了但空」两态分得开——⛔ 带空壳）。采集失败（RPC 炸/没开源码格）＝那颗段照实缺席，
 * ⛔ 拦发话——发话的权利比现场重要（agent_oc 检查点同款纪律：影子没落成也照发）。
 *
 * 纯逻辑纪律（quickOpen.ts 同款）：本文件 ⛔ import RPC 桥——listChildren 由调用方注入
 * （生产＝AIPanel 递 bridgeChildrenOf，单测＝假树），node vitest 直跑。
 */
import { isExcludedDirName, SCAN_DEPTH } from '../../shared/projectScan';
import { currentFocus, type FocusInfo, type FocusSelection } from './workbenchFocus';

/* ── 预算帽（§11.2 全表的前端半）── */

/** 工程树文件颗数帽。 */
export const CONTEXT_TREE_FILE_CAP = 200;
/** 工程树目录访问帽（1 目录 1 枪 RPC——120 枪是每轮 prompt 的礼貌值）。 */
export const CONTEXT_TREE_DIR_CAP = 120;
/** BFS 并发窗（quickOpen 同值——桌面壳 IPC 的礼貌值）。 */
export const CONTEXT_TREE_CONCURRENCY = 8;

/** 开关的存储键与默认值（UI 临时态走 localStorage——quickOpen MRU 同档分档）。 */
export const CONTEXT_INJECT_KEY = 'vvh.ai.contextInject';

/** 开关现读（默认开——只有显式存 '0' 才关）。 */
export function isContextInjectEnabled(): boolean {
  try { return globalThis.localStorage?.getItem(CONTEXT_INJECT_KEY) !== '0'; } catch { return true; }
}

/** 开关写（AIPanel 状态行那颗钮的唯一写点）。 */
export function setContextInjectEnabled(on: boolean): void {
  try { globalThis.localStorage?.setItem(CONTEXT_INJECT_KEY, on ? '1' : '0'); } catch { /* 存储不在场＝下次起手照旧默认开 */ }
}

/* ── 形状（与 sidecar formatContextBlock 的入参同构——⛔ 两处各写一份字段名）── */

export interface ContextTree {
  files: string[];
  truncated: boolean;
  /** 哪颗帽咬下去/哪种跳过发生（'files'/'dirs'＝硬停；'depth'＝深过 SCAN_DEPTH 的目录没进——照 quickOpen 的 truncatedReason 三族）。 */
  truncatedBy: 'files' | 'dirs' | 'depth' | null;
}

export interface AgentContextPayload {
  focus: { path: string; selection: FocusSelection | null } | null;
  tree: ContextTree | null;
  /** Rust agent_oc 补的段（影子 diff 摘要）——前端⛔ 填（它摸不着 git）。 */
  recentChanges?: string;
}

/** childrenOf 回包的最小形状（结构兼容——QuickOpenChildren 同族）。 */
export interface ContextChildren {
  dirs: Array<{ rel: string; name: string }>;
  files: Array<{ rel: string }>;
}

/**
 * 工程树走查（纯逻辑——listChildren 注入：生产＝bridgeChildrenOf，单测＝假树）：
 * BFS 全树走，文件收进清单（稳定序＝走查序），帽咬即停＋点名是哪颗。
 * 跳目录集与深度帽吃 quickOpen 同一颗判据（⛔ 第二套）；返回 null 只有一种：根那一枪就炸
 * （调用方 catch 后 tree 照实缺席）。
 */
export async function walkContextTree(
  listChildren: (path: string) => Promise<ContextChildren>,
): Promise<ContextTree> {
  const queue: string[] = [''];
  const files: string[] = [];
  let visited = 0;
  let stoppedBy: 'files' | 'dirs' | null = null;
  let depthSkipped = false;

  while (queue.length > 0 && !stoppedBy) {
    const wave = queue.splice(0, CONTEXT_TREE_CONCURRENCY);
    const results = await Promise.all(wave.map((dir) => listChildren(dir)));
    for (let i = 0; i < wave.length; i++) {
      const dir = wave[i];
      if (dir !== '' && dir.split('/').filter(Boolean).length >= SCAN_DEPTH) { depthSkipped = true; continue; }
      visited++;
      for (const f of results[i].files) {
        if (files.length >= CONTEXT_TREE_FILE_CAP) { stoppedBy = 'files'; break; }
        files.push(f.rel);
      }
      if (stoppedBy) break;
      for (const d of results[i].dirs) {
        if (isExcludedDirName(d.name)) continue;   // 与 quickOpen/scan_rels 同一颗排除集（⛔ 第二把尺）
        queue.push(d.rel);
      }
    }
    if (!stoppedBy && visited > CONTEXT_TREE_DIR_CAP) stoppedBy = 'dirs';
  }
  // 硬停优先；没硬停但跳过过深目录＝'depth' 照注（quickOpen truncatedReason 同族——⛔ 静默少一截）
  const truncatedBy: ContextTree['truncatedBy'] = stoppedBy ?? (depthSkipped ? 'depth' : null);
  return { files, truncated: truncatedBy !== null, truncatedBy };
}

/**
 * 采集壳：focus 现问台账、tree 走注入的 lister（生产＝bridgeChildrenOf，AIPanel 递）。
 * 任一段炸＝那颗段照实缺席（⛔ 拦发话）；两段都没采到也照交 `{focus:null, tree:null}`——
 * Rust 侧还可能补最近改动段，缺席与否是「开关管的事」（关＝根本不调本颗），⛔ 在这里替开关做决定。
 */
export async function collectAgentContext(
  listChildren: (path: string) => Promise<ContextChildren>,
): Promise<AgentContextPayload> {
  const focus: FocusInfo | null = currentFocus();
  let tree: ContextTree | null = null;
  try {
    tree = await walkContextTree(listChildren);
  } catch { /* 走树炸＝段缺席（sidecar 排版只渲染在场的段），⛔ 拦发话 */ }
  return { focus: focus ? { path: focus.path, selection: focus.selection } : null, tree };
}
