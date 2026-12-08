// R518（2026-11-20）：19 号档三颗 P2 收口的源码钉册——
//  · E10（竞窗双输）：autoRecompile push 前复读 isCompiling（让路闸）＋useHostCompile
//    预检（先于 seqRef 拨代）＋CompileBusy 折成「真杀旧枪＋本枪重进」（⛔ 假失败脸）。
//  · E1（镜像过期）：closure 入口正文语义——JS R482 已改 `item.name === entry`，Rust 镜像
//    还是 `is_empty()` 真值性旧形且注释自称照抄 ⇒ 钉死过期快照。行为级红在可达路径上不可达
//    （空入口⇒零例化⇒无依赖入队，与 JS r482 同一注记）——红见证＝本册两壳源码钉＋
//    protocol.rs 对照臂 cargo 测试。
//  · E2（名册分叉）：`.djs` IO 变体归一化（R481/#224）没进 Rust 闭包角 ⇒ 同一颗部件
//    画布照常编译、MCP compile.closure 报「不支持」。行为级红＝protocol.rs `r518_*` cargo 测试
//    （六变体零错案），本册钉归一化名册两壳同账。
// 纪律沿承：node 无 jsdom——UI hook 钉源码形状＋纯函数行为测（行为级在 autoRecompile.test.ts
// 与 protocol.rs 各有真跑）。
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const read = (p: string): string => readFileSync(p, 'utf8').replace(/\r\n/g, '\n');

describe('r19 E10 后半：useHostCompile 预检＋CompileBusy 折成重进（⛔ 假失败脸）', () => {
  const hook = read('src/canvas/useHostCompile.ts');

  it('预检在 seqRef 拨代之前（在飞枪世代保持权威——⛔ 先作废再让路）', () => {
    const precheck = hook.indexOf('if (compileInFlight()) return;');
    const seqBump = hook.indexOf('const mySeq = ++seqRef.current;');
    expect(precheck, '预检在场（worker 有在飞编译＝零状态变动让路）').toBeGreaterThan(-1);
    expect(seqBump).toBeGreaterThan(-1);
    expect(precheck, '预检必须先于 ++seqRef（旧形：push 后拨代作废在飞枪＝双输起点）').toBeLessThan(seqBump);
  });

  it('CompileBusy catch 分支：真杀旧枪＋本枪重进；⛔ 清台/上 Problems（19 号档病理正身）', () => {
    const catchAt = hook.indexOf('} catch (err: any) {');
    const catchSeqCheck = hook.indexOf('if (mySeq !== seqRef.current) return;', catchAt);
    const busyAt = hook.indexOf('if (err instanceof CompileBusy) {');
    expect(busyAt, 'CompileBusy 分型分支在场').toBeGreaterThan(-1);
    expect(busyAt, '分支在 catch 的世代检查之后（过期枪安静走开——最新那杆才重进）').toBeGreaterThan(catchSeqCheck);
    const branch = hook.slice(busyAt, hook.indexOf('return;', busyAt) + 'return;'.length);
    expect(branch, '真杀旧枪（已被作废的世代跑完也丢＝白跑，留着＝compiling 永挂）').toContain('cancelCurrentCompile()');
    expect(branch, '本枪重进成最新世代（最新世代真赢）').toContain('void compile(request, fallbackTopModule, sourceName)');
    expect(branch, '⛔ setCircuitJson(null) 清台（19 号档「画布空白」正身）').not.toContain('setCircuitJson(null)');
    expect(branch, '⛔ 上 Problems（CompileBusy≠编译失败）').not.toContain('setProblems');
  });
});

describe('r19 E10 前半：autoRecompile 让路闸的位置（指纹比对后、指纹更新前）', () => {
  const src = read('src/canvas/autoRecompile.ts');

  it('让路闸恰两处（闸2＋push 前复读）；复读那处在 lastSig 更新之前', () => {
    const gates = [...src.matchAll(/if \(deps\.isCompiling\(\)\) \{ waitingCompile = true; return; \}/g)].map((m) => m.index ?? -1);
    expect(gates.length, '让路闸恰两处（recompute 前闸2＋push 前复读）').toBe(2);
    const sigCmp = src.indexOf('if (sig === lastSig) return;');
    const sigSet = src.indexOf('lastSig = sig;');
    expect(sigCmp).toBeGreaterThan(-1);
    expect(sigSet).toBeGreaterThan(-1);
    expect(gates[1], '复读在指纹比对之后（比过才知这拍要不要走）').toBeGreaterThan(sigCmp);
    expect(gates[1], '复读在指纹更新之前（⛔ 先消费指纹再让路＝落沿补跑被「没变」吞掉）').toBeLessThan(sigSet);
  });
});

describe('r19 E1/E2：闭包镜像跟上 JS 正本（两壳源码钉）', () => {
  it('E1：入口正文按「这一项就是入口」取（JS `item.name === entry` ⇔ Rust `item.name == entry`）', () => {
    const js = read('shared/compileClosure.ts');
    const rs = read('src-tauri/src/protocol.rs');
    expect(js).toMatch(/if \(item\.name === entry\) entryText = content;/);
    expect(rs).toMatch(/if item\.name == entry \{\s*entry_text = content\.clone\(\);\s*\}/);
    expect(rs, '⛔ is_empty 真值性旧形（R482 前的形状，JS 正本已不是）').not.toMatch(/if entry_text\.is_empty\(\) \{ entry_text = content\.clone\(\); \}/);
    expect(rs, '过期快照注释（自称照抄 JS「第一颗非空正文才算」）已摘').not.toContain('正文才算');
  });

  it('E2：Rust 闭包角吃 IO 变体归一化（Button/NumEntry/Clock→Input、Lamp/NumDisplay/Display7→Output）', () => {
    const js = read('shared/djsVerilog.ts');
    const rs = read('src-tauri/src/protocol.rs');
    expect(js).toMatch(/t === 'Button' \|\| t === 'NumEntry' \|\| t === 'Clock'/);
    expect(js).toMatch(/t === 'Lamp' \|\| t === 'NumDisplay' \|\| t === 'Display7'/);
    expect(rs).toMatch(/"Button" \| "NumEntry" \| "Clock" => "Input"/);
    expect(rs).toMatch(/"Lamp" \| "NumDisplay" \| "Display7" => "Output"/);
    expect(rs).toContain('fn djs_normalized_type');
    // 两个消费点（djs_part_instances/djs_to_verilog_errors 第一遍）都必须真吃归一化——
    // helper 在场但被绕开（仍 str_of 直读 type）＝变异 M5 实锤形状，cargo r518 行为案当场红，这里同步钉。
    expect((rs.match(/djs_normalized_type\(c\)/g) ?? []).length, '两个消费点都过归一化').toBe(2);
    expect(rs, '名册保持 14 词（镜像 JS SUPPORTED 字面集；变体走归一化进门，⛔ 塞进名册）').toMatch(/const DJS_SUPPORTED: \[&str; 14\]/);
  });
});
