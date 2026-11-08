/**
 * 编译 worker 化·真取消钉（yosys 挪出主线程——点了就真停＋没有半份产物＋日志逐行流出）：
 *  ① 客户机协议（fake worker 驱动同一条客户机：compile 发起形状/日志流/done 结算/CompileBusy）；
 *  ② 真取消（terminate 真叫＋CompileCancelled 拒＋下一枪重开**新** worker〔⇔ 旧重建语义〕＋旧拍残响忽略）；
 *  ③ compileVerilog 的 worker 路（输入拼装同款〔opt×4/脚本/argv〕＋预检先行不打扰 worker＋
 *    成功塑形同款〔circuitJson/log/netlist/ignored〕＋失败判词同款〔MissingModulesError〕）；
 *  ④ useHostCompile 接线（cancelCurrentCompile 真取消臂＋killed 诚实注＋seqRef 拨代＋
 *    CompileCancelled ⛔ 当失败报〔seq 闸覆盖〕）＋CanvasApp 钮文案＋i18n 键。
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  registerCompileWorkerFactory, startWorkerCompile, cancelCurrentCompile, compileInFlight,
  CompileBusy, CompileCancelled, WorkerCompileFailure, __resetCompileWorkerForTest,
  type WorkerLike,
} from '../../src/lib/verilogWorkerClient';

const readFile = (p: string): string => {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
};

/** 假 worker：postMessage 记录＋emit 驱动客户机的 onmessage（同工位协议面）。 */
class FakeWorker implements WorkerLike {
  onmessage: ((ev: MessageEvent) => void) | null = null;
  posted: unknown[] = [];
  terminated = 0;
  postMessage(m: unknown): void { this.posted.push(m); }
  terminate(): void { this.terminated += 1; }
  emit(m: unknown): void { this.onmessage?.({ data: m } as MessageEvent); }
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
});
