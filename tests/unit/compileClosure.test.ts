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
    // 读数形状（本批现读，⛔ 靠猜）：入口读 1 次；**校验读按"哪颗文件例化了它"各来一次**，
    // 再加队列取正文那一次 ⇒ `half`（只被入口例化）2 次、`gates`（被入口与 half.v 各例化一次）3 次。
    // 去重发生在**入队**那一维（`seen` 集），⛔ 发生在读取次数上——记下来免得下一位把 3 当回归。
    expect(fs.reads.filter((r) => r === 'src/top.v').length).toBe(1);
    expect(fs.reads.filter((r) => r === 'parts/half.v').length).toBe(2);
    expect(fs.reads.filter((r) => r === 'parts/gates.v').length).toBe(3);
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
    // 每颗两次（校验读＋入队读，见 [1] 那条注释），⛔ 第三次＝环守卫（visited 集）真的挡住了回头引用
    expect(fs.reads.filter((r) => r === 'src/a.v').length).toBe(2);
    expect(fs.reads.filter((r) => r === 'src/b.v').length).toBe(2);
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

  it('[9] normalizeRel：' + '`a/./b`、`a/../b`、反斜杠都折成干净的 / 相对名（⛔ 靠 path/Uri）', () => {
    expect(normalizeRel('a/./b')).toBe('a/b');
    expect(normalizeRel('a/b/../c.v')).toBe('a/c.v');
    expect(normalizeRel('a\\b\\c.v')).toBe('a/b/c.v');
    expect(normalizeRel('../../etc/passwd.v')).toBe('../../etc/passwd.v');         // 折不出根外＝交回原样，由宿主那颗消毒闸挡
  });
});
