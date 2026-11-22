/**
 * R502-C（35§2「两套量纲」收口）：仿真速度滑条的共享量纲表——两条工具栏同投影，⛔ 各写一遍。
 * 旧形漂移：编译模式 0.01 步快度归一（换算出任意整数 ms）vs 沙盒 5ms 量化＝同一设置两套精度。
 * 收口形：5–200ms、5ms 量化、右滑更快（滑条吃翻转域 FLIP−ms）；默认 10ms（两模式同值）。
 */
export const SIM_SPEED_MIN_MS = 5;
export const SIM_SPEED_MAX_MS = 200;
export const SIM_SPEED_STEP_MS = 5;
export const SIM_SPEED_FLIP_MS = SIM_SPEED_MIN_MS + SIM_SPEED_MAX_MS;   // 205：翻转域（右滑更快）
export const SIM_SPEED_DEFAULT_MS = 10;

/**
 * 仿真步进间隔的唯一写法。
 *
 * 上游 digitaljs 的定时器只在 start() 里读一次 `_interval_ms`：
 *   start(){ this._interval = setInterval(() => {…}, this._interval_ms) }
 *   set interval(t){ this._interval_ms = t }        // 只改字段，不动已经起好的表
 * 所以"运行中光写 circuit.interval"是不生效的 —— r62 实测：拨到 5ms 后同样的采样窗口里
 * 信号只翻了 2 次（和 200ms 档的 1 次几乎一样）。改档必须把表重起一遍。
 */
export function setSimInterval(circuit: any, ms: number, startIfStopped = false, deviceCount?: number): void {
  if (!circuit) return;
  const eff = deviceCount === undefined ? ms : clampSimIntervalForSize(ms, deviceCount);
  try {
    circuit.interval = eff;
    if (circuit.running) { circuit.stop(); circuit.start(); }
    else if (startIfStopped) circuit.start();
  } catch { /* 引擎未就绪 / 这一版不认这个属性 */ }
}

/**
 * R475（用户报障「大型电路仿真卡死」实测口径）：仿真步长下限钳制。
 * digitaljs 的每个 tick 是全图求值——真品 counter.djs 复制放大实测：构建 1400 器件 ≈3.6s、
 * 4200 ≈31s（超线性），单步求值与器件数同阶。用户档 10ms 配大电路＝每帧都欠账，
 * setInterval 连播把渲染饿死＝"点运行就卡死"。下限表（保守档，宁慢不冻）：
 *   ≤800 器件不抬；>800 → ≥50ms；>2000 → ≥100ms；>5000 → ≥250ms；>10000 → ≥500ms。
 * R476 补第四档：R475 上限 250ms 对 20000 器件（硬帽边界）的单 tick 全图求值仍不够——
 * setInterval 连播会把渲染饿死＝「点运行就卡死」。宁慢不冻，用户档更慢照 Math.max 尊重。
 * 纯函数导出供单测直跑；调用方交 deviceCount（paper/circuitJson 现读），⛔ 引擎内部猜。
 */
export function clampSimIntervalForSize(ms: number, deviceCount: number): number {
  const floor = deviceCount > 10000 ? 500 : deviceCount > 5000 ? 250 : deviceCount > 2000 ? 100 : deviceCount > 800 ? 50 : 0;
  return Math.max(ms, floor);
}

/**
 * R541·C9（18 号档）：宿主推来的 simSpeed ms 的唯一量纲闸。
 * 旧形 canvasPushRef 直写 settingsStore 无钳无量化——`{ms:0}`/负数/1e9 照进店，
 * ≤800 器件时钳制地板不生效，setInterval 连播饿死渲染＝R475 症状在地板之下回潮。
 * 过共享量纲表：5–200ms、5ms 量化（R502——与两条工具栏滑条同投影）。
 */
export function quantizeSimSpeedMs(ms: number): number {
  const q = Math.round(ms / SIM_SPEED_STEP_MS) * SIM_SPEED_STEP_MS;
  return Math.min(SIM_SPEED_MAX_MS, Math.max(SIM_SPEED_MIN_MS, q));
}
