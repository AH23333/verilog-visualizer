/**
 * R476 · 大电路预算判据（R475 止血之上的可验证减负）。
 * 纯判据 + 接线源码钉：⛔ 把"优化"做成一句没有证人的注释。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  largeCircuitBudget, FOLD_SKIP_DEVICE_THRESHOLD, valueLabelIntervalForSize,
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

describe('valueLabelIntervalForSize · R478 真机分段驱动的大图降频', () => {
  it('小图保持 300ms（零行为差异）；>1200 降 1000ms；>5000 降到 2000ms', () => {
    for (const n of [0, 1, 420, 800, 1200]) {
      expect(valueLabelIntervalForSize(n), `${n} 颗该保持 300ms`).toBe(300);
    }
    for (const n of [1201, 1400, 2000, 5000]) {
      expect(valueLabelIntervalForSize(n), `${n} 颗该降到 1000ms`).toBe(1000);
    }
    for (const n of [5001, 10000, 20000]) {
      expect(valueLabelIntervalForSize(n), `${n} 颗该降到 2000ms`).toBe(2000);
    }
  });

  it('非法/负数器件数按小图处理，不炸', () => {
    for (const n of [NaN, Infinity, -1]) expect(valueLabelIntervalForSize(n)).toBe(300);
  });

  it('largeCircuitBudget 的 valueLabelIntervalMs 与纯函数同一张表', () => {
    for (const n of [0, 1200, 1201, 5000, 5001, 20000]) {
      expect(largeCircuitBudget(n).valueLabelIntervalMs).toBe(valueLabelIntervalForSize(n));
    }
  });

  it('接线钉：valueLabel 定时器吃判据主人，⛔ 退回固定 300ms', () => {
    expect(canvas, 'valueLabel 定时器没接大电路预算')
      .toContain('}, budget.valueLabelIntervalMs);');
    expect(canvas, '固定 300ms 全图写回潮＝大图仿真帧又被饿死')
      .not.toContain('}, 300);');
  });
});

describe('R478 · 构建遮罩成功路径必须摘掉（反向自证：摘掉 remove 就红）', () => {
  // R475 加了"正在构建"遮罩止血，但只在 catch / cleanup 里 remove；成功路径
  // 编译完成后横幅永久挂在画布顶部＝用户看到的"一直卡在构建中"。
  it('成功路径的双 rAF 回调里有 buildBanner.remove()', () => {
    // 文件里有两处 fitToWindow()（render:done 的 `if (!userViewRef.current)` 与成功路径
    // 双 rAF），必须用 lastIndexOf 精确锚到 onReady 之前那一拍，⛔ 切到前者假绿。
    const from = canvas.lastIndexOf('fitToWindow();', canvas.indexOf('onReadyRef.current?.();'));
    const tail = canvas.slice(from, canvas.indexOf('onReadyRef.current?.();'));
    expect(tail, '构建成功 + 布局 + 适配那一拍必须摘遮罩').toContain('buildBanner.remove()');
  });

  it('三处 remove 齐全（成功 / catch / cleanup）', () => {
    const n = (canvas.match(/buildBanner\.remove\(\)/g) || []).length;
    expect(n, `buildBanner.remove() 应恰好 3 处，实得 ${n}`).toBe(3);
  });
});
