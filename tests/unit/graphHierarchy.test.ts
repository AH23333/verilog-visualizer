// P1-2a（设计稿 §3.3／内核稿 §6）：graph.hierarchy 内核证人＋成对判据的 vitest 翼。
// 正本＝shared/graphHierarchy.ts；镜像＝src-tauri/src/protocol.rs 的 graph_hierarchy_reply；
// 夹具＝shared/graphHierarchyFixtures.json（TS 现跑生成，tests/.tmp-mcp-audit/gen-graph-analysis-fixtures.cjs）。
// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { hierarchyReply, HIER_DEPTH_CAP } from '../../shared/graphHierarchy';
import { graphReadReply, GraphBadArgs } from '../../shared/graphModel';
import { parseVerilogInstances } from '../../shared/verilogParseLite';

const ROOT = join(__dirname, '..', '..');
const fx = JSON.parse(readFileSync(join(ROOT, 'shared', 'graphHierarchyFixtures.json'), 'utf8')) as {
  cases: Array<{ name: string; tool: string; file: string; args: Record<string, unknown>; expect: Record<string, unknown> }>;
};
const readGolden = (file: string) => {
  for (const dir of ['graph-analysis', 'graph-read']) {
    try { return readFileSync(join(ROOT, 'tests', 'golden', dir, file), 'utf8'); } catch { /* 下一颗目录 */ }
  }
  throw new Error(`黄金档 ${file} 读不到`);
};
const run = (file: string, args: Record<string, unknown>) => {
  const text = readGolden(file);
  return hierarchyReply(file, Buffer.byteLength(text, 'utf8'), text, args) as any;
};

describe('graph.hierarchy 内核（P1-2a·.djs 侧层次树）——夹具对拍＋语义钉＋反向自证', () => {
  it('① 夹具逐格对拍（与 cargo graph_hierarchy_fixture_parity 吃同一份）', () => {
    expect(fx.cases.length, '夹具颗数（⛔ 空册＝尺聋）').toBeGreaterThanOrEqual(5);
    for (const c of fx.cases) {
      expect(c.tool, '本册只收 graph.hierarchy').toBe('graph.hierarchy');
      const text = readGolden(c.file);
      if (c.expect.__error) {
        expect(() => hierarchyReply(c.file, Buffer.byteLength(text, 'utf8'), text, c.args), `${c.name}：该抛 ${c.expect.__error}`)
          .toThrowError(GraphBadArgs);
        continue;
      }
      const got = hierarchyReply(c.file, Buffer.byteLength(text, 'utf8'), text, c.args);
      expect(got, `回包逐格对拍 · ${c.name}（语义漂了＝改一边没改另一边）`).toEqual(c.expect);
    }
  });

  it('② 两层正例 hier_two：BFS 平表四行（s1/s2/f1→f1/h1），instanceCount 逐颗累计（HA=3 含嵌套那颗）', () => {
    const r = run('hier_two.djs', {});
    expect(r.flat.map((x: any) => x.chain), 'BFS：depth1 列完才列 depth2').toEqual(['s1', 's2', 'f1', 'f1/h1']);
    expect(r.flat[0]).toMatchObject({ chain: 's1', instance: 's1', celltype: 'HA', defSource: 'inline', depth: 1, cellsInside: 3 });
    expect(r.flat[2]).toMatchObject({ chain: 'f1', celltype: 'FA', depth: 1, cellsInside: 4 });
    expect(r.flat[3]).toMatchObject({ chain: 'f1/h1', instance: 'h1', celltype: 'HA', depth: 2, cellsInside: 3 });
    expect(r.instanceCount, 'HA＝s1/s2/f1h1 逐颗计（共享定义⛔ 只展一次）').toEqual({ HA: 3, FA: 1 });
    expect(r.total).toBe(4);
    expect(r.truncated).toBe(false);
    expect(r.shadowNets, 'reportShadowNets 缺省＝键缺席（⛔ 白跑对账）').toBeUndefined();
  });

  it('③ depth 视野：depth=1 只列三行，note 点名 f1 之下未展开（⛔ 静默截断冒充全树）；帽外 depth 词表 BAD_ARGS', () => {
    const r = run('hier_two.djs', { depth: 1 });
    expect(r.flat.map((x: any) => x.chain)).toEqual(['s1', 's2', 'f1']);
    expect(r.note, 'f1 有下层被视野挡住⇒如实点名').toContain('f1');
    expect(r.depthCap).toBe(1);
    for (const bad of [0, 9, 1.5, 'x', NaN]) {
      expect(() => run('hier_two.djs', { depth: bad }), `depth=${String(bad)} 帽外/词表外`).toThrowError(GraphBadArgs);
    }
    expect(() => run('hier_two.djs', { reportShadowNets: 'yes' }), 'reportShadowNets 非 boolean').toThrowError(GraphBadArgs);
  });

  it('④ shadowNets 对账 hier_shadow：同名 clk 两组⇒恰一条（scopes 含 (top)/s1）；同名 sig 真相连（经实例端口接上）⇒不报', () => {
    const r = run('hier_shadow.djs', { reportShadowNets: true });
    expect(r.shadowNets.length, '只报 clk 一条（sig 同组⛔ 报＝把相连当不相连）').toBe(1);
    expect(r.shadowNets[0].name).toBe('clk');
    expect(r.shadowNets[0].scopes).toEqual(['(top)', 's1']);
    expect(r.shadowNets[0].note).toContain('同名≠相连');
  });

  it('⑤ binding 档 hier_binding：defSource:binding＋cellsInside=-1 如实缺（读不到绑定表⛔ 编 0），⛔ 抛错', () => {
    const r = run('hier_binding.djs', {});
    expect(r.flat).toEqual([{ chain: 's9', instance: 's9', celltype: 'Ghost', defSource: 'binding', depth: 1, cellsInside: -1 }]);
    expect(r.instanceCount).toEqual({ Ghost: 1 });
    expect(r.caveats.join('\n'), 'caveats 交代 -1 的来历').toContain('-1');
  });

  it('⑥ 干净件 half_adder：无 Subcircuit⇒flat 空/total 0/instanceCount 空（⛔ 没树硬造）', () => {
    const r = run('half_adder.djs', {});
    expect(r.flat).toEqual([]);
    expect(r.total).toBe(0);
    expect(r.instanceCount).toEqual({});
  });

  it('⑦ verdict 支透传：PARSE_ERROR 原文坏 JSON⇒ok:true verdict 支（⛔ 抛炸）', () => {
    const bad = hierarchyReply('x.djs', 9, '{not json', {}) as any;
    expect(bad.verdict).toBe('PARSE_ERROR');
  });

  it('⑧ 反向自证钉：判定改松（按名合并＝同名恒同组）⇒shadow 必掉 0；真内核报 1＝判定真吃并查集。注入漂移（内层 clk→clk2）⇒真内核也掉 0', () => {
    // 松判定副本：只看名字撞不撞（⛔ 并查集）——它必然 0 条（这正是「尺被改松」的形状）
    const naiveShadow = (tags: Array<{ name: string }>) => {
      const seen = new Set<string>(); const out: string[] = [];
      for (const t of tags) { if (seen.has(t.name) && !out.includes(t.name)) out.push(t.name); seen.add(t.name); }
      return [];   // 改松版：同名恒当同组⇒恒不报（对照组恒 0）
    };
    expect(naiveShadow([{ name: 'clk' }, { name: 'clk' }]), '松判定恒 0＝尺若被改松就这形状').toEqual([]);
    const r = run('hier_shadow.djs', { reportShadowNets: true });
    expect(r.shadowNets.length, '真内核报 1＝判定没松').toBe(1);
    // 真注入：内层 IO 改名⇒同名条件灭失⇒必掉 0（尺问的是那颗名字）
    const text = readGolden('hier_shadow.djs').replace('"net":"clk","order":0,"position":{"x":10,"y":10}},{"id":"i2"', '"net":"clk2","order":0,"position":{"x":10,"y":10}},{"id":"i2"');
    const r2 = hierarchyReply('hier_shadow.djs', Buffer.byteLength(text, 'utf8'), text, { reportShadowNets: true }) as any;
    expect(r2.shadowNets.length, '注入（内层 clk→clk2）⇒同名没了⇒必掉 0（不掉＝报的不是这颗名字）').toBe(0);
  });

  it('⑨ 词表对齐钉：chain＝父/实例id（\'/\' 分隔，与 compile.hierarchy 同形）＝graph.read full 展开 id 前缀同源；与同构 .v 的 celltype 集对账', () => {
    const r = run('hier_two.djs', {});
    // 与 graph.read full 同词表：内联内层 cell 的 id 前缀＝hierarchy 的 chain
    const text = readGolden('hier_two.djs');
    const g = graphReadReply('hier_two.djs', Buffer.byteLength(text, 'utf8'), text, { expand: 'full' }) as any;
    const innerIds = (g.cells as Array<{ id: string }>).map((c) => c.id).filter((id) => id.includes('/'));
    expect(innerIds, 'full 展开真把 f1/h1 内联进去了（⛔ 词表钉空转）').toContain('f1/h1/xor1');
    for (const row of r.flat as Array<{ chain: string }>) {
      expect(row.chain.includes('//'), 'chain 不许双斜杠').toBe(false);
      if (row.chain.includes('/')) {
        expect(innerIds.some((id) => id.startsWith(`${row.chain}/`)), `${row.chain} 必是 full 展开 id 的真前缀（两词表分家＝本格红）`).toBe(true);
      }
    }
    // 与同构 .v 的 celltype 词表对账（compile.hierarchy 域的解析内核＝shared/verilogParseLite 同一份）
    const v = 'module HA; endmodule\nmodule FA; HA h1(); endmodule\nmodule top; HA s1(); HA s2(); FA f1(); endmodule\n';
    const vTypes = parseVerilogInstances(v).sort();
    expect(Object.keys(r.instanceCount).sort(), '.djs 侧 celltype 集 ⇄ .v 侧例化模块集（同构两源的层次词表）').toEqual(vTypes);
    const vHaCount = (v.match(/\bHA\s+\w+\s*\(/g) ?? []).length;
    expect(r.instanceCount.HA, 'HA 例化 3 次（top 两颗＋FA 一颗）⇄ .v 侧同数').toBe(vHaCount);
  });

  it('⑩ 深度帽常数钉：HIER_DEPTH_CAP=8（设计稿 §3.3；帽动了＝文档与 schema 同批）', () => {
    expect(HIER_DEPTH_CAP).toBe(8);
  });
});
