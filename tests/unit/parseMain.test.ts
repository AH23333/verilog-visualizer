// §2.3 第一梯队 14/15 的判据层单元档：`shared/verilogParseMainFixtures.json` 由 vitest（这一颗）与
// `cargo test`（`src-tauri/src/protocol.rs` 的 parse_main_fixture_parity 臂）**各吃一遍**——
// 主解析器（res.parseFile main 栏的正本）的 Rust 镜像从此有同一把尺（parseLiteFixtures 同法先例）。
// 夹具期望值由 TS 正本现跑生成（tests/.tmp-mcp-audit/gen-parse-main-fixtures.cjs）：
// 钉的是**现行语义**（含在册盲区：dff 族分岔/未闭合块注释两族语义/⛔ 认字符串字面量），⛔ 以心算正则为准。
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseVerilogModules, parseModulePorts, parseInstantiations, parseVerilogInstances } from '../../shared/verilogParse';

interface Port { name: string; direction: string; width: number; isSigned: boolean }
interface Case {
  name: string; source: string; modules: string[];
  modulePorts: Record<string, Port[]>;
  instantiations: Array<{ instanceName: string; moduleName: string; lineNumber: number; ports: Array<{ portName: string; connectedExpr: string }> }>;
  instances: string[];
}
interface Fixture { why: string; cases: Case[] }

const FIXTURE_PATH = join(__dirname, '..', '..', 'shared', 'verilogParseMainFixtures.json');
const fx = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as Fixture;

describe('verilogParse（main 正本）成对判据（cargo 那臂吃同一份 shared/verilogParseMainFixtures.json）', () => {
  it('夹具逐案：modules/modulePorts/instantiations/instances 四栏逐字段都对（12 案缺一＝那格空跑）', () => {
    expect(fx.cases.length, '夹具一颗都没有＝下面那格空跑').toBeGreaterThanOrEqual(12);
    for (const c of fx.cases) {
      expect(parseVerilogModules(c.source), `${c.name} · modules`).toEqual(c.modules);
      const portsGot = Object.fromEntries([...parseModulePorts(c.source).entries()].map(([k, v]) => [k, v.ports]));
      expect(portsGot, `${c.name} · modulePorts`).toEqual(c.modulePorts);
      const instsGot = parseInstantiations(c.source).map((i) => ({
        instanceName: i.instanceName, moduleName: i.moduleName, lineNumber: i.lineNumber,
        ports: i.ports.map((p) => ({ portName: p.portName, connectedExpr: p.connectedExpr })),
      }));
      expect(instsGot, `${c.name} · instantiations`).toEqual(c.instantiations);
      expect(parseVerilogInstances(c.source), `${c.name} · instances`).toEqual(c.instances);
    }
  });
});
