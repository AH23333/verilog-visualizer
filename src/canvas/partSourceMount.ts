// ============================================================================
// R465／#202（部件绑定全链·层1）：编译画布的**工程 .djs 部件源**挂载引擎。
//
// 断点形状（本刀修的就是它）：编译画布（CanvasApp）从来不调 `gateSystem.setPartFileSource`
// ⇒ `resolvePartRef` 永远回落 `sandboxStore.list()`（localStorage 旧档）⇒ **工程里的 .djs
// 部件永远不在源里**。在场消费端：「复制到沙盒」的 `stripBoundInlineJson` → `partExists`
// 恒 false ⇒ 内嵌快照永远剥不动（实例和部件文件从此两份真源）；后续任何吃 `resolvePartRef`
// 的通路在这扇窗里同样全瞎。
//
// 与 Doc 模式的差异（为什么要单独一颗引擎）：doc 画布的部件源由宿主 init/siblings **推送**
// （R162/R386），编译画布没有那条推送——部件源要**自己拉**：清单＝工程**全部** .djs
// （⛔ 只 siblings），正文/roles/绑定表全走宿主桥（⛔ localStorage 兜底）。
//
// 为什么映射吃 `src/lib/docPartSource.ts` 那颗（不另写）：DocApp 的 makePartSource 是
// siblings→伪 SandboxFile 的先例正主，两处各抄一份＝#153 那一族漂移面。
//
// 挂载纪律（多格串台先例＝`partSearchRegistry.register/unregister` 的身份比对）：
// 模块级单例 `partFileSource` 谁最后挂谁在台；`dispose` **只在我们还挂在台上时**摘
// （identity 比对）——工作台同窗双格（R367：CanvasPanel+DocPanel）下后挂的 doc 格源
// ⛔ 被我们误摘。取数与上台**原子**：全部拉成功才换源，半途失败＝保持现挂（⛔ 半份清单上台）。
// ============================================================================
import { makePartSource, type Sibling } from '../lib/docPartSource';
import { getPartFileSource, setPartFileSource } from '../lib/gateSystem';
import { rolesMapOf, type RolesMap } from '../../shared/rolesLayer';
import { parentDir } from '../lib/vpath';
import type { SandboxFile } from '../store/sandboxStore';

/** 宿主桥的最小面（实参纪律：全部根相对名）。真桥＝`src/lib/host/desktop.ts` 那几颗 RPC；
 *  单测注入假桥（`autoRecompile.test` 同款依赖注入格形，⛔ 起浏览器碰运气）。 */
export interface HostPartBridge {
  /** 工程 .djs 清单（根相对名）。`truncated`＝清单帽咬下去了：帽外颗不在源里＝诚实缺（⛔ 假装全） */
  listDocs(): Promise<{ docs: string[]; total: number; truncated: boolean }>;
  /** 批量读正文（桌面壳臂）。回包 Map：缺席/null＝这颗读不到（逐颗兜底再读不到＝缺席） */
  readSources(paths: string[]): Promise<Map<string, string | null>>;
  /** 逐颗读正文兜底：扩展壳没有批量臂、批量整单炸、帽外补漏——都靠这一颗顶（读不到＝抛） */
  readText(rel: string): Promise<string>;
  /** 读一张工程内文本（roles 表的原料＝各目录 `.verilogviz.json`，域外扩展名 readSource ⛔ 收）。
   *  扩展壳没有这颗臂＝抛：调用方按"没有角色条目"折缺省 part（与桌面 doc_role_of 同款降级）。 */
  readMetaTable(rel: string): Promise<string>;
  /** 目录链合并后的绑定表（doc 缺席＝工程根表）。值＝layerFold 折回**根相对**的部件文件名 */
  getAllBindings(doc?: string): Promise<Record<string, string>>;
}

export interface MountedPartSource {
  /** 重拉清单/正文/roles/绑定表并重挂（bindingsChanged 推送的消费口）。永不 reject：
   *  失败＝保持现挂、回报 false（部件源是缓理性的挂件，⛔ 把重拉炸成编译面红字） */
  refresh(): Promise<boolean>;
  /** 摘源。**只在我们还挂在台上时**摘（identity 比对＝partSearchRegistry.unregister 同款纪律）；
   *  幂等，重入无害 */
  dispose(): void;
}

const META_FILE = '.verilogviz.json';

/** 一颗 .djs 的 role 折法＝桌面宿主 `doc_role_of`（protocol.rs:700）的同一颗语义：
 *  **只读本档所在目录**那张表的 roles 段（⛔ 目录链上层不参与），键＝本层相对名，值只认
 *  字面 'circuit'，其余（缺席/词表外大小写）一律缺省 part。形状判据＝shared/rolesLayer
 *  （两壳共用那颗主人，⛔ 在这里另写一份形状判）。 */
export function roleOfDoc(roles: RolesMap | null | undefined, rel: string): 'part' | 'circuit' {
  const dir = parentDir(rel);
  const base = dir ? rel.slice(dir.length + 1) : rel;
  return roles?.[base] === 'circuit' ? 'circuit' : 'part';
}

/**
 * 拉工程 .djs 全量 → 折 roles → 折绑定表 → `makePartSource` → `setPartFileSource` 上台。
 * `doc`＝按哪颗文档的目录链折绑定表（编译画布＝`?src=` 那颗入口；缺席＝工程根表）。
 * 返回挂载柄；清单/正文这些**取数**炸了＝整挂失败抛出（调用方回落沙盒旧档，⛔ 半份上台）。
 */
export async function mountProjectPartSource(bridge: HostPartBridge, doc?: string): Promise<MountedPartSource> {
  let disposed = false;
  let mounted: (() => SandboxFile[]) | null = null;
  const pull = async (): Promise<void> => {
    const listed = await bridge.listDocs();
    const docs = listed.docs;
    // 正文：批量一枪（桌面臂 p50 9.8ms/枪，N 颗塌一枪）；批量通道炸/缺席（扩展壳 dispatch
    // 没这颗臂）/回包缺席＝逐颗兜底——兜底再读不到＝这颗缺席（宿主真话，⛔ 编空正文上台）
    let batch = new Map<string, string | null>();
    try { batch = await bridge.readSources(docs); } catch { /* 扩展壳/假宿主无批量臂：逐颗兜底 */ }
    // roles：一张目录表只读一遍（同目录 N 颗 ⛔ N 枪）；表读不到/段形状坏＝没有角色条目（缺省 part）
    const dirs = new Set<string>(docs.map((rel) => parentDir(rel)));
    const tables = new Map<string, RolesMap | null>();
    await Promise.all([...dirs].map(async (dir) => {
      try {
        const raw = await bridge.readMetaTable(dir ? `${dir}/${META_FILE}` : META_FILE);
        const parsed: unknown = JSON.parse(raw);
        tables.set(dir, rolesMapOf(parsed && typeof parsed === 'object' && !Array.isArray(parsed)
          ? parsed as Record<string, unknown> : null) ?? null);
      } catch { tables.set(dir, null); }
    }));
    const siblings: Sibling[] = [];
    for (const rel of docs) {
      let content = batch.get(rel) ?? null;
      if (content === null) {
        try { content = await bridge.readText(rel); } catch { continue; }
      }
      siblings.push({ name: rel, content, role: roleOfDoc(tables.get(parentDir(rel)), rel) });
    }
    // 绑定表：只喂 makePartSource 的排头序（resolvePartRef 的显式最高优先另走 activePartBindings
    // 单例——那颗由 SandboxCanvas effect 喂，这颗引擎⛔ 碰＝多格串台）。读不到＝无显式绑定，打分照旧。
    let binds = new Map<string, string>();
    try { binds = new Map(Object.entries((await bridge.getAllBindings(doc)) || {})); } catch { /* 表读不到＝打分照旧 */ }
    const src = makePartSource(siblings, binds);
    if (disposed) return;            // 摘了才拉完＝⛔ 再上台（StrictMode 双挂/换源竞态的守门）
    mounted = src;
    setPartFileSource(src);
  };
  await pull();
  return {
    refresh: async () => {
      if (disposed) return false;
      try { await pull(); return true; }
      catch (e) { console.warn('Failed to refresh compile-canvas part source', e); return false; }
    },
    dispose: () => {
      disposed = true;
      if (mounted && getPartFileSource() === mounted) setPartFileSource(null);
      mounted = null;
    },
  };
}
