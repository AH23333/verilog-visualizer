/**
 * R476 · 大电路预算判据（R475 止血之上的可验证减负）。
 * 纯判据 + 接线源码钉：⛔ 把"优化"做成一句没有证人的注释。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  largeCircuitBudget, FOLD_SKIP_DEVICE_THRESHOLD,
} from '../../src/lib/largeCircuitPolicy';
import { clampSimIntervalForSize } from '../../src/lib/simClock';

const ROOT = join(__dirname, '..', '..');
const canvas = readFileSync(join(ROOT, 'src/components/Canvas.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('largeCircuitBudget · 阈值边界（⛔ 差一颗就分家）', () => {
  it('≤1200 器件照跑常量折叠；>1200 跳过整图 transform', () => {
    expect(FOLD_SKIP_DEVICE_THRESHOLD).toBe(1200);
    for (const n of [0, 1, 420, 800, 1200]) {
      expect(largeCircuitBudget(n).foldConstants, `${n} 颗该折叠`).toBe(true);
    }
    for (const n of [1201, 1400, 4200, 20000]) {
      expect(largeCircuitBudget(n).foldConstants, `${n} 颗该跳过`).toBe(false);
    }
  });

  it('非法/负数器件数不炸，按 0 处理', () => {
    for (const n of [NaN, Infinity, -1]) {
      expect(largeCircuitBudget(n).foldConstants).toBe(true);
      expect(largeCircuitBudget(n).simIntervalFloorMs).toBe(0);
    }
  });

  it('simIntervalFloorMs 与 simClock 同一张表（⛔ 第二份抄本）', () => {
    for (const n of [0, 800, 801, 2000, 2001, 5000, 5001, 10000, 10001, 20000]) {
      expect(largeCircuitBudget(n).simIntervalFloorMs).toBe(clampSimIntervalForSize(0, n));
    }
  });
});

describe('clampSimIntervalForSize · R475 三档 + R476 第四档', () => {
  it('四档下限逐格对答案', () => {
    expect(clampSimIntervalForSize(1, 800)).toBe(1);        // 800 颗不抬，801 才抬
    expect(clampSimIntervalForSize(1, 801)).toBe(50);
    expect(clampSimIntervalForSize(1, 2001)).toBe(100);
    expect(clampSimIntervalForSize(1, 5001)).toBe(250);
    expect(clampSimIntervalForSize(1, 10001)).toBe(500);
    expect(clampSimIntervalForSize(1, 20000)).toBe(500);
  });

  it('用户档更慢照尊重（Math.max 语义不能反）', () => {
    expect(clampSimIntervalForSize(800, 20000)).toBe(800);
    expect(clampSimIntervalForSize(600, 1200)).toBe(600);
  });
});

describe('接线钉 · Canvas.tsx 真的吃了预算（改回无条件折叠＝红）', () => {
  it('构建段用 budget.foldConstants 决定是否跑 foldArithConstants', () => {
    expect(canvas, '大电路预算没接进 Canvas').toContain('largeCircuitBudget(devCount)');
    expect(canvas, '常量折叠被改成无条件＝大图减负没了')
      .toContain('budget.foldConstants ? foldArithConstants(window.digitaljs, circuitJson) : circuitJson');
    // 布局引擎不能被顺手降级（编译产物无坐标）
    expect(canvas).toContain("layoutEngine: 'elkjs'");
  });
});
