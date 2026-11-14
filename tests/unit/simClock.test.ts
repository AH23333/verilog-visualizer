import { describe, it, expect } from 'vitest';
import { clampSimIntervalForSize, setSimInterval } from '../../src/lib/simClock';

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
