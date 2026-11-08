// 编译依赖闭包引擎（`shared/compileClosure.ts`）的单元闸——R165 补的一档。
//
// 为什么现在要有这颗：那颗引擎自 R164 起是**两颗壳共用**的主路径发动机（VS Code 侧 `compilePanel.closureOf`
// 与桌面侧画布自取源都吃它），而它此前⛔ 任何单元级证人——只有浏览器档 `r164-desktop-compile-gate`
// （量的是"两颗壳接上之后屏幕上出不出图"）与 `tauriMirror` 闸⑨（量的是源码文本里那几根接线在不在场）。
// 语义判断（谁进闭包、缺绑定怎么报、顶层名按哪颗、环怎么守）一度只由**产品屏幕**那一侧兜着：
// 屏幕档跑不动（机器挤）或跑得绿但走的是同一条形状时，这判据就没人问。⇒ 纯函数就该有纯函数档。
//
// 夹具形状照 `test_files/examples/alu_top.v` 那一族（多层、跨目录、同名多实例、总线端口、入口带 BOM），
// 但用**假 fs** 递正文：判据要能钉"读不到"这一族，而真盘上没法让一颗 .v 稳定地"不存在"。
import { describe, it, expect } from 'vitest';
import { buildClosure, normalizeRel } from '../../shared/compileClosure';

/** 假工程：`readText` 抛＝盘上没这颗（与两壳的 `readSource`／`readFile` 同下落）。 */
function fakeFs(files: Record<string, string>) {
  const reads: string[] = [];
  return {
    reads,
    readText: async (rel: string) => {
      reads.push(rel);
      if (!(rel in files)) throw new Error(`[API_NOT_FOUND] 源码不存在: ${rel}`);
      return files[rel];
    },
  };
}
/**
 * 目录级绑定表的假身。⚠ 语义照宿主那颗 `bindingsForFile`：从文档所在目录**向上走到根**逐层合并（近层覆盖远层），
 * 引擎交给 `bindingsFor` 的是 `<目录>/_` 这种合成文档名 ⇒ 这里自己算链合并，⛔ 让"每层各用各表"判空。
 * `asked` 记下每个被问到的目录键（多层解析的射程就靠这一维量）。
 */
function fakeBindings(byDir: Record<string, Record<string, string>>) {
  const asked: string[] = [];
  return {
    asked,
    bindingsFor: async (ownerKey: string) => {
      const dir = ownerKey.includes('/') ? ownerKey.slice(0, ownerKey.lastIndexOf('/')) : '';
      const key = dir ? `${dir}/_` : '_';
      asked.push(key);
      const segs = dir ? dir.split('/') : [];
      const merged: Record<string, string> = {};
      for (let i = 0; i <= segs.length; i++) Object.assign(merged, byDir[segs.slice(0, i).join('/') ? `${segs.slice(0, i).join('/')}/_` : '_'] ?? {});
      return merged;
    },
  };
}
/** 引擎的文案出口：两颗壳各自注入自己的字典（⛔ 在引擎里 import 某一侧）；这里按 `{占位}` 插值，好验参数真递到了。 */
const fakeT = (key: string, params?: Record<string, string | number>) =>
  Object.entries(params ?? {}).reduce((acc, [k, v]) => acc.replace(`{${k}}`, String(v)), key);

const HALF = `module half (
    input [3:0] a,
    input cin,
    output [3:0] sum
);
    wire [3:0] c;
    gates g0 (
        .a(a[0]),
        .sum(sum[0])
    );
endmodule
`;
const GATES = `module gates (
    input a,
    output sum
);
    assign sum = a;
endmodule
`;
/** 入口：例化 `half` **两颗**（同名多实例 ⇒ 闭包只该读它一次）＋一颗 `gates`；带 BOM 起头。 */
const TOP = '﻿module top (\n    input [3:0] x,\n    output [3:0] y\n);\n    half u_a (\n        .a(x),\n        .sum(y)\n    );\n    half u_b (\n        .a(x),\n        .sum(y)\n    );\n    gates g_direct (\n        .a(x[0]),\n        .sum(y[0])\n    );\nendmodule\n';
/** 环：a 例化 b、b 例化 a（visited 集要守得住）。 */
const A = `module a (
    input i
);\n    b ib (\n        .i(i)\n    );\nendmodule\n`;
const B = `module b (
    input i
);\n    a ia (\n        .i(i)\n    );\nendmodule\n`;

describe('buildClosure：两颗壳共用的那颗引擎（语义逐条可红）', () => {
  it('[1] 全绑定 ⇒ 闭包读齐、同名多实例只读一次、顶层名取入口首 module', async () => {
    const fs = fakeFs({ 'src/top.v': TOP, 'parts/half.v': HALF, 'parts/gates.v': GATES });
    // `gates` 录在**根**表：入口（src/）与 `parts/half.v` 那一层都合并得到它（近层覆盖远层的目录链语义）
    const bd = fakeBindings({ '_': { gates: 'parts/gates.v' }, 'src/_': { half: 'parts/half.v' } });
    const job = await buildClosure('src/top.v', { readText: fs.readText, bindingsFor: bd.bindingsFor, entryBase: 'top', t: fakeT });
    expect(job.files.map((f) => f.name).sort()).toEqual(['parts/gates.v', 'parts/half.v', 'src/top.v']);
    // 读数形状（双读收口 2026-11-08 后）：**每颗实档每轮闭包只读一次**——defMods 检查与队列取正文
    // 同吃 defCache；同名多实例（half u_a/u_b）按类型去重本就只碰一颗。旧形是「校验读＋入队读」
    // 两遍（half 2、gates 3），那颗账翻篇了：去重发生在读取这一维，⛔ 只是入队那一维。
    expect(fs.reads.filter((r) => r === 'src/top.v').length).toBe(1);
    expect(fs.reads.filter((r) => r === 'parts/half.v').length).toBe(1);
    expect(fs.reads.filter((r) => r === 'parts/gates.v').length).toBe(1);   // 被入口与 half.v 各例化一次，也只读一遍
    expect(new Set(fs.reads).size).toBe(3);
    expect(job.topModule).toBe('top');
    expect(job.entryName).toBe('src/top.v');
    expect(job.bindingErrors).toBeUndefined();
    expect([...job.bindingRefs!].sort()).toEqual(['parts/gates.v', 'parts/half.v']);
    // 每层按其**文档所在目录**问表：入口在 src/、依赖落在 parts/ ⇒ 两颗目录都被问过
    expect(bd.asked.sort()).toEqual(['parts/_', 'src/_']);
  });

  it('[2] 缺绑定 ⇒ 拦下、点到那颗模块与那颗文件，锚点与错误逐条等长平行', async () => {
    const fs = fakeFs({ 'src/top.v': TOP, 'parts/half.v': HALF, 'parts/gates.v': GATES });
    const bd = fakeBindings({ 'src/_': { half: 'parts/half.v' } });            // gates 那颗没录
    const job = await buildClosure('src/top.v', { readText: fs.readText, bindingsFor: bd.bindingsFor, entryBase: 'top', t: fakeT });
    expect(job.bindingErrors!.length).toBe(2);                                  // `gates` 在两颗文件里各被例化一次 ⇒ 各报一条（⛔ 并成一条：要点到出错那一行）
    expect(job.bindingAnchors!.length).toBe(job.bindingErrors!.length);         // ⛔ 平行数组断位
    expect(job.bindingErrors!.every((m) => m.includes('[BINDING_MISSING]') && m.includes('gates'))).toBe(true);
    const at = (f: string) => job.bindingErrors!.findIndex((m) => m.includes(`（在 ${f}）`));
    expect(at('src/top.v')).toBeGreaterThanOrEqual(0);
    expect(at('parts/half.v')).toBeGreaterThanOrEqual(0);
    const wantLine = TOP.split('\n').findIndex((l) => l.includes('gates g_direct')) + 1;
    expect(wantLine).toBeGreaterThan(0);                                         // 夹具自己先自证那一行确实在（⛔ 拿不存在的行号当读数）
    expect(job.bindingAnchors![at('src/top.v')]).toEqual({ file: 'src/top.v', line: wantLine });
    expect(job.bindingAnchors![at('parts/half.v')].file).toBe('parts/half.v');
  });

  it('[2b] 批量通道 readTexts（性能批①）：实例前沿一枪取回＋逐颗折叠同旧形＋缺通道回逐颗', async () => {
    const fs = fakeFs({ 'src/top.v': TOP, 'parts/half.v': HALF, 'parts/gates.v': GATES });
    const bd = fakeBindings({ '_': { gates: 'parts/gates.v' }, 'src/_': { half: 'parts/half.v' } });
    const batchCalls: string[][] = [];
    const readTexts = async (rels: string[]) => {
      batchCalls.push(rels);
      const m = new Map<string, string | null>();
      for (const r of rels) { try { m.set(r, await fs.readText(r)); } catch { m.set(r, null); } }
      return m;
    };
    const job = await buildClosure('src/top.v', { readText: fs.readText, readTexts, bindingsFor: bd.bindingsFor, entryBase: 'top', t: fakeT });
    expect(job.files.map((f) => f.name).sort()).toEqual(['parts/gates.v', 'parts/half.v', 'src/top.v']);
    // top.v 的前沿（half×2 同名去重＋gates）＝**一枪**批量；half.v 的前沿（gates 已在缓存）＝零枪
    expect(batchCalls).toEqual([['parts/half.v', 'parts/gates.v']]);
    // 入口照走 readText（队列第一项——预取只管实例前沿，⛔ 把入口也批进去）
    expect(fs.reads.filter((r) => r === 'src/top.v').length).toBe(1);
    // 批量里读不到＝与串行同一句 BINDING_UNRESOLVED_RECORD（逐颗折叠⛔ 整批毙）
    const fs2 = fakeFs({ 'src/top.v': TOP, 'parts/half.v': HALF });
    const readTexts2 = async (rels: string[]) => {
      const m = new Map<string, string | null>();
      for (const r of rels) { m.set(r, r === 'parts/gates.v' ? null : await fs2.readText(r)); }
      return m;
    };
    const job2 = await buildClosure('src/top.v', { readText: fs2.readText, readTexts: readTexts2, bindingsFor: bd.bindingsFor, entryBase: 'top', t: fakeT });
    const unresolved = job2.bindingErrors!.filter((m) => m.includes('[BINDING_UNRESOLVED_RECORD]') && m.includes('gates'));
    expect(unresolved.length).toBe(2);   // top.v 与 half.v 各引用一次＝各报各的（错误计数语义与串形同）
    expect(job2.files.map((f) => f.name).sort()).toEqual(['parts/half.v', 'src/top.v']);   // 读不到的那颗⛔ 进闭包（同旧形）
    // 缺通道＝回逐颗，产出与批量形逐字节同（⛔ 两条路两把尺）
    const job3 = await buildClosure('src/top.v', { readText: fs.readText, bindingsFor: bd.bindingsFor, entryBase: 'top', t: fakeT });
    expect(job3.files.map((f) => [f.name, f.content])).toEqual(job.files.map((f) => [f.name, f.content]));
    expect(job3.topModule).toBe(job.topModule);
    expect(job3.bindingErrors).toEqual(job.bindingErrors);
    // 批量通道炸了＝回逐颗（假宿主/旧版宿主没这颗臂时编译⛔ 死——批量是优化不是单点）
    const job4 = await buildClosure('src/top.v', {
      readText: fs.readText,
      readTexts: async () => { throw new Error('宿主没这颗臂'); },
      bindingsFor: bd.bindingsFor, entryBase: 'top', t: fakeT,
    });
    expect(job4.files.map((f) => f.name).sort()).toEqual(['parts/gates.v', 'parts/half.v', 'src/top.v']);
    expect(job4.bindingErrors).toBeUndefined();
  });

  it('[3] 入口读不到 ⇒ 明确一颗 ENTRY_UNREADABLE，⛔ 交出空单（R165 新补的那半颗）', async () => {
    const fs = fakeFs({});                                                       // 盘上⛔ 那颗 .v
    const bd = fakeBindings({});
    const job = await buildClosure('src/gone.v', { readText: fs.readText, bindingsFor: bd.bindingsFor, entryBase: 'gone', t: fakeT });
    expect(job.files).toEqual([]);
    expect(job.bindingErrors!.length).toBe(1);
    expect(job.bindingErrors![0]).toContain('[ENTRY_UNREADABLE]');
    expect(job.bindingErrors![0]).toContain('src/gone.v');
    expect(job.bindingAnchors![0]).toEqual({ file: 'src/gone.v', line: null });   // 给不出行＝缺条目，⛔ 冒充第 1 行
  });

  it('[4] 反向臂：入口存在但正文为空 ⇒ ⛔ 报"读不到"（读成功与读失败是两件事）', async () => {
    const fs = fakeFs({ 'src/empty.v': '' });
    const bd = fakeBindings({});
    const job = await buildClosure('src/empty.v', { readText: fs.readText, bindingsFor: bd.bindingsFor, entryBase: 'empty', t: fakeT });
    expect(job.bindingErrors).toBeUndefined();
    expect(job.files.map((f) => f.name)).toEqual(['src/empty.v']);
    expect(job.topModule).toBe('empty');                                          // 无 module ⇒ 三级兜底最后一档＝入口去域扩展名
  });

  it('[5] 绑定值指向 `.djs` 部件 ⇒ 合成 module 入闭包，子部件按部件所在目录另问一张表', async () => {
    const cells = [
      { id: 'i1', type: 'Input', net: 'a' }, { id: 'i2', type: 'Input', net: 'b' },
      { id: 'o1', type: 'Output', net: 'y' }, { id: 'g', type: 'And' },
      { id: 'w1', isLink: true, source: { id: 'i1', port: 'out' }, target: { id: 'g', port: 'in1' } },
      { id: 'w2', isLink: true, source: { id: 'i2', port: 'out' }, target: { id: 'g', port: 'in2' } },
      { id: 'w3', isLink: true, source: { id: 'g', port: 'out' }, target: { id: 'o1', port: 'in' } },
    ];
    const fs = fakeFs({ 'src/top.v': TOP, 'parts/half.v': HALF, 'lib/bit.djs': JSON.stringify({ cells }) });
    const bd = fakeBindings({ '_': { gates: 'lib/bit.djs' }, 'src/_': { half: 'parts/half.v' } });
    const job = await buildClosure('src/top.v', { readText: fs.readText, bindingsFor: bd.bindingsFor, entryBase: 'top', t: fakeT });
    expect(job.bindingErrors, job.bindingErrors?.join('\n')).toBeUndefined();
    const synth = job.files.find((f) => f.name === 'lib/bit.gates.v');
    expect(synth, `合成文件没进闭包：${job.files.map((f) => f.name).join(' ')}`).toBeTruthy();
    expect(synth!.content).toContain('module gates (');                            // 部件名＝例化那颗模块名
    // `parts/half.v` 里也例化了 `gates` ⇒ 同一颗部件⛔ 转换第二遍（synthSeen 去重），而那一层确实被问过自己的表
    expect(job.files.filter((f) => f.name === 'lib/bit.gates.v').length).toBe(1);
    expect(bd.asked.sort()).toEqual(['lib/_', 'parts/_', 'src/_']);                // 每层按其文档目录问一次
    expect(job.bindingRefs).toContain('lib/bit.djs');
  });

  it('[6] 顶层名三级兜底：配置 > 入口首 module > 入口名', async () => {
    const fs = fakeFs({ 'src/top.v': TOP });
    const bd = fakeBindings({});
    const byCfg = await buildClosure('src/top.v', { readText: fs.readText, bindingsFor: bd.bindingsFor, topModuleFromConfig: 'my_top', entryBase: 'top', t: fakeT });
    expect(byCfg.topModule).toBe('my_top');                                        // 用户显式指定的那颗赢
    const byMod = await buildClosure('src/top.v', { readText: fs.readText, bindingsFor: bd.bindingsFor, entryBase: 'zzz', t: fakeT });
    expect(byMod.topModule).toBe('top');                                           // 没配置 ⇒ 入口里第一颗 module
  });

  it('[7] 环守卫：a↔b 互相例化 ⇒ 各自入闭包一次、不炸', async () => {
    const fs = fakeFs({ 'src/a.v': A, 'src/b.v': B });
    const bd = fakeBindings({ 'src/_': { a: 'src/a.v', b: 'src/b.v' } });
    const job = await buildClosure('src/a.v', { readText: fs.readText, bindingsFor: bd.bindingsFor, entryBase: 'a', t: fakeT });
    expect(job.files.map((f) => f.name).sort()).toEqual(['src/a.v', 'src/b.v']);
    // 双读收口后**含入口也只读一遍**：环例化指回入口时 defMods 检查吃 defCache 里那份
    // （旧形每颗两次——校验读＋入队读），⛔ 第二次＝环守卫（visited 集）与读数收口真的都挡住了
    expect(fs.reads.filter((r) => r === 'src/a.v').length).toBe(1);
    expect(fs.reads.filter((r) => r === 'src/b.v').length).toBe(1);
    expect(job.bindingErrors).toBeUndefined();
  });

  it('[8] R160 问题H：绑定值引用到而解析失败 ⇒ 仍进 bindingRefs（闭包收缩＝错误永远挂账那一族）', async () => {
    const fs = fakeFs({ 'src/top.v': TOP, 'parts/half.v': HALF });                 // parts/gates.v 真不在盘上
    const bd = fakeBindings({ 'src/_': { half: 'parts/half.v', gates: 'parts/gates.v' } });
    const job = await buildClosure('src/top.v', { readText: fs.readText, bindingsFor: bd.bindingsFor, entryBase: 'top', t: fakeT });
    expect(job.bindingErrors![0]).toContain('[BINDING_UNRESOLVED_RECORD]');
    expect(job.bindingErrors![0]).toContain('文件不存在');
    expect(job.bindingRefs).toContain('parts/gates.v');                            // 引用即记账，用户修好那颗文件才等得来自动重编译
  });

  it('[10] 双读收口·TOCTOU：检查与正文同一份快照（旧形两读之间被改写＝检查见旧、内容见新的混编）', async () => {
    // half.v 第一读交 V1（含 module half），若再读交 V2——旧形：defMods 检查吃 V1、队列取正文吃 V2＝混编；
    // 收口后只读一遍 ⇒ 闭包正文恒为 V1 那份快照。
    let halfReads = 0;
    const fs = fakeFs({ 'src/top.v': TOP, 'parts/half.v': HALF, 'parts/gates.v': GATES });
    const origRead = fs.readText;
    fs.readText = async (rel: string) => {
      const text = await origRead(rel);
      if (rel === 'parts/half.v') { halfReads++; if (halfReads > 1) return text.replace('module half', 'module half_V2'); }
      return text;
    };
    const bd = fakeBindings({ '_': { gates: 'parts/gates.v' }, 'src/_': { half: 'parts/half.v' } });
    const job = await buildClosure('src/top.v', { readText: fs.readText, bindingsFor: bd.bindingsFor, entryBase: 'top', t: fakeT });
    expect(halfReads).toBe(1);                                                       // 每颗实档每轮只读一遍
    const half = job.files.find((f) => f.name === 'parts/half.v');
    expect(half!.content).toContain('module half');                                  // 快照＝第一读那份（⛔ 混进后读的形状）
    expect(half!.content).not.toContain('half_V2');
  });

  it('[11] 双读收口·同档多实例绑定：defs.v 被两条不同实例名绑定 ⇒ 只读一遍，且 defMods 逐实例照判', async () => {
    // 同一颗定义档被不同实例名指向：读数仍是一遍；而「含不含那颗 module」必须**逐实例**判——
    // 缓存的是「正文+模块清单」，⛔ 缓存「这档算合法」这颗结论（否则 b 未定义被放行＝静默混编）。
    const TWO = 'module a(input x, output y); assign y = x; endmodule\nmodule b(input x, output y); assign y = ~x; endmodule\n';
    const ONLY_A = 'module a(input x, output y); assign y = x; endmodule\n';
    const TOP2 = 'module top(input x, output y); wire s, t; a ua(.x(x), .y(s)); b ub(.x(x), .y(t)); assign y = s & t; endmodule\n';
    const fs = fakeFs({ 'src/top.v': TOP2, 'parts/defs.v': TWO, 'parts/only_a.v': ONLY_A });
    const bd = fakeBindings({ 'src/_': { a: 'parts/defs.v', b: 'parts/defs.v' } });
    const job = await buildClosure('src/top.v', { readText: fs.readText, bindingsFor: bd.bindingsFor, entryBase: 'top', t: fakeT });
    expect(job.bindingErrors).toBeUndefined();
    expect(fs.reads.filter((r) => r === 'parts/defs.v').length).toBe(1);             // 两条绑定同档＝一遍
    expect(job.files.map((f) => f.name).sort()).toEqual(['parts/defs.v', 'src/top.v']);

    // 负面对照：第二颗实例名在那颗档里**没有** ⇒ 照报 BINDING_UNRESOLVED_RECORD（缓存⛔ 免判）
    const fs2 = fakeFs({ 'src/top.v': TOP2, 'parts/only_a.v': ONLY_A });
    const bd2 = fakeBindings({ 'src/_': { a: 'parts/only_a.v', b: 'parts/only_a.v' } });
    const job2 = await buildClosure('src/top.v', { readText: fs2.readText, bindingsFor: bd2.bindingsFor, entryBase: 'top', t: fakeT });
    expect(fs2.reads.filter((r) => r === 'parts/only_a.v').length).toBe(1);
    expect(job2.bindingErrors!.length).toBe(1);
    expect(job2.bindingErrors![0]).toContain('[BINDING_UNRESOLVED_RECORD]');
    expect(job2.bindingErrors![0]).toContain('b');
    expect(job2.files.map((f) => f.name).sort()).toEqual(['parts/only_a.v', 'src/top.v']);   // a 合法照入
  });

  it('[9] normalizeRel：' + '`a/./b`、`a/../b`、反斜杠都折成干净的 / 相对名（⛔ 靠 path/Uri）', () => {
    expect(normalizeRel('a/./b')).toBe('a/b');
    expect(normalizeRel('a/b/../c.v')).toBe('a/c.v');
    expect(normalizeRel('a\\b\\c.v')).toBe('a/b/c.v');
    expect(normalizeRel('../../etc/passwd.v')).toBe('../../etc/passwd.v');         // 折不出根外＝交回原样，由宿主那颗消毒闸挡
  });
});
