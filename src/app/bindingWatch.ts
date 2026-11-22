/**
 * U2/F11 绑定完整性观察引擎——"文件里有部件没绑完"这件事，从画布独享扩到三处出声：
 * 文件树徽标（UnifiedTree 行尾 ⚠）、问题面板落行（bind 源族）、（画布提示条由 gateSystem
 * 的 hard 桶另修）。
 *
 * 判据真源＝bindingMenu 同一颗 foldBindingRows（recorded＝已录／auto＝同名兜底未录／
 * 两者皆无＝hard 未绑），⛔ 第二套判定。
 *
 * 扫描纪律（对齐 explorer C4 帽族教训——⛔ 一次拉全仓）：
 *  · 懒扫＝目录清单落地那一刻才扫该层可绑域文件（UnifiedTree onDirsLoaded 喂）；
 *  · 并发 4・单档 >200KB 跳过记 skipped（未知＝不画徽标，⛔ 误判成干净也⛔ 谎报）；
 *  · 失效＝按目录清账重扫（onChanged/fsChanged/bindingsChanged 三触发共用 invalidateDir）；
 *  · 台账＝模块级 Map<rel, BindStatus>＋版本计数（quickInputService/configProblems 同款
 *    snapshot+subscribe 形——消费方 useSyncExternalStore 吃版本）。
 */
import { getHost } from '../lib/host/host';
import { bridgeReadSource, bridgeListSources, bridgeListDocs } from '../lib/host/desktop';
import { parseVerilogInstances } from '../lib/verilogParse';
import { foldBindingRows, djsInstanceTally } from './bindingRows';
import { isSandboxPath, isVerilogPath } from '../../shared/verilogDomain';
import { t } from '../i18n';

export interface BindStatus { hard: number; auto: number; skipped?: boolean }

const SIZE_CAP = 200_000;
const CONCURRENCY = 4;

const status = new Map<string, BindStatus>();
let version = 0;
const listeners = new Set<() => void>();
/** 部件候选缓存（一次 listSources/listDocs 两表——fsChanged 整波失效时随 invalidateAll 刷）。 */
let partsCache: { v: string[]; d: string[] } | null = null;
let partsPromise: Promise<void> | null = null;
/** 每目录当前在扫/已扫的文件集（invalidateDir 重扫的入料）。 */
const dirFiles = new Map<string, string[]>();
const inFlight = new Set<string>();

function bump(): void {
  version++;
  for (const cb of listeners) { try { cb(); } catch { /* 订阅方炸⛔ 带走扫描 */ } }
}

export function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}
export function getVersion(): number { return version; }
export function statusOf(rel: string): BindStatus | undefined { return status.get(rel); }

async function ensureParts(): Promise<void> {
  if (partsPromise) return partsPromise;
  partsPromise = (async () => {
    const [s, d] = await Promise.all([
      bridgeListSources().catch(() => ({ sources: [] as string[], total: 0, truncated: false })),
      bridgeListDocs().catch(() => ({ docs: [] as string[], total: 0, truncated: false })),
    ]);
    partsCache = { v: s.sources, d: d.docs };
    partsPromise = null;
  })();
  return partsPromise;
}

async function scanOne(rel: string): Promise<void> {
  if (inFlight.has(rel)) return;
  inFlight.add(rel);
  try {
    await ensureParts();
    const sandbox = isSandboxPath(rel);
    let body: string;
    try { body = (await bridgeReadSource(rel)).content; } catch { status.delete(rel); return; }
    if (body.length > SIZE_CAP) { status.set(rel, { hard: 0, auto: 0, skipped: true }); bump(); return; }
    const tally = new Map<string, number>();
    if (sandbox) { for (const [n, c] of djsInstanceTally(body)) tally.set(n, c); }
    else { for (const n of parseVerilogInstances(body)) tally.set(n, (tally.get(n) ?? 0) + 1); }
    if (!tally.size) { status.delete(rel); bump(); return; }
    const recorded = await (await getHost()).getAllBindings(rel).catch(() => ({} as Record<string, string>));
    const parts = (sandbox ? partsCache?.d : partsCache?.v) ?? [];
    const rows = foldBindingRows(rel, tally, recorded, parts.filter((p) => p !== rel));
    const hard = rows.filter((r) => !r.recorded && !r.auto).length;
    const auto = rows.filter((r) => !r.recorded && r.auto).length;
    if (hard || auto) status.set(rel, { hard, auto }); else status.delete(rel);
    bump();
  } finally { inFlight.delete(rel); }
}

/** 并发帽小队列（⛔ 一颗 Promise.all 全仓齐发——node_modules 会炸那族的轻量版）。 */
function enqueue(rels: string[]): void {
  let cursor = 0;
  const workers = Array.from({ length: CONCURRENCY }, () => {
    const step = async (): Promise<void> => {
      for (;;) {
        const rel = rels[cursor++];
        if (!rel) return;
        await scanOne(rel);
      }
    };
    void step().catch(() => { /* 单颗炸＝丢该行读数，⛔ 带走 worker 池 */ });
  });
  void workers;
}

/** 目录清单落地那一刻的挂载点（UnifiedTree 拉 childrenOf 成后喂）。 */
export function onDirsLoaded(dirRel: string, files: string[]): void {
  const bindable = files.filter((rel) => isVerilogPath(rel) || isSandboxPath(rel));
  if (!bindable.length) return;
  dirFiles.set(dirRel, bindable);
  enqueue(bindable);
}

/** 目录失效（UnifiedTree invalidateDirs 挂）：只清该目录（含深层前缀）账——重扫交给随后的
 *  fetchDir 落地经 onDirsLoaded 再喂（⛔ 此处再扫＝与树重取双跑）。 */
export function dropDir(dirRel: string): void {
  const prefix = dirRel ? `${dirRel.replace(/\/+$/, '')}/` : '';
  for (const rel of [...status.keys()]) if (rel.startsWith(prefix)) status.delete(rel);
  for (const rel of [...inFlight]) if (rel.startsWith(prefix)) inFlight.delete(rel);
  for (const d of [...dirFiles.keys()]) if (d === dirRel || d.startsWith(prefix)) dirFiles.delete(d);
  bump();
}

/** 全清（刷新钮/换工程——clearAndRefetch 挂）：部件缓存与目录账整本重开。 */
export function invalidateAll(): void {
  status.clear();
  dirFiles.clear();
  partsCache = null;
  partsPromise = null;
  bump();
}

/** 问题面板 bind 源族行（hard>0 才落行——auto 桶由树黄徽标与画布提示条承担，⛔ 面板灌噪音）。
 *  message 调用期现译（BottomPanel 每渲染重取——语言切换随动，SETTINGS_GROUPS 同款纪律）。 */
export function panelRows(): Array<{ path: string; message: string }> {
  const out: Array<{ path: string; message: string }> = [];
  for (const [rel, st] of status) if (st.hard > 0) out.push({ path: rel, message: t('{n} 个子部件实例未绑定部件文件', { n: st.hard }) });
  return out;
}
