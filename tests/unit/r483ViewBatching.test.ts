// R483 · 大电路 displayOn 同步冻结根治：判据 + hook 真行为钉（⛔ 只钉源码形状）。
//
// 病根（headless Edge 真浏览器归因，scripts/r483Probe.cjs）：public/digitaljs.js 里
// jointjs 的 `Dh = 1/0` 是 updateViewsBatch 默认 batchSize；_makePaper 末尾 `i.unfreeze()`
// 无参 ⇒ 一次 batch 把 N 个 cell 全 updateView（600 器件：2103 次/7.6s）＝整窗冻结。
// 修法＝在 displayOn 之前 hook Paper 原型的 updateViewsBatch 注入有限 batchSize，
// 启用 jointjs 自带的 requestAnimationFrame 递归分帧。真机前测：displayOn 3813→728ms、
// 最大帧间隙 3866→816ms、44 帧完成。
//
// 本档用**假 Paper 原型**在 node 环境里复刻 jointjs 的批次语义，量 hook 真行为：
// 未 arm 时完全直通、arm 后首批与后续帧都受帽、帽只粘当前 paper 不影响别的实例。
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  batchArgsFor, installViewBatching, armViewBatch, isViewBatchingInstalled,
  __resetViewBatchingForTest,
} from '../../src/lib/viewBatching';
import {
  largeCircuitBudget, viewBatchSizeForSize, VIEW_BATCH_SIZE, FOLD_SKIP_DEVICE_THRESHOLD,
} from '../../src/lib/largeCircuitPolicy';

const SRC = (p: string) => readFileSync(p, 'utf8');

describe('R483 判据：viewBatchSizeForSize（小图零行为差异）', () => {
  it('≤1200 器件 ⇒ 0（不 arm），>1200 ⇒ VIEW_BATCH_SIZE', () => {
    expect(viewBatchSizeForSize(0)).toBe(0);
    expect(viewBatchSizeForSize(1)).toBe(0);
    expect(viewBatchSizeForSize(FOLD_SKIP_DEVICE_THRESHOLD)).toBe(0);
    expect(viewBatchSizeForSize(FOLD_SKIP_DEVICE_THRESHOLD + 1)).toBe(VIEW_BATCH_SIZE);
    expect(viewBatchSizeForSize(1400)).toBe(VIEW_BATCH_SIZE);
    expect(viewBatchSizeForSize(20000)).toBe(VIEW_BATCH_SIZE);
  });

  it('非法入参不启用（NaN/Infinity/负数）', () => {
    expect(viewBatchSizeForSize(NaN)).toBe(0);
    expect(viewBatchSizeForSize(Infinity)).toBe(0);
    expect(viewBatchSizeForSize(-10)).toBe(0);
  });

  it('budget 四字段齐全，viewBatchSize 吃同一颗判据（⛔ 第二份抄本）', () => {
    for (const n of [7, 1200, 1201, 5000]) {
      const b = largeCircuitBudget(n);
      expect(b.viewBatchSize).toBe(viewBatchSizeForSize(n));
      expect(b.foldConstants).toBe(n <= FOLD_SKIP_DEVICE_THRESHOLD);
      expect(b.valueLabelIntervalMs).toBeGreaterThan(0);
      // 步长下限是「大图才抬」的地板，小图本就是 0（⛔ 误写成恒 >0）。
      expect(b.simIntervalFloorMs).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('R483 batchArgsFor：参数注入的纯判据', () => {
  it('cap=0 ⇒ 原对象逐字返回（连 {} 都不新造，零行为差异）', () => {
    const t = { foo: 1 };
    expect(batchArgsFor(t, 0)).toBe(t);
    expect(batchArgsFor(undefined, 0)).toEqual({});
  });

  it('cap>0 且无显式 batchSize ⇒ 注入 cap', () => {
    expect(batchArgsFor({ viewport: 'x' }, 24)).toEqual({ viewport: 'x', batchSize: 24 });
  });

  it('显式 batchSize 更小 ⇒ 尊重；更大 ⇒ 压到 cap（⛔ 让调用方绕过帽）', () => {
    expect(batchArgsFor({ batchSize: 8 }, 24).batchSize).toBe(8);
    expect(batchArgsFor({ batchSize: 1000 }, 24).batchSize).toBe(24);
    expect(batchArgsFor({ batchSize: Infinity }, 24).batchSize).toBe(24);
  });

  it('非数字 batchSize 视为未给', () => {
    expect(batchArgsFor({ batchSize: 'bogus' }, 24).batchSize).toBe(24);
  });
});

// ── 假 Paper：复刻 jointjs updateViewsBatch 的「每次处理 min(batchSize, 剩余)」语义 ──
interface FakePaper {
  remaining: number;
  batchSizes: number[];
  __vvViewBatch?: number;
  displayOnCalls: number;
}
function fakeDigitaljs(totalCells: number) {
  const proto: any = {
    // 未 hook 时：一次吃完全部（Dh=Infinity 的等价物）
    updateViewsBatch(this: FakePaper, t?: Record<string, unknown>) {
      const n = typeof t?.batchSize === 'number' ? t.batchSize : Infinity;
      this.batchSizes.push(n);
      const done = Math.min(n === Infinity ? this.remaining : n, this.remaining);
      this.remaining -= done;
      return { updated: done, empty: this.remaining === 0 };
    },
  };
  const made: FakePaper[] = [];
  class FakeCircuit {
    constructor(_json: unknown, _opts: unknown) { /* 只留形状 */ }
    displayOn(_host: unknown): FakePaper {
      const p: FakePaper = Object.create(proto) as FakePaper;
      p.remaining = totalCells;
      p.batchSizes = [];
      p.displayOnCalls = 1;
      made.push(p);
      // 复刻 _makePaper：unfreeze 触发同步首枪；剩余交给 rAF 递归（这里手动逐枪跑完）
      let guard = 0;
      do {
        const r = proto.updateViewsBatch.call(p, {});
        if (r.empty) break;
        guard++;
      } while (guard < 500);
      return p;
    }
    stop() { /* noop */ }
    shutdown() { /* noop */ }
  }
  return { digitaljs: { Circuit: FakeCircuit }, proto, made };
}

function stubDocument() {
  const el: any = { style: { cssText: '' }, remove: vi.fn() };
  const doc: any = { createElement: () => el, body: { appendChild: vi.fn() } };
  vi.stubGlobal('document', doc);
  return el;
}

describe('R483 hook 真行为：未 arm 直通 / arm 后逐帧受帽 / 帽粘当前 paper', () => {
  beforeEach(() => {
    __resetViewBatchingForTest();
    vi.unstubAllGlobals();
  });

  it('install 幂等；探针 DOM 立刻摘除，不残留', () => {
    const el = stubDocument();
    const { digitaljs } = fakeDigitaljs(10);
    expect(isViewBatchingInstalled()).toBe(false);
    expect(installViewBatching(digitaljs)).toBe(true);
    expect(isViewBatchingInstalled()).toBe(true);
    expect(el.remove).toHaveBeenCalled();
    expect(installViewBatching(digitaljs)).toBe(true);   // 二次不重挂
  });

  it('未 arm 的小图：每枪 batchSize 都是 Infinity（库行为逐字不变）', () => {
    stubDocument();
    const { digitaljs, made } = fakeDigitaljs(10);
    installViewBatching(digitaljs);
    const paper = new (digitaljs.Circuit as any)({}, {}).displayOn({});
    expect(paper.remaining).toBe(0);
    expect(paper.batchSizes.every((n: number) => n === Infinity)).toBe(true);
    expect(paper.__vvViewBatch).toBeUndefined();
    expect(made.length).toBe(2);   // 探针 + 目标
  });

  it('arm 大图：首批与后续帧都受帽 N，逐帧把 N*批 跑完（⛔ 一次刷完）', () => {
    stubDocument();
    const total = 1050;
    const { digitaljs, made } = fakeDigitaljs(total);
    installViewBatching(digitaljs);
    armViewBatch(24);
    const paper = new (digitaljs.Circuit as any)({}, {}).displayOn({});
    expect(paper.remaining).toBe(0);
    expect(paper.batchSizes.length).toBe(Math.ceil(total / 24));   // 44 枪
    expect(paper.batchSizes.every((n: number) => n === 24)).toBe(true);
    expect(paper.__vvViewBatch).toBe(24);
    // 探针那颗（第一次 displayOn，发生在 arm 之前）不该被帽
    expect(made[0].__vvViewBatch).toBeUndefined();
    expect(made[0].batchSizes.every((n: number) => n === Infinity)).toBe(true);
  });

  it('帽只粘当前 paper：第二颗未 arm 的 paper 仍直通（沙盒/展开图零影响）', () => {
    stubDocument();
    const { digitaljs, made } = fakeDigitaljs(100);
    installViewBatching(digitaljs);
    armViewBatch(24);
    const big = new (digitaljs.Circuit as any)({}, {}).displayOn({});
    const small = new (digitaljs.Circuit as any)({}, {}).displayOn({});
    expect(big.__vvViewBatch).toBe(24);
    expect(small.__vvViewBatch).toBeUndefined();
    expect(small.batchSizes.every((n: number) => n === Infinity)).toBe(true);
    expect(made.length).toBe(3);
  });

  it('老版本库（原型无 updateViewsBatch）⇒ 安装失败并静默降级，arm 不会挂起 pending', () => {
    stubDocument();
    const proto: any = {};
    class OldCircuit {
      displayOn() { const p: any = Object.create(proto); return p; }
      stop() {} shutdown() {}
    }
    expect(installViewBatching({ Circuit: OldCircuit })).toBe(false);
    expect(isViewBatchingInstalled()).toBe(false);
    armViewBatch(24);   // 不 installed ⇒ 不设 pending，下一颗新 paper 不会被误帽
    expect(installViewBatching({ Circuit: OldCircuit })).toBe(false);
  });

  it('非法 arm 入参不启用（NaN/0/负数）', () => {
    stubDocument();
    const { digitaljs, made } = fakeDigitaljs(50);
    installViewBatching(digitaljs);
    armViewBatch(NaN); armViewBatch(0); armViewBatch(-5); armViewBatch(Infinity);
    new (digitaljs.Circuit as any)({}, {}).displayOn({});
    expect(made[1].batchSizes.every((n: number) => n === Infinity)).toBe(true);
  });
});

describe('R483 接线源码钉（改掉接线＝根治层成死码）', () => {
  it('Canvas.tsx 在 displayOn **之前** install + arm，且吃 budget.viewBatchSize', () => {
    const s = SRC('src/components/Canvas.tsx');
    const iInstall = s.indexOf('installViewBatching(window.digitaljs)');
    const iArm = s.indexOf('armViewBatch(budget.viewBatchSize)');
    const iDisplay = s.indexOf('const paper = circuit.displayOn(wrapper);');
    expect(iInstall).toBeGreaterThan(-1);
    expect(iArm).toBeGreaterThan(-1);
    expect(iInstall).toBeLessThan(iArm);
    expect(iArm).toBeLessThan(iDisplay);
    expect(s).toMatch(/if \(budget\.viewBatchSize > 0 && installViewBatching\(window\.digitaljs\)\)/);
  });

  it('wireRouting.ts 在分批模式下跳过同步全量刷新（否则帧被并回长任务）', () => {
    const s = SRC('src/lib/wireRouting.ts');
    expect(s).toMatch(/if \(paper\.__vvViewBatch\) return;/);
    expect(s.indexOf('if (paper.__vvViewBatch) return;')).toBeLessThan(s.indexOf('paper.updateViews()'));
  });

  it('viewBatching.ts 只 hook updateViewsBatch（⛔ hook unfreeze／new:paper 这两条实测无效的路径）', () => {
    const s = SRC('src/lib/viewBatching.ts');
    expect(s).toMatch(/proto\.updateViewsBatch = function/);
    expect(s).toContain('pendingBatch = 0');   // 帽粘实例，⛔ 全局窗口竞态
    // 只看**代码行**：文件头注释里如实记着「new:paper／unfreeze 实测无效」，
    // 那些字符串在注释中出现是应当的，判据⛔ 把注释当代码。
    const code = s.split(/\r?\n/).filter((l) => !/^\s*(\*|\/\/|\/\*)/.test(l)).join('\n');
    expect(code).not.toMatch(/proto\.unfreeze\s*=/);
    expect(code).not.toMatch(/\.on\(\s*['"]new:paper/);
    expect(code).toContain('proto.updateViewsBatch = function');
  });
});
