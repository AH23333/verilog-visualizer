// @vitest-environment node
/**
 * R617／#37「两档互嵌回边指 active 解析不成＝cycle-warn 真现场哑火」的单变量判别尺（取证账钉）。
 * 裁决「要不要对 active 兜底／改措辞」挂在待拍（R603 登记原裁围）——本文件只钉**现状归谁**，
 * ⛔ 代拍、⛔ 顺手修：兜底若日后拍板落地，v1/v3/v4/v5 会红，届时随裁决翻新（合法翻转）。
 *
 * 根因字据（开批实读，⛔ 照登记名想当然）：
 *   ① 宿主 `src-tauri/src/protocol.rs` 的 siblings_of 把活动档自身 continue 掉（头注「其余 .djs」）；
 *   ② `src/doc/DocApp.tsx` 头注：siblings 是部件解析唯一真源，各臂都经 makePartSource 挂载；
 *   ③ `src/lib/docPartSource.ts` 拼法＝bound + siblings + sandbox parts——没有 active 位。
 * 后果：环 a↔b 里回边指 active ⇒ resolvePartRef byBase 查无 ⇒ findPartCycle 断链哑火；
 * 同名的 scoreHit 也查无 ⇒ audit 落红桶 file:'' ⇒ 横幅谎称「找不到对应部件」。
 *
 * 与既有尺的分工：r595bannerScene.test.ts（R595 B2）已钉「纯函数层回边连指 active 都解得开」的
 * 全源字面——这里⛔ 重复，改钉**同一入料只换源的含 active 与否**（哑火归拼法而非环检测本身），
 * 并钉红桶两列（宿主·实例名）与真窗 hard 谎称条的字面榫合（R603 幕与本批 A 幕互为镜像）。
 */
import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import { makePartSource } from '../../src/lib/docPartSource';

const req = createRequire(import.meta.url);
const scene = req('../_bannerScene.cjs') as {
  FILES: Record<string, string>;
};

const cellsOf = (name: string): Array<{ type: string; celltype?: string }> =>
  JSON.parse(scene.FILES[name]).cells;
const asPaper = (name: string) => cellsOf(name).map((c) => ({ type: c.type, celltype: c.celltype }));

/** doc 形态的部件源：台架盘全部 .djs 减去 omit（＝模拟宿主 siblings_of 排除活动档自身）。 */
const partFiles = (omit?: string) =>
  Object.entries(scene.FILES)
    .filter(([n]) => n.endsWith('.djs') && n !== omit)
    .map(([n, text]) => ({ id: n, name: n, graphJson: text, updatedAt: 0, role: 'part' as const }));

async function gateSystemClean() {
  const g = await import('../../src/lib/gateSystem');
  g.setBindingPolicy(null);
  g.setActivePartBindings(null);
  g.setActiveCtxDoc('');
  g.setPartFileSource(null);
  return g;
}
const reset = (g: { setPartFileSource: (v: null) => void; setActivePartBindings: (v: null) => void; setActiveCtxDoc: (v: string) => void }) => {
  g.setPartFileSource(null);
  g.setActivePartBindings(null);
  g.setActiveCtxDoc('');
};

describe('R617 #37 单变量判别：哑火归「源不含 active」的拼法，⛔ 归环检测本身', () => {
  it('v1 doc 形态：开 r603_b・源只收 siblings（无 active）⇒ 生产臂入料 findPartCycle(r603_ab)＝null＝cycle-warn 哑火', async () => {
    const g = await gateSystemClean();
    g.setPartFileSource(() => partFiles('r603_b.djs'));
    g.setActivePartBindings({});
    g.setActiveCtxDoc('r603_b.djs');
    expect(g.findPartCycle('r603_ab')).toBeNull();
    reset(g);
  });

  it('v2 同一颗环・只把源换成含 active（纯沙盒形态）⇒ 全环链解得——两路入料只差 active 一颗', async () => {
    const g = await gateSystemClean();
    g.setPartFileSource(() => partFiles());
    g.setActivePartBindings({});
    g.setActiveCtxDoc('r603_b.djs');
    expect(g.findPartCycle('r603_ab')).toEqual(['r603_ab', 'r603_b', 'r603_ab']);
    reset(g);
  });

  it('v3 镜像 R603 真窗幕（开 r603_ab）：蓝桶 b・红桶谎称 ab 且 ctx＝回边宿主 r603_b.djs', async () => {
    const g = await gateSystemClean();
    g.setPartFileSource(() => partFiles('r603_ab.djs'));
    g.setActivePartBindings({});
    g.setActiveCtxDoc('r603_ab.djs');
    const hits = g.getBindingAudit(asPaper('r603_ab.djs'), {});
    expect(hits.map((h: { ctx: string; name: string; file: string }) => [h.ctx, h.name, h.file])).toEqual([
      ['r603_ab.djs', 'r603_b', 'r603_b.djs'],
      ['r603_b.djs', 'r603_ab', ''],
    ]);
    reset(g);
  });

  it('v4 本批 A 幕预测读数（开 r603_b・两路互为镜像）：红桶点名 active 自身＝横幅那行谎称的字料', async () => {
    const g = await gateSystemClean();
    g.setPartFileSource(() => partFiles('r603_b.djs'));
    g.setActivePartBindings({});
    g.setActiveCtxDoc('r603_b.djs');
    const hits = g.getBindingAudit(asPaper('r603_b.djs'), {});
    expect(hits.map((h: { ctx: string; name: string; file: string }) => [h.ctx, h.name, h.file])).toEqual([
      ['r603_b.djs', 'r603_ab', 'r603_ab.djs'],
      ['r603_ab.djs', 'r603_b', ''],
    ]);
    reset(g);
  });

  it('v5 归因钉（缺陷主人在拼法层）：makePartSource(siblings,空绑定) 的输出永远⛔ 含活动档名', () => {
    const active = 'r603_b.djs';
    const siblings = Object.entries(scene.FILES)
      .filter(([n]) => n.endsWith('.djs') && n !== active)
      .map(([name, content]) => ({ name, content }));
    const names = makePartSource(siblings, new Map())().map((f: { name: string }) => f.name);
    expect(names).toContain('r603_ab.djs');
    expect(names).not.toContain(active);
  });

  it('v6 对照组（B 幕的 CI 镜）：环不指 active 时 doc 形态照样出全链＝warn 在场形与哑火形分界清楚', async () => {
    const g = await gateSystemClean();
    g.setPartFileSource(() => partFiles('r595_cyc_a.djs'));
    g.setActivePartBindings({});
    g.setActiveCtxDoc('r595_cyc_a.djs');
    expect(g.findPartCycle('r595_cyc_x')).toEqual(['r595_cyc_x', 'r595_cyc_y', 'r595_cyc_x']);
    reset(g);
  });
});
