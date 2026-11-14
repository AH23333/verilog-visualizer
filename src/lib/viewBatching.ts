/**
 * R483 · 大电路 `displayOn` 同步冻结的根治：jointjs view **分帧渲染**。
 *
 * ## 病根（headless Edge 真浏览器归因，scripts/r483Probe.cjs）
 * `public/digitaljs.js` 的 jointjs `Dh = 1/0`（`updateViewsBatch` 默认 batchSize＝Infinity），
 * 而 digitaljs `_makePaper` 末尾 `i.unfreeze()` 无参 ⇒ `updateViewsBatch({})` 在**一次同步调用**
 * 里给全部 cell 跑 `updateView`（600 器件合成图：2103 次 updateView＝7.6s，占 displayOn 的绝对大头；
 * `createViewForModel` 只 100ms ⇒ 方案册「建 view 是瓶颈」的措辞按本次归因细化）。
 * R478 真机 1400 器件 displayOn 7.4s／冷态 26s 即这一枪，主线程整块冻结＝用户「编译大型电路卡死」。
 *
 * ## 修法（⛔ 改库、⛔ worker、⛔ 减 view 数）
 * jointjs 自带 `updateViewsAsync` 用 requestAnimationFrame 递归分批，只差一个**有限 batchSize**。
 * 实测两条否定项：
 *  · 只 hook `unfreeze` 传 batchSize ⇒ **无效**（同步 `updateViews` 的 do-while 绕过 unfreeze 参数）；
 *  · `circuit.on('new:paper')` 里 hook ⇒ **太晚**（事件在 `_makePaper` 内部 unfreeze 之后才触发，
 *    首次全量 batch 已跑完，实测 displayOn 仍 4.6s）；
 *  · 只有**在 displayOn 之前 hook Paper 原型的 `updateViewsBatch`** 有效：
 *    600 器件图 displayOn 3813ms → 728ms，最大帧间隙 3866ms → 816ms，渲染分到 44 帧逐帧完成。
 *
 * ## 零行为差异的门控
 * hook 装在原型上但**默认直通**：只有 `armViewBatch(n)` 被显式调用（大图构建前）才放行一批；
 * 首个 `updateViewsBatch` 把 n **粘到该 paper 实例**（`__vvViewBatch`），后续 async 帧认这个实例标记，
 * 不依赖全局窗口 ⇒ 无复位竞态、不影响别处 paper（沙盒/展开图/导出）。
 * 小图不 arm ⇒ pendingBatch 恒 0 ⇒ 每个 paper 都直通，库行为逐字不变。
 *
 * ⚠ `armViewBatch` 与紧随其后的 `displayOn` 必须在**同一段同步代码**里：首批 batch 在 displayOn
 * 内部同步触发，pendingBatch 不会被别的 paper 抢走（JS 单线程）。
 */
export type UpdateBatchArgs = Record<string, unknown>;
export type UpdateBatchResult = { updated: number; empty: boolean; [k: string]: unknown };

/** 纯判据：给 jointjs 的 updateViewsBatch 参数注入有限的 batchSize。抽出供单测直跑。 */
export function batchArgsFor(t: UpdateBatchArgs | undefined, cap: number): UpdateBatchArgs {
  if (!cap) return t || {};
  const given = typeof t?.batchSize === 'number' ? (t.batchSize as number) : cap;
  return { ...(t || {}), batchSize: Math.min(given, cap) };
}

let installed = false;
let pendingBatch = 0;

/** 惰性探针：2-cell 极简电路只为拿 Paper 原型（UMD 压缩后 `$h` 在闭包里，导出面没有 Paper 类）。 */
const PROBE_CIRCUIT = {
  devices: {
    a: { type: 'Input', bits: 1, net: 'x' },
    b: { type: 'Output', bits: 1, net: 'y' },
  },
  connectors: [{ from: { id: 'a', port: 'out' }, to: { id: 'b', port: 'in' }, name: 'w' }],
};

/**
 * 幂等安装。返回是否装上；失败（老版本库没有 updateViewsBatch）时调用方须**静默降级**为旧行为，
 * ⛔ 让根治层把构建弄崩。探针 DOM 立刻摘除，circuit shutdown，不留残留。
 */
export function installViewBatching(digitaljs: any): boolean {
  if (installed) return true;
  if (!digitaljs || typeof digitaljs.Circuit !== 'function' || typeof document === 'undefined') return false;
  let host: HTMLDivElement | null = null;
  try {
    host = document.createElement('div');
    host.style.cssText = 'position:absolute;left:-99999px;width:1px;height:1px;overflow:hidden';
    document.body.appendChild(host);
    const probe = new digitaljs.Circuit(PROBE_CIRCUIT, { layoutEngine: false });
    const paper = probe.displayOn(host);
    const proto = Object.getPrototypeOf(paper);
    if (!proto || typeof proto.updateViewsBatch !== 'function') return false;
    const orig = proto.updateViewsBatch as (this: any, t?: UpdateBatchArgs) => UpdateBatchResult;
    proto.updateViewsBatch = function (this: any, t?: UpdateBatchArgs): UpdateBatchResult {
      let cap = this.__vvViewBatch as number | undefined;
      if (cap === undefined && pendingBatch > 0) {
        cap = pendingBatch;
        this.__vvViewBatch = cap;
        pendingBatch = 0;                       // 粘到这一颗 paper，后续 async 帧认实例标记
      }
      // cap 为 0/undefined ⇒ 连参数对象都不动，零行为差异（⛔ 传个空对象改变库内部判定）
      if (!cap) return orig.call(this, t);
      return orig.call(this, batchArgsFor(t, cap));
    };
    installed = true;
    try { probe.stop?.(); } catch { /* ignore */ }
    try { probe.shutdown?.(); } catch { /* ignore */ }
    return true;
  } catch {
    return false;
  } finally {
    try { host?.remove(); } catch { /* ignore */ }
  }
}

/** 大图构建前调用；size<=0 表示不启用。必须在 displayOn 之前的同一段同步代码里。 */
export function armViewBatch(size: number): void {
  if (installed && Number.isFinite(size) && size > 0) pendingBatch = Math.floor(size);
}

export function isViewBatchingInstalled(): boolean { return installed; }

/** 仅供单测隔离用（⛔ 生产调用）。 */
export function __resetViewBatchingForTest(): void {
  installed = false;
  pendingBatch = 0;
}
