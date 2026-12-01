/**
 * R630／#237 副案：仿真「单步」正芯从 Canvas.tsx 抽出共享——编译画布与沙盒画布
 * 同一颗 stepOnce 语义（⛔ 第二份实现）。
 *
 * 立案事实（幕 t1 字据 .tmpbuild/r630t1.out.log）：
 *  · sim.step 的画布命令 simStep 只有 CanvasApp（编译画布）接臂；SandboxCanvas
 *    的 canvasCmd 表里⛔ simStep——沙盒语境下 step 打空（回执来自编译画布或
 *    boolean-true 兜底），沙盒引擎纹丝不动。
 *  · 沙盒原「单步」按钮臂 `circuit.updateGatesNext?.()` + catch{} 全吞：
 *    实测 updateGatesNext 首发即 throw（Cannot read properties of undefined
 *    (reading 'size')），按钮＝安慰剂。
 * 语义（与编译画布 stepOnce 逐字同源）：先停表保证不在自动跑；无 Clock＝纯组合，
 * 沉降一拍队列即完成；有 Clock＝拉低沉降→拉高沉降＝走一个上升沿。
 */

/** 读器件输出信号向量（属性访问器形——⛔ 直读 cell.outputSignals，见 Canvas 原注释）。 */
export const outSig = (cell: any) => {
  const o = (cell && (cell.get?.('outputSignals') || cell.outputSignals)) || {};
  return o.out ?? Object.values(o)[0];
};

/**
 * 写器件的输出电平。⛔ 手写 `_bvec[0]=x; _avec={}`——digitaljs 把 `_avec` 当
 * 「已定义」掩码，`{}`＝x 不是 0（会把时钟拉成 x，上升沿判不到）。一律 fromBin。
 */
export const simSetOutBit = (cell: any, one: boolean): boolean => {
  try {
    const o = (cell && (cell.get?.('outputSignals') || cell.outputSignals)) || {};
    const sig = o.out ?? Object.values(o)[0];
    const C = sig && sig.constructor;
    if (!C || typeof C.fromBin !== 'function') return false;
    // R650：负 bits 让 repeat 抛 RangeError 被本 try 吞＝写电平静默失败（仿真假死）——源头钳 int
    const bits = Math.max(1, Math.min(4096, Math.trunc(Number(cell.get('bits')) || 1)));
    const vec = C.fromBin(one ? '1'.repeat(bits) : '0'.repeat(bits), bits);
    cell.set('outputSignals', { ...o, out: vec });
    return true;
  } catch { return false; }
};

/** 读器件输出电平（'0' / '1' / 其它＝未定）；向量坏了也不炸。 */
export const simReadOutBit = (cell: any): string => {
  try {
    const s = outSig(cell);
    return s == null ? 'x' : String(s).replace(/^Vector3vl\s+/, '');
  } catch { return 'x'; }
};

/**
 * 沉降：反复推进引擎队列直到当前时间片排空。一次 updateGatesNext() 只消费一个片，
 * 深层组合逻辑（乘法器/加法器树）一轮排不干净，表现为「走了一个时钟沿但输出
 * 一动不动」；上限片数防死循环。
 */
export const simSettle = (circuit: any, maxSteps = 24) => {
  const eng = circuit?._engine || circuit;
  for (let i = 0; i < maxSteps; i++) {
    try {
      if (typeof eng.updateGatesNext !== 'function') { if (i === 0) circuit.updateGatesNext?.(); break; }
      const peek = eng._pq?.peek?.();
      if (peek != null && eng._tick != null && peek >= eng._tick) { if (i === 0) eng.updateGatesNext(); break; }
      eng.updateGatesNext();
    } catch { break; }
  }
};

/**
 * 单步一帧：elements＝画布现取（paper.model.getElements()），circuit＝circuitRef 现主。
 * 编译画布 stepOnce 与沙盒 simStep 臂／单步按钮共用。
 */
export function stepOnceOn(circuit: any, elements: any[]): void {
  if (!circuit) return;
  try { circuit.stop(); } catch { /* 没在跑＝本来就停 */ }
  try {
    const clocks: any[] = [];
    for (const el of elements) {
      if (String(el.get?.('type')) === 'Clock') clocks.push(el);
    }
    if (clocks.length === 0) { simSettle(circuit, 24); return; }
    for (const clk of clocks) simSetOutBit(clk, false);
    simSettle(circuit, 24);
    for (const clk of clocks) simSetOutBit(clk, true);
    simSettle(circuit, 24);
  } catch { /* step is cosmetic——⛔ 让它吞掉 throw 后还谎报成功：回执由调用方给 */ }
}
