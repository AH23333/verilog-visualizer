/**
 * 编译 worker 化·真取消钉（yosys 挪出主线程——点了就真停＋没有半份产物＋日志逐行流出）：
 *  ① 客户机协议（fake worker 驱动同一条客户机：compile 发起形状/日志流/done 结算/CompileBusy）；
 *  ② 真取消（terminate 真叫＋CompileCancelled 拒＋下一枪重开**新** worker〔⇔ 旧重建语义〕＋旧拍残响忽略）；
 *  ③ compileVerilog 的 worker 路（输入拼装同款〔opt×4/脚本/argv〕＋预检先行不打扰 worker＋
 *    成功塑形同款〔circuitJson/log/netlist/ignored〕＋失败判词同款〔MissingModulesError〕）；
 *  ④ useHostCompile 接线（cancelCurrentCompile 真取消臂＋killed 诚实注＋seqRef 拨代＋
 *    CompileCancelled ⛔ 当失败报〔seq 闸覆盖〕）＋CanvasApp 钮文案＋i18n 键。
 *  ⑤ CO-H1：编译看门狗——挂死的 worker（post 永不回执）到点＝真杀＋CompileTimeout 拒
 *    （TIMEOUT≠Cancelled——上屏说实话的分脸点）；旧拍的钟 ⛔ 咬新拍；默认值与折叠表同值钉；
 *    配置贯通（synthesis.timeoutMs ⇒ 客户机按时限咬）。
 *  ⑥ CO-H1 两族串腿：挂死单例顶停整条自动重编译队列 ⇒ deadline 到 ⇒ inFlight 落空 ⇒
 *    onCompileEnd 唤活下一拍（防「各自单测全绿、接缝没人看」的老病）。
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  registerCompileWorkerFactory, startWorkerCompile, cancelCurrentCompile, compileInFlight,
  CompileBusy, CompileCancelled, CompileTimeout, WorkerCompileFailure, WorkerLoadError,
  DEFAULT_COMPILE_DEADLINE_MS, __resetCompileWorkerForTest,
  type WorkerLike,
} from '../../src/lib/verilogWorkerClient';
import { VV_SPECS } from '../../shared/hostConfig';

const readFile = (p: string): string => {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
};

/** 假 worker：postMessage 记录＋emit 驱动客户机的 onmessage（同工位协议面）。 */
class FakeWorker implements WorkerLike {
  onmessage: ((ev: MessageEvent) => void) | null = null;
  onerror: ((ev: ErrorEvent) => void) | null = null;
  posted: unknown[] = [];
  terminated = 0;
  postMessage(m: unknown): void { this.posted.push(m); }
  terminate(): void { this.terminated += 1; }
  emit(m: unknown): void { this.onmessage?.({ data: m } as MessageEvent); }
  /** E9：装载/运行失败的事件面（真 Worker 的 error 事件——404/装载错/worker 内未捕获异常）。 */
  fireError(msg: string): void { this.onerror?.({ message: msg } as ErrorEvent); }
}
let spawned: FakeWorker[] = [];
const OK_JSON = JSON.stringify({ modules: { top: { ports: {}, cells: {}, netnames: {} } } });
const REQ = { argv: [], script: 'design -reset', scriptFile: '/script.ys', jsonFile: '/output.json', netlistFile: '/output_netlist.v', files: [{ path: '/input_0.v', content: 'module top; endmodule' }] };

beforeEach(() => {
  __resetCompileWorkerForTest();   // 用例间隔离（模块级 worker ⛔ 串台）
  spawned = [];
  registerCompileWorkerFactory(() => { const w = new FakeWorker(); spawned.push(w); return w; });
});

describe('① 客户机协议（fake worker 同一条客户机）', () => {
  it('compile 发起形状＋日志流＋done 结算', async () => {
    const lines: string[] = [];
    const h = startWorkerCompile(REQ, (l) => lines.push(l));
    expect(spawned.length, 'worker 真起了').toBe(1);
    const req = spawned[0].posted[0] as Record<string, unknown>;
    expect(req.script, '脚本进消息').toBe('design -reset');
    expect(String(req.yosysScriptUrl), '资源 URL 进消息（worker 无 <base>——主线程解好）').toContain('yosys.browser.js');
    spawned[0].emit({ type: 'log', id: (req.id as number), line: '1. Executing Verilog frontend' });
    spawned[0].emit({ type: 'log', id: (req.id as number), line: '2. Executing proc' });
    expect(lines, '日志逐行流出（进度面真身）').toEqual(['1. Executing Verilog frontend', '2. Executing proc']);
    spawned[0].emit({ type: 'done', id: (req.id as number), log: 'L', jsonStr: OK_JSON, netlistVerilog: 'module top; endmodule', error: null });
    const out = await h.done;
    expect(out.jsonStr).toBe(OK_JSON);
    expect(out.netlistVerilog).toBe('module top; endmodule');
    expect(compileInFlight(), 'done 后不在飞').toBe(false);
  });
  it('在飞再发＝CompileBusy 当场拒（⛔ 静默排队拖出「取消没反应」假信号）', async () => {
    const h1 = startWorkerCompile(REQ);
    expect(() => startWorkerCompile(REQ)).toThrow(CompileBusy);
    cancelCurrentCompile();   // 清场（别污染下一案）
    await expect(h1.done).rejects.toThrow(CompileCancelled);   // 收尾（⛔ 无头拒 promise）
  });
  it('done.error＝WorkerCompileFailure 带全量日志＋worker 被终止（abort 后模块不复用）', async () => {
    const h = startWorkerCompile(REQ);
    const req = spawned[0].posted[0] as { id: number };
    spawned[0].emit({ type: 'done', id: req.id, log: 'boom log', jsonStr: null, netlistVerilog: null, error: 'RuntimeError: abort' });
    await expect(h.done).rejects.toThrow(WorkerCompileFailure);
    await h.done.catch((e) => { expect((e as WorkerCompileFailure).log, '全量日志随失败走（塑形原料）').toBe('boom log'); });
    expect(spawned[0].terminated, 'abort 后 worker 终止').toBe(1);
  });
});

describe('② 真取消（terminate＝点了就真停）', () => {
  it('cancel＝terminate 真叫＋CompileCancelled 拒＋下一枪重开新 worker＋旧拍残响忽略', async () => {
    const h = startWorkerCompile(REQ);
    expect(compileInFlight()).toBe(true);
    const killed = cancelCurrentCompile();
    expect(killed, '真杀到了（让调用方说实话）').toBe(true);
    expect(spawned[0].terminated, 'terminate 真叫（没有半份产物）').toBe(1);
    await expect(h.done).rejects.toThrow(CompileCancelled);
    expect(compileInFlight()).toBe(false);
    // 旧拍残响（终止前已寄出的 done）⛔ 进新拍
    const req = spawned[0].posted[0] as { id: number };
    spawned[0].emit({ type: 'done', id: req.id, log: 'ghost', jsonStr: OK_JSON, netlistVerilog: null, error: null });
    // 下一枪＝新 worker（⇔ 旧「aborted instance 重建」语义的 worker 版）
    const h2 = startWorkerCompile(REQ);
    expect(spawned.length, '取消后下一枪重开新 worker').toBe(2);
    const req2 = spawned[1].posted[0] as { id: number };
    spawned[1].emit({ type: 'done', id: req2.id, log: '', jsonStr: OK_JSON, netlistVerilog: null, error: null });
    await expect(h2.done).resolves.toMatchObject({ jsonStr: OK_JSON });
  });
  it('句柄 cancel 与模块级 cancelCurrentCompile 同真（两路都真停）', async () => {
    const h = startWorkerCompile(REQ);
    h.cancel();
    expect(spawned[0].terminated).toBe(1);
    await expect(h.done).rejects.toThrow(CompileCancelled);
  });
});

describe('③ compileVerilog 的 worker 路（输入/塑形/判词与主线程同款）', () => {
  it('输入拼装同款（opt×4＋脚本＋脚本＋argv＋BOM 剥）＋成功塑形同款＋日志流出', async () => {
    const { compileVerilog } = await import('../../src/lib/verilog');
    const streamed: string[] = [];
    const done = compileVerilog(
      [{ name: 'top.v', content: '﻿module top(input clk, output q); assign q = clk; endmodule\r\n' }],
      undefined, undefined,
      { onLogLine: (l) => streamed.push(l) },
    );
    const req = spawned[0].posted[0] as { id: number; script: string; argv: string[]; files: { path: string; content: string }[] };
    expect(req.script.split('\n').filter((l) => l === 'opt'), '默认旧流四颗 opt 同款').toHaveLength(4);
    expect(req.files[0].content.startsWith('﻿'), 'BOM 在进综合器前剥掉').toBe(false);
    expect(req.files[0].content.includes('\r'), 'CRLF 归一成 LF').toBe(false);
    spawned[0].emit({ type: 'log', id: req.id, line: '3.1. Executing proc' });
    spawned[0].emit({ type: 'done', id: req.id, log: 'FULL', jsonStr: OK_JSON, netlistVerilog: 'module top; endmodule', error: null });
    const r = await done;
    expect(r.circuitJson, 'circuitJson 塑形同款').toBeTruthy();
    expect(r.yosysLog).toBe('FULL');
    expect(r.netlistVerilog).toBe('module top; endmodule');
    expect(streamed, '日志逐行流出').toEqual(['3.1. Executing proc']);
  });
  it('预检先行（缺模块＝同步 MissingModulesError，⛔ 打扰 worker）', async () => {
    const { compileVerilog, MissingModulesError } = await import('../../src/lib/verilog');
    await expect(compileVerilog([{ name: 'a.v', content: 'module a; ghost u0(); endmodule' }])).rejects.toThrow(MissingModulesError);
    expect(spawned.length, '预检拦下＝worker 没起（⛔ 白付装载成本）').toBe(0);
  });
  it('失败判词同款（日志里 Can\'t find module ⇒ MissingModulesError 点名）', async () => {
    const { compileVerilog, MissingModulesError } = await import('../../src/lib/verilog');
    const done = compileVerilog([{ name: 'top.v', content: 'module top; endmodule' }]);
    const req = spawned[0].posted[0] as { id: number };
    spawned[0].emit({ type: 'done', id: req.id, log: "ERROR: Can't find module `foo` in module `top`", jsonStr: null, netlistVerilog: null, error: 'RuntimeError: abort' });
    await expect(done).rejects.toThrow(MissingModulesError);
    await done.catch((e) => {
      expect(e instanceof MissingModulesError ? e.missingModules : [], '点名 foo').toContain('foo');
    });
  });
});

describe('④ 接线钉（useHostCompile 真取消臂＋CanvasApp 钮＋i18n）', () => {
  it('useHostCompile：cancelCurrentCompile 真取消臂＋killed 诚实注＋seqRef 拨代', () => {
    const hook = readFile('src/canvas/useHostCompile.ts');
    expect(hook, '真取消臂在引').toContain('cancelCurrentCompile');
    expect(hook, 'seqRef 拨代在案（旧结果世代闸丢弃）').toContain('seqRef.current += 1;');
    expect(hook, 'killed 诚实注（真取消 vs 放弃等待说实话）').toContain('已取消编译——综合已立即停止（worker 已终止，没有半份产物）。');
    expect(hook, '日志逐行流接线（onLogLine）').toContain('onLogLine: (line) => setYosysLog');
  });
  it('CanvasApp：钮文案＝真取消（⛔ 装「已停止」的放弃词）', () => {
    const app = readFile('src/canvas/CanvasApp.tsx');
    expect(app).toContain('data-workbench-compile-abandon');
    expect(app).toContain("t('取消编译（立即停止，没有半份产物）')");
  });
  it('i18n en 键在册（⛔ 英文界面漏中文原文）', () => {
    const en = readFile('src/i18n/en.ts');
    for (const k of ["'取消':", "'取消编译':", "'取消编译（立即停止，没有半份产物）':", "'已取消编译——综合已立即停止（worker 已终止，没有半份产物）。':"]) {
      expect(en.includes(k), `en.ts 键在册：${k}`).toBe(true);
    }
  });
  it('R497 wb38 B-1：编译期保留旧图口径钉（注释↔行为一致＋横幅说破）', () => {
    // 病：R160 注释说「编译拦下＝画布⛔ 再挂旧图」但只有失败/拦下结算清台；进行中与取消
    // 保留旧图（防闪烁＝有意）却无一处说破——注释与行为各说各的，横幅也不标。
    const hook = readFile('src/canvas/useHostCompile.ts');
    expect(hook, '口径注：进行中/取消保留旧图＝有意设计').toContain('进行中与取消保留旧图');
    expect(hook, 'compile 开头有意不清的注（⛔ 下位改代码时当漏写补上）').toContain('有意不清');
    const app = readFile('src/canvas/CanvasApp.tsx');
    expect(app, '编译横幅标「画布暂显上一份电路」').toContain("t('正在编译…（画布暂显上一份电路）')");
    const en = readFile('src/i18n/en.ts');
    expect(en).toContain("'正在编译…（画布暂显上一份电路）':");
  });
});

describe('⑤ CO-H1：编译看门狗——挂死的 worker 到点真杀＋TIMEOUT≠Cancelled', () => {
  it('永不回执的假 worker ⇒ deadline 到 ⇒ terminate 真叫＋CompileTimeout 拒（⛔ 冒充取消）＋inFlight 清空', async () => {
    const h = startWorkerCompile(REQ, undefined, 25);
    expect(compileInFlight(), '挂死单例在飞').toBe(true);
    await expect(h.done).rejects.toThrow(CompileTimeout);
    await h.done.catch((e) => {
      expect(e instanceof CompileTimeout, '按型可分脸（TIMEOUT）').toBe(true);
      expect(e instanceof CompileCancelled, 'TIMEOUT ⛔ 冒充取消（上屏说实话的分脸点）').toBe(false);
      expect(String((e as Error).message), '回执标的是超时看门狗').toContain('超时');
    });
    expect(spawned[0].terminated, '真杀（terminate＝没有半份产物）').toBe(1);
    expect(compileInFlight(), 'inFlight 清空（挂死单例⛔ 再顶停整条队列）').toBe(false);
  });
  it('TIMEOUT 后下一枪重开新 worker（abort 重建语义同款）＋新枪真回执能完成', async () => {
    const h1 = startWorkerCompile(REQ, undefined, 25);
    await expect(h1.done).rejects.toThrow(CompileTimeout);
    const h2 = startWorkerCompile(REQ);
    expect(spawned.length, '挂死后下一枪重开新 worker').toBe(2);
    const req2 = spawned[1].posted[0] as { id: number };
    spawned[1].emit({ type: 'done', id: req2.id, log: '', jsonStr: OK_JSON, netlistVerilog: null, error: null });
    await expect(h2.done).resolves.toMatchObject({ jsonStr: OK_JSON });
  });
  it('旧拍的钟 ⛔ 咬新拍（h1 短时限回执结算后，h2 复用同颗 worker 在飞时，h1 的残钟到点 ⛔ 代杀在飞那拍）', async () => {
    const h1 = startWorkerCompile(REQ, undefined, 20);
    const req1 = spawned[0].posted[0] as { id: number };
    spawned[0].emit({ type: 'done', id: req1.id, log: '', jsonStr: OK_JSON, netlistVerilog: null, error: null });
    await h1.done;
    const h2 = startWorkerCompile(REQ);            // 新拍默认长时限（正常回执后 worker 复用＝既有语义）
    await new Promise((r) => setTimeout(r, 40));   // 过了 h1 的钟点——残钟若咬新拍＝在飞那拍被杀
    expect(compileInFlight(), 'h2 还在飞（清钟＋id 闸双保险）').toBe(true);
    expect(spawned[0].terminated, '残钟 ⛔ 代杀在飞那拍').toBe(0);
    h2.cancel();
    await expect(h2.done).rejects.toThrow(CompileCancelled);
  });
  it('配置贯通：compileVerilog 吃 synthesis.timeoutMs（折叠表 compile.timeoutMs 那颗）⇒ 客户机按时限咬', async () => {
    const { compileVerilog } = await import('../../src/lib/verilog');
    const p = compileVerilog([{ name: 'top.v', content: 'module top; endmodule' }], 'top', { timeoutMs: 25 });
    await expect(p).rejects.toThrow(CompileTimeout);
    expect(spawned[0].terminated, '配置给的时限也是真杀').toBe(1);
  });
  it('默认值同值钉：客户机回落默认＝折叠表 compile.timeoutMs 的 def（「没设配置」与「设了默认」两张脸同值）', () => {
    const spec = VV_SPECS.find((s) => s.key === 'compile.timeoutMs');
    expect(spec, '折叠表里没有 compile.timeoutMs＝看门狗的配置面没了').toBeTruthy();
    expect(spec?.def, '默认值与客户机回落分岔＝两种「没调过」长两张脸').toBe(DEFAULT_COMPILE_DEADLINE_MS);
  });
});

describe('⑥ CO-H1 两族串腿：挂死单例顶停自动重编译队列 ⇒ deadline 到 ⇒ inFlight 落空 ⇒ onCompileEnd 唤活下一拍', () => {
  it('永不回执 ⇒ TIMEOUT 真杀 ⇒ autoRecompile 攒着的那拍补跑（接缝证人——各自单测全绿的老病）', async () => {
    const { compileVerilog } = await import('../../src/lib/verilog');
    const { createAutoRecompile } = await import('../../src/canvas/autoRecompile');
    const pushed: string[] = [];
    const ar = createAutoRecompile({
      isOn: async () => true,
      isCompiling: () => compileInFlight(),   // ⇔ CanvasApp 的 compilingRef（useHostCompile compiling 的镜像）
      recompute: async () => ({ files: [{ name: 'top.v', content: 'module top; endmodule' }], topModule: 'top', entryName: 'top.v' }),
      push: () => { pushed.push('revived'); },
      delayMs: 1,
    });
    let boom: unknown = null;
    const p = compileVerilog([{ name: 'top.v', content: 'module top; endmodule' }], 'top', { timeoutMs: 20 }).catch((e) => { boom = e; });
    expect(compileInFlight(), '挂死单例在飞（队列被顶停的那一刻）').toBe(true);
    ar.tick();                                     // 编译中一拍 fsChanged ⇒ 闸2 攒进 waitingCompile
    await new Promise((r) => setTimeout(r, 40));   // deadline 到 ⇒ 真杀＋TIMEOUT
    await p;
    expect(boom instanceof CompileTimeout, 'TIMEOUT 回执（⛔ CompileCancelled）').toBe(true);
    expect(compileInFlight(), 'inFlight 落空').toBe(false);
    ar.onCompileEnd();                             // ⇔ CanvasApp compiling 落沿那颗 effect
    await new Promise((r) => setTimeout(r, 20));
    expect(pushed, '被顶停的那一拍补跑成功＝队列复活').toEqual(['revived']);
    ar.dispose();
  });
});

describe('⑦ E9（19 号档·假超时）：worker 装载/运行失败快败——onerror 钩 ⛔ 静默等 120s 看门狗冒充超时', () => {
  it('装载失败（onerror）＝WorkerLoadError 立刻拒（⛔ CompileTimeout 假脸）＋terminate 真叫＋inFlight 清空', async () => {
    const h = startWorkerCompile(REQ);
    spawned[0].fireError('Failed to load worker script (404)');
    await expect(h.done).rejects.toThrow(WorkerLoadError);
    await h.done.catch((e) => {
      expect(e instanceof WorkerLoadError, '按型可分脸（装载失败）').toBe(true);
      expect(e instanceof CompileTimeout, '装载失败 ⛔ 冒充超时（根本没起来≠挂死——上屏说实话）').toBe(false);
      expect(String((e as Error).message), '失败原文随行走').toContain('404');
    });
    expect(spawned[0].terminated, '装载失败的 worker 终止（状态未可知 ⛔ 复用）').toBe(1);
    expect(compileInFlight(), 'inFlight 清空（⛔ 顶停后续枪）').toBe(false);
  });
  it('装载失败后下一枪重开新 worker（abort 重建语义同款）＋新枪真回执能完成', async () => {
    const h1 = startWorkerCompile(REQ);
    spawned[0].fireError('SyntaxError: importScripts boom');
    await expect(h1.done).rejects.toThrow(WorkerLoadError);
    const h2 = startWorkerCompile(REQ);
    expect(spawned.length, '装载失败后下一枪重开新 worker').toBe(2);
    const req2 = spawned[1].posted[0] as { id: number };
    spawned[1].emit({ type: 'done', id: req2.id, log: '', jsonStr: OK_JSON, netlistVerilog: null, error: null });
    await expect(h2.done).resolves.toMatchObject({ jsonStr: OK_JSON });
  });
  it('闲置残响（done 结算后 worker 自发 error）＝清僵尸；下一枪重开新 worker（⛔ post 给死 worker 假挂死）', async () => {
    const h1 = startWorkerCompile(REQ);
    const req1 = spawned[0].posted[0] as { id: number };
    spawned[0].emit({ type: 'done', id: req1.id, log: '', jsonStr: OK_JSON, netlistVerilog: null, error: null });
    await h1.done;
    spawned[0].fireError('spontaneous crash while idle');   // 无在飞＝僵尸自查
    expect(spawned[0].terminated, '僵尸被清（terminate）').toBe(1);
    const h2 = startWorkerCompile(REQ);
    expect(spawned.length, '⛔ 复用死 worker（下一枪＝新 worker）').toBe(2);
    const req2 = spawned[1].posted[0] as { id: number };
    spawned[1].emit({ type: 'done', id: req2.id, log: '', jsonStr: OK_JSON, netlistVerilog: null, error: null });
    await expect(h2.done).resolves.toMatchObject({ jsonStr: OK_JSON });
  });
  it('compileVerilog worker 路：装载失败原样上传（WorkerLoadError ⛔ 折成判词/超时）', async () => {
    const { compileVerilog } = await import('../../src/lib/verilog');
    const p = compileVerilog([{ name: 'top.v', content: 'module top; endmodule' }]);
    spawned[0].fireError('Failed to fetch yosys.browser.js');
    await expect(p).rejects.toThrow(WorkerLoadError);
  });
});

describe('⑧ E8（19 号档·双日志）：useHostCompile catch 路上屏闸——worker 已流日志 ⛔ 再整倒全量', () => {
  const hook = readFile('src/canvas/useHostCompile.ts');
  const catchAt = hook.indexOf('} catch (err: any) {');
  const catchSlice = hook.slice(catchAt);

  it('catch 路上屏与成功路同闸：worker 路只补 message，主线程兜底路整倒全量', () => {
    expect(catchAt, 'catch 段在场').toBeGreaterThan(-1);
    expect(catchSlice, '上屏闸（与成功路 `if (!compileWorkerAvailable())` 同一颗口径）')
      .toMatch(/setYosysLog\(\(prev\) => prev \+ '\\n' \+ \(compileWorkerAvailable\(\) \? message : log\)\)/);
  });
  it('宿主 Output 通道两路都拿全量（流式只进本地面板——appendOutput(log) 无闸）', () => {
    expect(catchSlice).toMatch(/hostFire\('Failed to append output', \(h\) => h\.appendOutput\(log\)\)/);
  });
  it('两颗闸成对（成功路那颗＋catch 这颗）——摘任意一颗＝双日志回归', () => {
    expect((hook.match(/compileWorkerAvailable\(\)/g) ?? []).length, '成功路＋catch 路两颗闸').toBe(2);
  });
});
