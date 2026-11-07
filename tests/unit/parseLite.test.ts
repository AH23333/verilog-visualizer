// W3／R407 判据层的单元档：`shared/parseLiteFixtures.json` 由 vitest（这一颗）与 `cargo test`
// （`src-tauri/src/protocol.rs` 的 parse_lite_fixture_parity 臂）**各吃一遍**——
// verilogParseLite 的 Rust 镜像（`bindings.materialize` 的 .v 支闭包要吃它）从此有同一把尺，
// 改一边不改另一边，两头各红一头（bindingsFixtures／scanFixtures 同法）。
// TS 这半颗顺带钉住正本自身：正则语义（含两条如实钉住的盲区）以夹具为准，⛔ 以读正则的心算为准。
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseVerilogModules, parseVerilogInstances, parseVerilogInstanceRows } from '../../shared/verilogParseLite';

interface Case { name: string; source: string; modules: string[]; instances: string[] }
interface Fixture { why: string; cases: Case[] }

const FIXTURE_PATH = join(__dirname, '..', '..', 'shared', 'parseLiteFixtures.json');
const fx = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as Fixture;

describe('verilogParseLite 成对判据（cargo 那臂吃同一份 shared/parseLiteFixtures.json）', () => {
  it('夹具逐案：modules/instances 两栏都对（14 案缺一＝那格空跑）', () => {
    expect(fx.cases.length, '夹具一颗都没有＝下面那格空跑').toBeGreaterThanOrEqual(14);
    for (const c of fx.cases) {
      expect(parseVerilogModules(c.source), `${c.name} · modules`).toEqual(c.modules);
      expect(parseVerilogInstances(c.source), `${c.name} · instances`).toEqual(c.instances);
    }
  });
});

describe('T4 实例级 parseVerilogInstanceRows（2026-11-08 前端线复核移交：层次树两颗真病的钉）', () => {
  // 两壳同一张表：本夹具由 cargo `instance_rows_fixture_parity`（protocol.rs 镜像）同吃——
  // 改一边不改另一边＝两头各红一头（parseLiteFixtures/rolesLayer 同法）。
  it('成对夹具逐案：shared/verilogInstanceRowsFixtures.json', () => {
    const rfx = JSON.parse(readFileSync(join(__dirname, '..', '..', 'shared', 'verilogInstanceRowsFixtures.json'), 'utf8')) as {
      cases: Array<{ case: string; src: string; expect: { rows: Array<{ name: string; type: string; line: number }> } }>;
    };
    expect(rfx.cases.length, '夹具一颗都没有＝本格空跑').toBeGreaterThanOrEqual(5);
    for (const c of rfx.cases) {
      expect(parseVerilogInstanceRows(c.src), `${c.case}`).toEqual(c.expect.rows);
    }
  });
  // 反向自证的写法：每颗断言在**类型级旧语义**下必红——①按类型去重 ⇒ u0/u1 剩一行；
  // ②m[2] 株连滤（实例名 ∈ 本文件已定义模块）⇒ counter counter() 被杀。钉咬的就是这两颗病。
  it('ext u0/u1＝两行（实例级⛔ 类型级去重冒充）＋行号逐颗自己的', () => {
    const rows = parseVerilogInstanceRows('module top;\n  ext u0(.a(x));\n  ext u1(.a(y));\nendmodule');
    expect(rows.map((r) => r.name)).toEqual(['u0', 'u1']);
    expect(rows.map((r) => r.type)).toEqual(['ext', 'ext']);
    expect(rows.map((r) => r.line)).toEqual([2, 3]);
    // 对照证人（类型级就是那个病）：旧函数压成一行
    expect(parseVerilogInstances('module top;\n  ext u0(.a(x));\n  ext u1(.a(y));\nendmodule')).toEqual(['ext']);
  });

  it('撞名例化 counter counter()＝合法实例照收（类型级 m[2] 株连滤＝误杀的那颗）', () => {
    const src = 'module counter(input clk, output reg [3:0] q);\n  always @(posedge clk) q <= q + 1;\nendmodule\n'
      + 'module top;\n  counter counter(.clk(c));\nendmodule';
    const rows = parseVerilogInstanceRows(src);
    expect(rows).toEqual([{ name: 'counter', type: 'counter', line: 5 }]);   // line＝匹配起点（类型词）所在行
  });

  it('声明形状精确判：function/task 声明⛔ 记例化（类型级今天的活假阳性族），module 头照旧⛔', () => {
    const src = 'module top;\n'
      + '  function [3:0] add(input [3:0] a, input [3:0] b); add = a + b; endfunction\n'
      + '  task tick; begin end endtask\n'
      + '  ext u0(.a(x));\n'
      + '  assign y = add(1, 2);\n'   // 函数**调用**＝单词直连括号，本来就不中形状
      + 'endmodule';
    const rows = parseVerilogInstanceRows(src);
    expect(rows.map((r) => r.name)).toEqual(['u0']);
    expect(rows.map((r) => r.type)).toEqual(['ext']);
  });

  it('参数化/实例数组/多行/generate 族照旧中形状；行号跨注释串珠不漂（掩码等长）', () => {
    const src = 'module top;\n'
      + '  /* ext fake ( */  alu #(.W(8)) u_alu(.a(x));\n'
      + '  slice u_s [3:0] (.i(d));\n'
      + '  generate for (g=0; g<4; g=g+1) begin : gb\n    sub u_k(.a(b));\n  end endgenerate\n'
      + '  big\n    u_b(.a(x));\n'   // 类型独占一行、实例名下一行＝\s+ 迈得动换行
      + 'endmodule';
    const got = parseVerilogInstanceRows(src).map((r) => `${r.name}:${r.type}@${r.line}`);
    // line＝匹配起点（**类型词**）所在行：多行例化指向类型那行（u_b 的类型在 7 行、实例名在 8 行＝指 7）
    expect(got).toEqual(['u_alu:alu@2', 'u_s:slice@3', 'u_k:sub@5', 'u_b:big@7']);
  });

  it('字符串里的 `mod u1 (` ⛔ 成假例化（掩码同主人）；defparam 没有调用括号形状照旧不算', () => {
    const src = 'module top;\n  initial $display("mod u1 (");\n  defparam u0.W = 16;\n  alu u0(.a(x));\nendmodule';
    const rows = parseVerilogInstanceRows(src);
    expect(rows).toEqual([{ name: 'u0', type: 'alu', line: 4 }]);
  });
});
