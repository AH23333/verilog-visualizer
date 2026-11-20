// ⑧-2：桌面壳「保存 → 自动重编译」的闸——纯逻辑单测（用户点名三闸：连发不重复/编译中不叠加/关闭零触发；
// 外加指纹闸＝fsChanged 不带路径的诚实替身）。依赖全注入，⛔ 起浏览器碰运气。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAutoRecompile, closureSignature } from '../../src/canvas/autoRecompile';
import type { CompileJob } from '../../shared/compileClosure';

function job(files: Array<[string, string]>): CompileJob {
  return { files: files.map(([name, content]) => ({ name, content })), topModule: 'top', entryName: 'top.v' };
}

function makeDeps(overrides: Partial<Parameters<typeof createAutoRecompile>[0]> = {}) {
  const deps = {
    isOn: vi.fn(async () => true),
    isCompiling: vi.fn(() => false),
    recompute: vi.fn(async () => job([['top.v', 'module top; endmodule']])),
    push: vi.fn(),
    ...overrides,
  };
  return deps;
}

describe('autoRecompile gates (⑧-2)', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  it('闸1：连续快速 tick 在节流窗内吸收成一拍（recompute/push 各一次）', async () => {
    const deps = makeDeps();
    const h = createAutoRecompile(deps);
    for (let i = 0; i < 5; i++) h.tick();
    await vi.advanceTimersByTimeAsync(300);
    expect(deps.recompute).toHaveBeenCalledTimes(1);
    expect(deps.push).toHaveBeenCalledTimes(1);
    h.dispose();
  });

  it('闸2：编译进行中不叠加——攒 pending，落沿补跑一次', async () => {
    let compiling = true;
    const deps = makeDeps({ isCompiling: () => compiling });
    const h = createAutoRecompile(deps);
    h.tick();
    await vi.advanceTimersByTimeAsync(300);
    expect(deps.push).toHaveBeenCalledTimes(0);
    h.tick();   // 编译中又来一拍：仍只攒一个比特
    await vi.advanceTimersByTimeAsync(300);
    expect(deps.recompute).toHaveBeenCalledTimes(0);
    compiling = false;
    h.onCompileEnd();
    await vi.advanceTimersByTimeAsync(0);
    expect(deps.recompute).toHaveBeenCalledTimes(1);
    expect(deps.push).toHaveBeenCalledTimes(1);
    h.dispose();
  });

  it('闸3：开关关闭＝零触发（连 recompute 都不跑）', async () => {
    const deps = makeDeps({ isOn: async () => false });
    const h = createAutoRecompile(deps);
    h.tick();
    await vi.advanceTimersByTimeAsync(300);
    expect(deps.recompute).toHaveBeenCalledTimes(0);
    expect(deps.push).toHaveBeenCalledTimes(0);
    h.dispose();
  });

  it('指纹闸：闭包内容没变（不相干保存）不 push；变了才 push', async () => {
    let content = 'module top; endmodule';
    const deps = makeDeps({ recompute: async () => job([['top.v', content]]) });
    const h = createAutoRecompile(deps);
    h.tick();
    await vi.advanceTimersByTimeAsync(300);
    expect(deps.push).toHaveBeenCalledTimes(1);          // 首拍：没基线＝跑一次认指纹
    h.tick();
    await vi.advanceTimersByTimeAsync(300);
    expect(deps.push).toHaveBeenCalledTimes(1);          // 内容没变＝不相干，⛔ 惊动编译
    content = 'module top; input a; endmodule';
    h.tick();
    await vi.advanceTimersByTimeAsync(300);
    expect(deps.push).toHaveBeenCalledTimes(2);          // 真改了才起第二枪
    h.dispose();
  });

  it('recompute 失败＝不 push 也不动指纹（下一拍内容变了照常起）', async () => {
    let fail = true;
    const deps = makeDeps({ recompute: async () => (fail ? null : job([['top.v', 'changed']])) });
    const h = createAutoRecompile(deps);
    h.tick();
    await vi.advanceTimersByTimeAsync(300);
    expect(deps.push).toHaveBeenCalledTimes(0);
    fail = false;
    h.tick();
    await vi.advanceTimersByTimeAsync(300);
    expect(deps.push).toHaveBeenCalledTimes(1);
    h.dispose();
  });

  it('r19 E10 前半：recompute 窗内编译起跑 ⇒ 这拍让路（⛔ push 顶掉在飞枪）且不动指纹，落沿补跑同内容照 push', async () => {
    let compiling = false;
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const deps = makeDeps({
      isCompiling: () => compiling,
      recompute: vi.fn(async () => { await gate; return job([['top.v', 'module top; endmodule']]); }),
    });
    const h = createAutoRecompile(deps);
    h.tick();
    await vi.advanceTimersByTimeAsync(300);   // run 起跑：闸2 过（还没编译），卡在 recompute 窗内
    compiling = true;                          // 窗内：手动编译起跑（compiling 翻真——旧形在这直接 push ⇒ 拨代双输）
    release();
    await vi.runAllTimersAsync();
    expect(deps.push).toHaveBeenCalledTimes(0);   // 这拍让路：⛔ push 顶在飞枪（19 号档 E10 病理：双输＋清台）
    compiling = false;
    h.onCompileEnd();                             // 编译落沿：让路攒下的那拍补跑
    await vi.runAllTimersAsync();
    expect(deps.push).toHaveBeenCalledTimes(1);   // 同内容照 push＝让路那拍没动指纹（先消费再让路＝「没变」吞掉这次保存）
    h.dispose();
  });

  it('闸1 的 in-flight 半边：重算没落地又来拍＝并进下一次（不并发两枪）', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    let n = 0;
    const deps = makeDeps({
      recompute: vi.fn(async () => {
        await gate;
        n += 1;
        return job([['top.v', `v${n}`]]);
      }),
    });
    const h = createAutoRecompile(deps);
    h.tick();
    await vi.advanceTimersByTimeAsync(300);   // run1 起跑，卡在 gate 上（running=true）
    h.tick();                                  // in-flight 第二拍
    await vi.advanceTimersByTimeAsync(300);   // debounce 到点→run2 撞 running＝只记 pending
    expect(deps.recompute).toHaveBeenCalledTimes(1);   // ⛔ 并发第二枪
    release();
    await vi.runAllTimersAsync();
    expect(deps.recompute).toHaveBeenCalledTimes(2);   // 落沿后 pending 补跑
    expect(deps.push).toHaveBeenCalledTimes(2);        // v1 + v2（内容变了）
    h.dispose();
  });

  it('dispose：摘拍、落沿补跑也不再动', async () => {
    const deps = makeDeps();
    const h = createAutoRecompile(deps);
    h.tick();
    h.dispose();
    await vi.advanceTimersByTimeAsync(1000);
    expect(deps.recompute).toHaveBeenCalledTimes(0);
    h.onCompileEnd();
    await vi.advanceTimersByTimeAsync(0);
    expect(deps.push).toHaveBeenCalledTimes(0);
  });

  it('closureSignature：颗数/名/内容/顶层名任一变化都换指纹', () => {
    expect(closureSignature(job([['a.v', 'x']]))).toBe(closureSignature(job([['a.v', 'x']])));
    expect(closureSignature(job([['a.v', 'x']]))).not.toBe(closureSignature(job([['a.v', 'y']])));
    expect(closureSignature(job([['a.v', 'x']]))).not.toBe(closureSignature(job([['b.v', 'x']])));
    expect(closureSignature(job([['a.v', 'x']]))).not.toBe(closureSignature(job([['a.v', 'x'], ['b.v', 'z']])));
    expect(closureSignature(job([['a.v', 'xy']]))).not.toBe(closureSignature(job([['a.v', 'x'], ['\u0000y', '']])));
  });
});
