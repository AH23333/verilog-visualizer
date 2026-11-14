/**
 * R476 · 大电路构建/仿真预算的唯一判据主人。
 *
 * R475 实测地板（真品 counter.djs 复制放大，浏览器探针）：
 *   new digitaljs.Circuit(layoutEngine:false) 14 颗=39ms｜420=751ms｜1400=3644ms｜4200=30869ms（≈n^1.9）。
 * 构建本身是 digitaljs/jointjs 数据层的**主线程同步重活**，不改库搬不动（worker 化＝R476 立项的
 * 根治线，⛔ 本批扩题）。能安全省掉的是构建前后那些**整图遍历的常数项**：
 *   · 常量折叠 foldArithConstants 的 transformCircuit 会 clone/遍历整张图（纯显示优化，跳过不改功能）；
 *   · 仿真每 tick 全图求值，步长下限必须随器件数抬（R475 三档，本批补 >10000 的第四档）。
 *
 * ⚠ 布局引擎**不在**这张预算里：编译产物没有坐标，layoutEngine:false 会把器件全堆在原点，
 *   大图也不能降级；elkjs 档基线（R475 立项欠账）仍需真机补测。
 */
import { clampSimIntervalForSize } from './simClock';

/** 超过这颗数就跳过常量折叠（R475 基线：1400 器件已 3.6s，整图 transform 是白搭的常数项）。 */
export const FOLD_SKIP_DEVICE_THRESHOLD = 1200;

export interface LargeCircuitBudget {
  /** 是否跑常量折叠（大图 false＝直接用原始 circuitJson，少一次整图 transform＋深拷贝）。 */
  foldConstants: boolean;
  /** 仿真步长下限（ms）——由 simClock 的同一张表算，⛔ 这里再抄一份。 */
  simIntervalFloorMs: number;
  /** 信号值 overlay 全图扫描间隔（ms）——见 valueLabelIntervalForSize。 */
  valueLabelIntervalMs: number;
  /** R483：jointjs view 每帧最多建几颗（0＝不启用，小图零行为差异）——见 viewBatchSizeForSize。 */
  viewBatchSize: number;
}

/**
 * R483 根治：displayOn 的 8 秒同步冻结＝jointjs 一次 updateViewsBatch 把 N 个 cell 全 updateView。
 * 给有限 batchSize 后 jointjs 自带的 rAF 递归会把渲染拆成逐帧（实测 600 器件：displayOn
 * 3813→728ms、最大帧间隙 3866→816ms、44 帧完成）。判据与阈值住这颗主人，⛔ Canvas 里再手写。
 *
 * 阈值取 FOLD_SKIP_DEVICE_THRESHOLD 同档（>1200）：小图 displayOn 本就 84~284ms，分批反而
 * 多出 rAF 调度开销；大图才付这层成本。批量 24＝实测每批 ~50ms，逐帧让出主线程。
 */
export const VIEW_BATCH_SIZE = 24;
export function viewBatchSizeForSize(deviceCount: number): number {
  const n = Number.isFinite(deviceCount) && deviceCount > 0 ? Math.floor(deviceCount) : 0;
  return n > FOLD_SKIP_DEVICE_THRESHOLD ? VIEW_BATCH_SIZE : 0;
}

/**
 * R478 真机分段（renderCostProbe.cjs，真 WebView2）：valueLabel 定时器每轮遍历
 * paper.model.getLinks() 并对每条命名线写 label/text —— 1050 连线一轮 24.5ms、
 * 420 器件（315 连线）一轮 8.3ms。旧形固定 300ms 一发 ⇒ 大图约 80ms/s 的常驻
 * 主线程占用，还叠在仿真每 tick 全图求值上（simClock 已把大图步长抬到 250~500ms）。
 * 大图降频到 1s / 2s：宁可信号值刷新慢，⛔ 让 300ms 全图写把仿真帧饿死。
 * 纯函数导出供单测直跑；小图保持 300ms 不变（零行为差异）。
 */
export function valueLabelIntervalForSize(deviceCount: number): number {
  const n = Number.isFinite(deviceCount) && deviceCount > 0 ? Math.floor(deviceCount) : 0;
  if (n > 5000) return 2000;
  if (n > FOLD_SKIP_DEVICE_THRESHOLD) return 1000;
  return 300;
}

export function largeCircuitBudget(deviceCount: number): LargeCircuitBudget {
  const n = Number.isFinite(deviceCount) && deviceCount > 0 ? Math.floor(deviceCount) : 0;
  return {
    foldConstants: n <= FOLD_SKIP_DEVICE_THRESHOLD,
    // clampSimIntervalForSize(0, n)＝纯下限（用户档更慢时由 Math.max 在真正调用处尊重）。
    simIntervalFloorMs: clampSimIntervalForSize(0, n),
    valueLabelIntervalMs: valueLabelIntervalForSize(n),
    viewBatchSize: viewBatchSizeForSize(n),
  };
}
