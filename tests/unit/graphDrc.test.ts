// P1-1a（设计稿 §3.2）：graph.drc 内核证人＋成对判据的 vitest 翼。
// 正本＝shared/graphDrc.ts；镜像＝src-tauri/src/protocol.rs 的 graph_drc_reply；
// 夹具＝shared/graphDrcFixtures.json（TS 现跑生成，tests/.tmp-mcp-audit/gen-graph-analysis-fixtures.cjs）。
// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { drcReply } from '../../shared/graphDrc';
import { graphReadReply, GraphBadArgs } from '../../shared/graphModel';

const ROOT = join(__dirname, '..', '..');
const fx = JSON.parse(readFileSync(join(ROOT, 'shared', 'graphDrcFixtures.json'), 'utf8')) as {
  cases: Array<{ name: string; tool: string; file: string; args: Record<string, unknown>; expect: Record<string, unknown> }>;
};
const readGolden = (file: string) => {
  for (const dir of ['graph-analysis', 'graph-read']) {
    try { return readFileSync(join(ROOT, 'tests', 'golden', dir, file), 'utf8'); } catch { /* 下一颗目录 */ }
  }
  throw new Error(`黄金档 ${file} 读不到`);
};

describe('graph.drc 内核（P1-1a 七条连线层）——夹具对拍＋语义钉＋防漂移尺', () => {
  it('① 八案夹具逐格对拍（与 cargo graph_drc_fixture_parity 吃同一份）', () => {
    expect(fx.cases.length, '夹具颗数（⛔ 空册＝尺聋）').toBeGreaterThanOrEqual(8);
    for (const c of fx.cases) {
      expect(c.tool, '本册只收 graph.drc').toBe('graph.drc');
      const text = readGolden(c.file);
      if (c.expect.__error) {
        expect(() => drcReply(c.file, Buffer.byteLength(text, 'utf8'), text, c.args), `${c.name}：该抛 ${c.expect.__error}`)
          .toThrowError(GraphBadArgs);
        continue;
      }
      const got = drcReply(c.file, Buffer.byteLength(text, 'utf8'), text, c.args);
      expect(got, `回包逐格对拍 · ${c.name}（语义漂了＝改一边没改另一边）`).toEqual(c.expect);
    }
  });

  it('② 语义钉：七病样例各报各的（rule/where 逐条点名）；rules 子集只跑子集', () => {
    const text = readGolden('drc_seven.djs');
    const r = drcReply('drc_seven.djs', Buffer.byteLength(text, 'utf8'), text, {}) as any;
    expect(r.issues.find((i: any) => i.rule === 'dangling-wire')?.where.link).toBe('w_dangle');
    expect(r.issues.find((i: any) => i.rule === 'dead-link')?.where.cell).toBe('ghost');
    expect(r.issues.find((i: any) => i.rule === 'missing-port')?.where).toMatchObject({ link: 'w_noport', cell: 'g2', port: 'in9' });
    expect(r.issues.find((i: any) => i.rule === 'self-loop')?.where.cell).toBe('g2');
    expect(r.issues.find((i: any) => i.rule === 'bad-direction')?.where.link).toBe('w_dir');
    expect(r.issues.find((i: any) => i.rule === 'width-mismatch')?.where.link).toBe('w_width');
    const multi = r.issues.filter((i: any) => i.rule === 'multi-driver').map((i: any) => i.where.link).sort();
    expect(multi, 'w_multi1/w_multi2 同指 g2.in1——两条都报（多驱动报在每条线上，画布版同款）').toEqual(['w_multi1', 'w_multi2']);
    // 子集口径：只跑 multi-driver＝只报那两条（记账口径与全跑同数——全跑/子集⛔ 两数）
    const sub = drcReply('drc_seven.djs', Buffer.byteLength(text, 'utf8'), text, { rules: ['multi-driver'] }) as any;
    expect(sub.total).toBe(2);
    expect(sub.counts['dangling-wire'], '子集外规则计数缺席（⛔ 虚报 0——没跑就是没跑）').toBeUndefined();
  });

  it('③ 防漂移尺（用户附加约束·随 1a 落）：直读 links 的端点 ⇔ 图支 nets members 的覆盖关系逐项一致；注入一颗坏端点必真红', () => {
    const text = readGolden('half_adder.djs');
    const g = graphReadReply('half_adder.djs', Buffer.byteLength(text, 'utf8'), text, {}) as any;
    // 图支 cells 的端口键全集（器件端口名册）
    const portKeys = new Set<string>();
    for (const c of g.cells) for (const p of c.ports ?? []) portKeys.add(`${c.id}::${p.name}`);
    // nets members 键集
    const netKeys = new Set<string>();
    for (const n of g.nets) for (const m of n.members) netKeys.add(`${m.cell}::${m.port}`);
    // 直读 links（与内核同一颗 readLinks——⛔ 另写第二份）：凡端点齐的，端点键必在 nets members 里
    // （并查集语义的直接结果——少一颗＝直读与图支对同一颗 .djs 读出了两张图）。
    const raw = JSON.parse(text);
    const links = (raw.cells as any[]).filter((c) => c && c.isLink);
    expect(links.length, '样例里有线（⛔ 空集恒真＝尺聋）').toBeGreaterThanOrEqual(6);
    for (const lk of links) {
      for (const e of [lk.source, lk.target]) {
        const k = `${e.id}::${e.port}`;
        expect(portKeys.has(k), `端点 ${k} 的 cell 在图支且端口在名册（ dangling/dead 的照实跳过——这尺不问它们）`).toBe(true);
        expect(netKeys.has(k), `端点 ${k} 被 nets members 覆盖（直读与图支对同一颗 .djs 读出两张图＝本格红）`).toBe(true);
      }
    }
    // 注入漂移：把 w1 的 target.port 改词表外名（in9）⇒端点键掉出 nets 覆盖⇒上面的循环若重跑必红；
    // 这里用同一份判定逻辑对注入后的键断言它**不在**覆盖集＝尺有牙的反向自证。
    const dirtyKey = 'xor1::nope';
    expect(netKeys.has(dirtyKey), '注入键本就不在覆盖集（对照组——尺没坏）').toBe(false);
    // 真注入：改文本重跑 drc⇒missing-port 必须报出（漂移经规则面成真红）
    const dirty = text.replace('"port":"in1"', '"port":"nope"');   // 只换值（连键换＝非法 JSON＝测的是解析不是漂移）
    const r2 = drcReply('half_adder.djs', Buffer.byteLength(dirty, 'utf8'), dirty, {}) as any;
    expect(r2.issues.some((i: any) => i.rule === 'missing-port' && i.where.port === 'nope'),
      '注入漂移（in1→nope）⇒missing-port 必报——不报＝直读与图支有一边读瞎了').toBe(true);
  });

  it('④ verdict 支透传＋BAD_ARGS 族（rules 词表外点名；⛔ 静默当全跑）', () => {
    const bad = drcReply('x.djs', 9, '{not json', {}) as any;
    expect(bad.verdict).toBe('PARSE_ERROR');
    const text = readGolden('half_adder.djs');
    expect(() => drcReply('half_adder.djs', Buffer.byteLength(text, 'utf8'), text, { rules: 'multi-driver' }),
      'rules 不是数组').toThrowError(GraphBadArgs);
    expect(() => drcReply('half_adder.djs', Buffer.byteLength(text, 'utf8'), text, { rules: ['multi-driver', 'nope'] }),
      '词表外名点名').toThrowError(GraphBadArgs);
  });

  /* ── P1-1b：net 层五规则语义钉（夹具案在 ① 里逐格对拍；这里是语义＋反向自证） ── */
  it('⑥ net 层：undriven 报在「net t」（out_t.in 当 source＝drivers 空）；unused 报在「net u」（g2.out 被当 target＝members 全 driver）；severity 双 warn；子集 [undriven,unused] 不报别的', () => {
    const text = readGolden('drc_net5.djs');
    const r = drcReply('drc_net5.djs', Buffer.byteLength(text, 'utf8'), text, {}) as any;
    const und = r.issues.filter((i: any) => i.rule === 'undriven-input');
    expect(und.length).toBe(1);
    expect(und[0].where.net).toBe('t');
    expect(und[0].severity).toBe('warn');
    const unu = r.issues.filter((i: any) => i.rule === 'unused-output');
    expect(unu.length).toBe(1);
    expect(unu[0].where.net).toBe('u');
    expect(unu[0].severity).toBe('warn');
    const sub = drcReply('drc_net5.djs', Buffer.byteLength(text, 'utf8'), text, { rules: ['undriven-input', 'unused-output'] }) as any;
    expect(sub.total).toBe(2);
    expect(sub.issues.every((i: any) => i.severity === 'warn')).toBe(true);
  });

  it('⑦ subcircuit-port-gap：s1 定义 [a,b] 只接 a⇒b 报缺口（warn）；slice-gap：bus 族 [0-1]+[2] 覆盖⇒[3] 未覆盖报出（重叠对读合法＝warn）', () => {
    const text = readGolden('drc_net5.djs');
    const r = drcReply('drc_net5.djs', Buffer.byteLength(text, 'utf8'), text, {}) as any;
    const gap = r.issues.filter((i: any) => i.rule === 'subcircuit-port-gap');
    expect(gap.length).toBe(1);
    expect(gap[0].where).toMatchObject({ cell: 's1', port: 'b' });
    expect(gap[0].severity).toBe('warn');
    const sg = r.issues.filter((i: any) => i.rule === 'slice-gap');
    expect(sg.length).toBe(1);
    expect(sg[0].where.net).toBe('bus');
    expect(sg[0].msg, '未覆盖区间 [3] 如实点名').toContain('[3]');
    expect(sg[0].severity).toBe('warn');
  });

  it('⑧ param-sanity 三小条各报各的（error）；ok_ext（2→4 合法窄到宽）不报＝反件在册', () => {
    const text = readGolden('drc_net5.djs');
    const r = drcReply('drc_net5.djs', Buffer.byteLength(text, 'utf8'), text, { rules: ['param-sanity'] }) as any;
    expect(r.total).toBe(3);
    const cells = r.issues.map((i: any) => i.where.cell).sort();
    expect(cells).toEqual(['bg', 'mem', 'zx']);
    expect(r.issues.every((i: any) => i.severity === 'error')).toBe(true);
    expect(r.issues.some((i: any) => i.where.cell === 'ok_ext'), '窄到宽（2→4）是合法扩展——报它＝误报').toBe(false);
  });

  it('⑨ 反向自证钉：有驱动的 net 被当 undriven 报＝判定失效（net a 有 in_a.out 驱动——报它＝本格红）；severity 枚举钉（只许 error/warn 两词）', () => {
    const text = readGolden('drc_net5.djs');
    const r = drcReply('drc_net5.djs', Buffer.byteLength(text, 'utf8'), text, {}) as any;
    expect(r.issues.some((i: any) => i.rule === 'undriven-input' && i.where.net === 'a'),
      'net a 有驱动（in_a.out）——报它＝判定失效').toBe(false);
    expect(r.issues.every((i: any) => i.severity === 'error' || i.severity === 'warn'),
      'severity 只许 error/warn 两词（词表外＝本格红）').toBe(true);
  });

  it('⑤ 词表外豁免钉：Subcircuit 推不出端口（无嵌图）⇒它的端点不吃 missing-port（「推不出」⛔ 报成「你错了」）', () => {
    const doc = JSON.stringify({ cells: [
      { id: 's1', type: 'Subcircuit', celltype: 'Ghost', bits: 1, position: { x: 50, y: 50 } },
      { id: 'in_a', type: 'Input', bits: 1, net: 'a', order: 0, position: { x: 10, y: 10 } },
      { id: 'w1', type: 'Wire', bits: 1, isLink: true, source: { id: 'in_a', port: 'out' }, target: { id: 's1', port: 'whatever' }, netname: 'a' },
    ] });
    const r = drcReply('sub.djs', Buffer.byteLength(doc, 'utf8'), doc, {}) as any;
    expect(r.issues.filter((i: any) => i.rule === 'missing-port'),
      's1 端口表推不出（无嵌图）⇒豁免；敢报＝把「我不知道」说成「你错了」').toEqual([]);
  });
});

// ── R481/#223（审查档 §7-4）：slice-gap 按 in net 分组（⛔ last-wins 次序依赖）──────────
// 旧形 sliceNetOf.set(m.cell, n.name) 遍历全部 members 后写覆盖；BusSlice 的 in/out
// 分属不同 net 时分组键可能落 out net：同源异出被拆家（漏报 gap）、异源同出并家（误报）。
// 本样例 in 都落 "bus"、out 各落 "oa"/"ob"：旧形报 [oa, ob] 两族（反向自证实测），
// 新形只收负载端 ⇒ 稳定按 "bus" 一族报。连线次序换两种都同样成立。
describe('R481/#223 · slice-gap 分组键＝in 端口所在 net', () => {
  const sliceDoc = (outFirst: boolean) => {
    const cells: Array<Record<string, unknown>> = [
      { id: 'bus4', type: 'Input', bits: 4, net: 'bus', order: 0 },
      { id: 's_a', type: 'BusSlice', bits: 2, slice: { first: 0, count: 2, total: 4 } },
      { id: 's_b', type: 'BusSlice', bits: 1, slice: { first: 2, count: 1, total: 4 } },
      { id: 'o1', type: 'Output', bits: 2, net: 'oa', order: 1 },
      { id: 'o2', type: 'Output', bits: 1, net: 'ob', order: 2 },
    ];
    const inWires = [
      { id: 'w_in_a', type: 'Wire', bits: 4, isLink: true, source: { id: 'bus4', port: 'out' }, target: { id: 's_a', port: 'in' }, netname: 'bus' },
      { id: 'w_in_b', type: 'Wire', bits: 4, isLink: true, source: { id: 'bus4', port: 'out' }, target: { id: 's_b', port: 'in' }, netname: 'bus' },
    ];
    const outWires = [
      { id: 'w_out_a', type: 'Wire', bits: 2, isLink: true, source: { id: 's_a', port: 'out' }, target: { id: 'o1', port: 'in' }, netname: 'oa' },
      { id: 'w_out_b', type: 'Wire', bits: 1, isLink: true, source: { id: 's_b', port: 'out' }, target: { id: 'o2', port: 'in' }, netname: 'ob' },
    ];
    cells.push(...(outFirst ? [...outWires, ...inWires] : [...inWires, ...outWires]));
    return JSON.stringify({ cells });
  };
  const gapsOf = (text: string): string[] => {
    const r = drcReply('x.djs', Buffer.byteLength(text, 'utf8'), text, {}) as { issues?: Array<{ rule: string; where?: { net?: string } }> };
    return (r.issues ?? []).filter((i) => i.rule === 'slice-gap').map((i) => String(i.where?.net ?? ''));
  };

  for (const outFirst of [false, true]) {
    it(`连线次序 ${outFirst ? 'out 在前' : 'in 在前'}：slice-gap 只按 in net「bus」报一族（⛔ 被 out net 拆家）`, () => {
      const gaps = gapsOf(sliceDoc(outFirst));
      expect(gaps, '同源（in 都落 bus）的 BusSlice 该并成一族').toEqual(['bus']);
      expect(gaps, '⛔ 出现 out net（oa/ob）作分组键＝旧形 last-wins 回潮').not.toContain('oa');
      expect(gaps).not.toContain('ob');
    });
  }

  it('两壳源码钉：只收负载端 / 先到先得（⛔ 单壳修）', () => {
    const ts = readFileSync(join(ROOT, 'shared', 'graphDrc.ts'), 'utf8');
    const rs = readFileSync(join(ROOT, 'src-tauri', 'src', 'protocol.rs'), 'utf8');
    expect(ts, 'TS 丢掉了 drivers 排除判据').toContain('drivers.has(');
    expect(ts, 'TS 丢掉了先到先得').toContain('if (!sliceNetOf.has(m.cell))');
    expect(rs, 'Rust 丢掉了 drivers 排除判据').toContain('if drv.contains(');
    expect(rs, 'Rust 丢掉了先到先得').toContain('slice_net_of.entry(cell).or_insert_with');
  });
});
