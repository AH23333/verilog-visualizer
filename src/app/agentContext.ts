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
import credentialFiles from '../../shared/credentialFiles.json';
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

export interface AgentContextRef {
  path: string;
  kind: 'file' | 'dir';
}

export interface AgentContextPayload {
  focus: { path: string; selection: FocusSelection | null } | null;
  tree: ContextTree | null;
  /** 用户显式点名的文件/目录；只传根相对路径，不在这里读内容。 */
  refs?: AgentContextRef[];
  /** Rust agent_oc 补的段（影子 diff 摘要）——前端⛔ 填（它摸不着 git）。 */
  recentChanges?: string;
}

/** 显式引用帽：每轮 prompt 最多带 20 颗（⛔ 把整棵工程伪装成用户引用）。 */
export const AGENT_CONTEXT_REF_CAP = 20;

const CREDENTIAL_EXACT = new Set(credentialFiles.exact);
const CREDENTIAL_PREFIXES = credentialFiles.prefixes;
const CREDENTIAL_SUFFIXES = credentialFiles.suffixes;

/** 末段凭据档判（与 shared/credentialFiles.json 同表；大小写不敏）。 */
function isCredentialRefPath(path: string): boolean {
  const base = (path.split('/').pop() ?? '').toLowerCase();
  return CREDENTIAL_EXACT.has(base)
    || CREDENTIAL_PREFIXES.some((prefix) => base.startsWith(prefix))
    || CREDENTIAL_SUFFIXES.some((suffix) => base.endsWith(suffix));
}

/**
 * 用户显式引用归一（纯函数）：根相对、正斜杠、最多 20 颗、path+kind 去重。
 * 非法项逐颗跳过且绝不抛；绝对路径/盘符/父目录跳转/.git/.vv/凭据档一律拒。
 */
export function normalizeAgentContextRefs(input: unknown): AgentContextRef[] {
  if (!Array.isArray(input)) return [];
  const refs: AgentContextRef[] = [];
  const seen = new Set<string>();
  for (const item of input) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rawPath = (item as { path?: unknown }).path;
    const kind = (item as { kind?: unknown }).kind;
    if (typeof rawPath !== 'string' || (kind !== 'file' && kind !== 'dir')) continue;
    const path = rawPath.trim().replace(/\\/g, '/');
    // 根相对＝不打头斜杠（UNC 也在此拒）、无盘符、无父目录段；点段可归一掉。
    // eslint-disable-next-line no-control-regex -- 判据就是控制字符本身（注入护栏），字符类刻意含 \x00-\x1f
    if (!path || path.startsWith('/') || /^[A-Za-z]:/.test(path) || /[\u0000-\u001f\u007f\u2028\u2029]/.test(path)) continue;
    const segments = path.split('/').filter((segment) => segment !== '' && segment !== '.');
    if (segments.length === 0 || segments.some((segment) => segment === '..')) continue;
    if (segments.some((segment) => segment.toLowerCase() === '.git' || segment.toLowerCase() === '.vv')) continue;
    const normalizedPath = segments.join('/');
    if (/^[A-Za-z]:/.test(normalizedPath) || isCredentialRefPath(normalizedPath)) continue;
    const key = `${kind}\u0000${normalizedPath}`;
    if (seen.has(key)) continue;
    seen.add(key);
    refs.push({ path: normalizedPath, kind });
    if (refs.length >= AGENT_CONTEXT_REF_CAP) break;
  }
  return refs;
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
 *
 * F16（15 号档甲·预算）两刀面：
 *  · 深度判在**发枪前**——旧形波内 8 枪先烧 RPC（Promise.all 之后）再判深度丢结果：深层目录
 *    堆着每波白烧一轮。现在深目录根本不进队（深度 ≥SCAN_DEPTH 的子目录进队前即弃，RPC 零烧）。
 *  · focus 链预载——活动文件的祖先目录链（深度 <SCAN_DEPTH、不穿排除集者）先进队，BFS 先走
 *    焦点邻域：200 文件帽若咬，咬在非焦点面（Cursor 采集对活动文件置顶同族）。seen 防重访：
 *    链种入的目录稍后会被父层子目录再发现推一次（⛔ 双录两份文件）。focus 段独立恒保照旧——
 *    这里只是树帽的裁切序，主承诺不哑。
 */
export async function walkContextTree(
  listChildren: (path: string) => Promise<ContextChildren>,
  focusPath?: string | null,
): Promise<ContextTree> {
  const seen = new Set<string>(['']);
  const queue: string[] = [];
  const files: string[] = [];
  let visited = 0;
  let stoppedBy: 'files' | 'dirs' | null = null;
  let depthSkipped = false;
  // F16：focus 链预载——祖先目录逐级种进队首（根殿后补在链尾：焦点邻域先走，200 帽若咬咬在
  // 非焦点面）；穿排除目录/深过帽到界止步（排除与深度是全树同一颗尺，对链同样生效——链不能
  // 带 BFS 走不进去的地方）。
  if (typeof focusPath === 'string' && focusPath !== '') {
    const parts = focusPath.split('/').filter(Boolean);
    for (let i = 1; i < parts.length; i++) {
      if (isExcludedDirName(parts[i - 1])) break;
      if (i >= SCAN_DEPTH) { depthSkipped = true; break; }
      const rel = parts.slice(0, i).join('/');
      seen.add(rel);
      queue.push(rel);
    }
  }
  queue.push('');

  while (queue.length > 0 && !stoppedBy) {
    const wave = queue.splice(0, CONTEXT_TREE_CONCURRENCY);
    // F16：allSettled——根那一枪炸仍整颗 null（旧约不动）；其余目录炸＝该颗当空走。链种入的
    // 焦点祖先可能已不在盘上（新档未存盘/已删档）——旧形 Promise.all 会为它赔上整棵树。
    const settled = await Promise.allSettled(wave.map((dir) => listChildren(dir)));
    const results: ContextChildren[] = settled.map((r, i) => {
      if (r.status === 'fulfilled') return r.value;
      if (wave[i] === '') throw r.reason;
      return { dirs: [], files: [] };
    });
    for (let i = 0; i < wave.length; i++) {
      visited++;
      for (const f of results[i].files) {
        if (files.length >= CONTEXT_TREE_FILE_CAP) { stoppedBy = 'files'; break; }
        files.push(f.rel);
      }
      if (stoppedBy) break;
      for (const d of results[i].dirs) {
        if (isExcludedDirName(d.name)) continue;   // 与 quickOpen/scan_rels 同一颗排除集（⛔ 第二把尺）
        if (seen.has(d.rel)) continue;             // F16：链种入的目录防重访
        if (d.rel.split('/').filter(Boolean).length >= SCAN_DEPTH) { depthSkipped = true; continue; }   // F16：深度判挪发枪前——深目录不进队（旧形白烧 RPC 再丢）
        seen.add(d.rel);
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
    tree = await walkContextTree(listChildren, focus?.path ?? null);   // F16：focus 链预载——树帽的裁切序跟焦点走
  } catch { /* 走树炸＝段缺席（sidecar 排版只渲染在场的段），⛔ 拦发话 */ }
  return { focus: focus ? { path: focus.path, selection: focus.selection } : null, tree };
}
