// @vitest-environment node
// R630／#237 副案：stepOnceOn 共享正芯（编译画布 stepOnce 与沙盒 simStep/单步按钮同一颗）。
// 定罪字据：.tmpbuild/r630t1.out.log（沙盒 step 后 nets 原样——旧臂 updateGatesNext 首发即
// throw 被 catch 吞＝空炮）＋r630t3.out.log（主案：updateGates 整图强刷污染，围栏在
// p99-sandbox-observation.test.ts）。
import { describe, expect, it, vi } from 'vitest';
import { stepOnceOn, simSettle, simSetOutBit } from '../../src/lib/simStepOnce';

/** 假 digitaljs 向量类：fromBin 造「值＋位宽」的最小形。 */
class FakeVec {
  constructor(public bits: number, public bin: string) {}
  static fromBin(bin: string, bits: number) { return new FakeVec(bits, bin); }
  toString() { return `Vector3vl ${this.bin}`; }
}
function makeCircuit(opts: { ticks?: number } = {}) {
  const updateGatesNext = vi.fn();
  const stop = vi.fn();
  let fired = 0;
  const circuit = {
    stop,
    _pq: { peek: () => (fired++ >= (opts.ticks ?? 1) ? 999 : 0) },
    _tick: 1,
    updateGatesNext,
  };
  return { circuit, updateGatesNext, stop };
}
function makeClock(bits = 1) {
  const writes: Array<{ bin: string; bits: number }> = [];
  const cell = {
    get: (k: string) => (k === 'type' ? 'Clock' : k === 'bits' ? bits : k === 'outputSignals' ? { out: new FakeVec(bits, '0'.repeat(bits)) } : undefined),
    set: (k: string, v: any) => { if (k === 'outputSignals') writes.push({ bin: v.out.bin, bits: v.out.bits }); },
  };
  return { cell, writes };
}

describe('R630 stepOnceOn 共享正芯', () => {
  it('① 无 Clock＝纯组合：先停表，沉降一帧（updateGatesNext 恰 1 发）', () => {
    const { circuit, updateGatesNext, stop } = makeCircuit({ ticks: 0 });
    stepOnceOn(circuit, []);
    expect(stop).toHaveBeenCalledTimes(1);
    expect(updateGatesNext).toHaveBeenCalledTimes(1);
  });

  it('② 有 Clock＝拉低→沉降→拉高→沉降：沿序列逐字可查（⛔ 拉成 x）', () => {
    const { circuit, updateGatesNext } = makeCircuit({ ticks: 0 });
    const clk = makeClock(1);
    stepOnceOn(circuit, [clk.cell]);
    // 两拍写沿：0 → 1（fromBin 正路，_avec 语义护栏不回归）
    expect(clk.writes.map((w) => w.bin)).toEqual(['0', '1']);
    // 每拍后各沉降一次（无 Clock 判据跳过 ⇒ 这里 ≥2 发）
    expect(updateGatesNext.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('③ 沉降里 updateGatesNext 抛＝吞掉不外炸（step is cosmetic 原语义随迁）', () => {
    const { circuit, stop } = makeCircuit();
    circuit.updateGatesNext = vi.fn(() => { throw new Error('queue hot'); });
    expect(() => stepOnceOn(circuit, [])).not.toThrow();
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it('④ circuit 缺席＝静默 no-op（沙盒未就绪的 push 不炸协议层）', () => {
    expect(() => stepOnceOn(null, [])).not.toThrow();
  });

  it('⑤ simSetOutBit：多位 Clock 整条位宽齐写（fromBin 路・⛔ 半初始化 _avec）', () => {
    const clk = makeClock(4);
    expect(simSetOutBit(clk.cell as any, true)).toBe(true);
    expect(clk.writes[0]).toEqual({ bin: '1111', bits: 4 });
  });

  it('⑥ simSettle：空队列一发射完即止（⛔ 陪跑到 maxSteps）', () => {
    const { circuit, updateGatesNext } = makeCircuit({ ticks: 0 });
    simSettle(circuit, 24);
    expect(updateGatesNext).toHaveBeenCalledTimes(1);
  });
});
