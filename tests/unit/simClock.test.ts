import { describe, it, expect } from 'vitest';
import { clampSimIntervalForSize, setSimInterval, quantizeSimSpeedMs } from '../../src/lib/simClock';

// R475（用户报障「大型电路仿真卡死」）：步长下限钳制的行为格。
describe('simClock R475 大电路步长下限', () => {
  it('下限表四档（实测口径：800/2000/5000 器件台阶）', () => {
    expect(clampSimIntervalForSize(10, 100)).toBe(10);       // 小图不抬
    expect(clampSimIntervalForSize(10, 800)).toBe(10);       // 边界＝不抬
    expect(clampSimIntervalForSize(10, 801)).toBe(50);
    expect(clampSimIntervalForSize(200, 1000)).toBe(200);    // 用户档更慢＝尊重用户
    expect(clampSimIntervalForSize(10, 2500)).toBe(100);
    expect(clampSimIntervalForSize(10, 6000)).toBe(250);
  });
  it('setSimInterval 第4参在场才钳；缺席＝旧行为逐字（⛔ 惊动没报器件数的旧调用方）', () => {
    const seen: number[] = [];
    const fake = {
      running: false,
      set interval(v: number) { seen.push(v); },
      start() {}, stop() {},
    };
    setSimInterval(fake, 10, false, 3000);
    expect(seen).toEqual([100]);
    setSimInterval(fake, 10, false);
    expect(seen[1]).toBe(10);
  });
});

// R541·C9（18 号档）：宿主 canvas push 推来的 simSpeed ms 的量纲闸——
// 旧形直写 settingsStore 无钳无量化，`{ms:0}`/负数/1e9 照进店＝R475 症状在地板下回潮。
describe('simClock R541·C9 quantizeSimSpeedMs（宿主 push 量纲闸）', () => {
  it('0/负数钳到 5、超上界钳到 200、5ms 量化', () => {
    expect(quantizeSimSpeedMs(0)).toBe(5);
    expect(quantizeSimSpeedMs(-50)).toBe(5);
    expect(quantizeSimSpeedMs(7)).toBe(5);      // 量化向下贴 5ms 档
    expect(quantizeSimSpeedMs(13)).toBe(15);    // 量化向上贴 15ms 档
    expect(quantizeSimSpeedMs(10)).toBe(10);    // 档上原样
    expect(quantizeSimSpeedMs(1000)).toBe(200);
    expect(quantizeSimSpeedMs(202)).toBe(200);
  });
});
