// P2-2（设计稿 §3.5）：graph.cdc 内核证人＋成对判据的 vitest 翼（启发式，明确标注）。
// 正本＝shared/graphCdc.ts；镜像＝src-tauri/src/protocol.rs 的 graph_cdc_reply；
// 夹具＝shared/graphCdcFixtures.json（TS 现跑生成，tests/.tmp-mcp-audit/gen-graph-analysis-fixtures.cjs）。
// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cdcReply, CDC_CAVEATS } from '../../shared/graphCdc';

const ROOT = join(__dirname, '..', '..');
const fx = JSON.parse(readFileSync(join(ROOT, 'shared', 'graphCdcFixtures.json'), 'utf8')) as {
  cases: Array<{ name: string; tool: string; file: string; args: Record<string, unknown>; expect: Record<string, unknown> }>;
};
const readGolden = (file: string) => {
  for (const dir of ['graph-analysis', 'graph-read']) {
    try { return readFileSync(join(ROOT, 'tests', 'golden', dir, file), 'utf8'); } catch { /* 下一颗目录 */ }
  }
  throw new Error(`黄金档 ${file} 读不到`);
};
const run = (file: string) => {
  const text = readGolden(file);
  return cdcReply(file, Buffer.byteLength(text, 'utf8'), text, {}) as any;
};

describe('graph.cdc 内核（P2-2·时钟域候选——启发式）——夹具对拍＋语义钉＋文案闸＋反向自证', () => {
  it('① 夹具逐格对拍（与 cargo graph_cdc_fixture_parity 吃同一份）', () => {
    expect(fx.cases.length, '夹具颗数（⛔ 空册＝尺聋）').toBeGreaterThanOrEqual(5);
    for (const c of fx.cases) {
      expect(c.tool, '本册只收 graph.cdc').toBe('graph.cdc');
      const text = readGolden(c.file);
      const got = cdcReply(c.file, Buffer.byteLength(text, 'utf8'), text, c.args);
      expect(got, `回包逐格对拍 · ${c.name}（语义漂了＝改一边没改另一边）`).toEqual(c.expect);
    }
  });

  it('② 两域样例 cdc_two：domains 两颗（clka=2 颗 Dff／clkb=3 颗）；crossings 恰 2 条——经组合进 2 级直挂链＝likely-synced（syncChainLen=2）、裸直连＝unsynchronized；同域对（d_a→d_c）不报', () => {
    const r = run('cdc_two.djs');
    expect(r.domains).toEqual([
      { name: 'clka', root: { cell: 'clka', port: 'out' }, seqCells: 2 },
      { name: 'clkb', root: { cell: 'clkb', port: 'out' }, seqCells: 3 },
    ]);
    expect(r.crossings.length, '跨域对＝d_a→d_b1＋d_a→d_d 两条（d_a→d_c 同域不报、d_b1→d_b2 同域不报）').toBe(2);
    const sync = r.crossings.find((x: any) => x.to.cell === 'd_b1');
    expect(sync.verdict, 'd_b1→d_b2 同 net 直挂＝2 级同步器').toBe('likely-synced');
    expect(sync.syncChainLen).toBe(2);
    expect(sync.from).toEqual({ cell: 'd_a', port: 'out', domain: 'clka' });
    expect(sync.to).toEqual({ cell: 'd_b1', port: 'in', domain: 'clkb' });
    const bare = r.crossings.find((x: any) => x.to.cell === 'd_d');
    expect(bare.verdict, '裸跨域（没有第二级直挂）').toBe('unsynchronized');
    expect(bare.syncChainLen, 'unsynchronized 不带 syncChainLen 键').toBeUndefined();
    expect(r.crossings.every((x: any) => x.severity === 'info'), 'severity 一律 info（⛔ error——「请人看一眼」不是「坏了」）').toBe(true);
  });

  it('③ 无 Dff（half_adder）⇒domains/crossings 双空；clk 悬空（reg_chain 的 d1/d2 没接 clk）⇒domains 空＋note 点名缺席', () => {
    const r = run('half_adder.djs');
    expect(r.domains).toEqual([]);
    expect(r.crossings).toEqual([]);
    const r2 = run('reg_chain.djs');
    expect(r2.domains).toEqual([]);
    expect(r2.note, 'clk 悬空⇒如实点名（不会猜一颗域）').toContain('d1');
    expect(r2.note).toContain('d2');
  });

  it('④ 文案闸：五句固定 caveats 逐字在场（误报来源如实交代——同名两域/分频器/门控/只认 DFF 链/info 级）', () => {
    const r = run('cdc_two.djs');
    for (const s of CDC_CAVEATS) expect(r.caveats, `缺一句：${s.slice(0, 18)}…`).toContain(s);
    expect(r.caveats.length).toBe(CDC_CAVEATS.length);
  });

  it('⑤ verdict 支透传：PARSE_ERROR 原文坏 JSON⇒ok:true verdict 支（⛔ 抛炸）', () => {
    const bad = cdcReply('x.djs', 9, '{not json', {}) as any;
    expect(bad.verdict).toBe('PARSE_ERROR');
  });

  it('⑥ 反向自证钉：拆掉 w_bb（同步器第二级断）⇒likely-synced 掉回 unsynchronized；摘掉 wc_d（d_d 的 clk 悬空）⇒d_a→d_d 候选消失＋note 点名 d_d', () => {
    const text = readGolden('cdc_two.djs');
    const cut = text.replace(',{"id":"w_bb","type":"Wire","bits":1,"isLink":true,"source":{"id":"d_b1","port":"out"},"target":{"id":"d_b2","port":"in"}}', '');
    const r2 = cdcReply('cdc_two.djs', Buffer.byteLength(cut, 'utf8'), cut, {}) as any;
    const sync2 = r2.crossings.find((x: any) => x.to.cell === 'd_b1');
    expect(sync2.verdict, '第二级断⇒链长掉 1⇒判回 unsynchronized（判定真吃链长）').toBe('unsynchronized');
    const cut2 = text.replace(',{"id":"wc_d","type":"Wire","bits":1,"isLink":true,"source":{"id":"clkb","port":"out"},"target":{"id":"d_d","port":"clk"}}', '');
    const r3 = cdcReply('cdc_two.djs', Buffer.byteLength(cut2, 'utf8'), cut2, {}) as any;
    expect(r3.crossings.some((x: any) => x.to.cell === 'd_d'), 'd_d 域标签缺席⇒它的候选如实消失').toBe(false);
    expect(r3.note).toContain('d_d');
  });

  // C2（R517）：同域 DFF 环防回头。夹具网（成对对拍）对「挂死类」结构性失明——环档在旧代码
  // 下产不出回执（无限循环）⇒ 黄金档永远收不进这种案；这里用合成档直钉行为：链走必须**返回**
  // （旧代码＝测试超时红）。与 cargo `graph_cdc_chain_visited_set` 吃同一份合成环档。
  it('⑦ C2：同域两颗 Dff 互接 Q→D（d_b1↔d_b2）的跨域候选链走有界——visited 集拦回头（原先唯一守卫 m.cell !== cur 在 A↔B 交替下永远放行＝无限循环）；自环（d_e.out→d_e.in）照旧 unsynchronized＝visited 不误杀自环排除', () => {
    const text = '{"cells":[{"id":"clka","type":"Clock","bits":1,"net":"clka","order":0,"position":{"x":10,"y":10}},{"id":"clkb","type":"Clock","bits":1,"net":"clkb","order":1,"position":{"x":10,"y":120}},{"id":"d_a","type":"Dff","bits":1,"polarity":{"clock":1},"position":{"x":100,"y":10}},{"id":"d_c","type":"Dff","bits":1,"polarity":{"clock":1},"position":{"x":100,"y":60}},{"id":"d_b1","type":"Dff","bits":1,"polarity":{"clock":1},"position":{"x":280,"y":10}},{"id":"d_b2","type":"Dff","bits":1,"polarity":{"clock":1},"position":{"x":370,"y":10}},{"id":"d_e","type":"Dff","bits":1,"polarity":{"clock":1},"position":{"x":280,"y":80}},{"id":"wc_a","type":"Wire","bits":1,"isLink":true,"source":{"id":"clka","port":"out"},"target":{"id":"d_a","port":"clk"},"netname":"clka"},{"id":"wc_c","type":"Wire","bits":1,"isLink":true,"source":{"id":"clka","port":"out"},"target":{"id":"d_c","port":"clk"},"netname":"clka"},{"id":"wc_b1","type":"Wire","bits":1,"isLink":true,"source":{"id":"clkb","port":"out"},"target":{"id":"d_b1","port":"clk"},"netname":"clkb"},{"id":"wc_b2","type":"Wire","bits":1,"isLink":true,"source":{"id":"clkb","port":"out"},"target":{"id":"d_b2","port":"clk"},"netname":"clkb"},{"id":"wc_e","type":"Wire","bits":1,"isLink":true,"source":{"id":"clkb","port":"out"},"target":{"id":"d_e","port":"clk"},"netname":"clkb"},{"id":"w_ab1","type":"Wire","bits":1,"isLink":true,"source":{"id":"d_a","port":"out"},"target":{"id":"d_b1","port":"in"}},{"id":"w_ce","type":"Wire","bits":1,"isLink":true,"source":{"id":"d_c","port":"out"},"target":{"id":"d_e","port":"in"}},{"id":"w_b1b2","type":"Wire","bits":1,"isLink":true,"source":{"id":"d_b1","port":"out"},"target":{"id":"d_b2","port":"in"}},{"id":"w_b2b1","type":"Wire","bits":1,"isLink":true,"source":{"id":"d_b2","port":"out"},"target":{"id":"d_b1","port":"in"}},{"id":"w_ee","type":"Wire","bits":1,"isLink":true,"source":{"id":"d_e","port":"out"},"target":{"id":"d_e","port":"in"}}]}';
    const r = cdcReply('cdc_ring.djs', Buffer.byteLength(text, 'utf8'), text, {}) as any;
    expect(r.domains).toEqual([
      { name: 'clka', root: { cell: 'clka', port: 'out' }, seqCells: 2 },
      { name: 'clkb', root: { cell: 'clkb', port: 'out' }, seqCells: 3 },
    ]);
    expect(r.crossings.length, '跨域候选恰 2 条（d_a→d_b1、d_c→d_e；同域对不报）').toBe(2);
    const ring = r.crossings.find((x: any) => x.to.cell === 'd_b1');
    expect(ring.verdict, '两颗直挂后回头被 visited 拦下⇒链长有界 2＝likely-synced').toBe('likely-synced');
    expect(ring.syncChainLen, '环档链长＝2（原先此处 A↔B 交替无限循环）').toBe(2);
    const bare = r.crossings.find((x: any) => x.to.cell === 'd_e');
    expect(bare.verdict, '自环在 visited 集（起点）里⇒照旧单级 unsynchronized').toBe('unsynchronized');
    expect(bare.syncChainLen).toBeUndefined();
  });
});
