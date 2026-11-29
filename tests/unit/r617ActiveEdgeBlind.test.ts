// @vitest-environment node
/**
 * R617／#37「两档互嵌回边指 active 解析不成＝cycle-warn 真现场哑火」的单变量判别尺（取证账钉）。
 * R618 翻新（2026-11-29 用户拍「所有开着的部分自己决策」⇒ 兜底裁决落地）：makePartSource 添
 * active 第三参，DocApp 各臂喂 activeRef——v1-v4 是**喂法层**的历史幕镜像（入料自组，⛔ 经
 * makePartSource），行为不变照钉；v5 钉「⛔ 喂 active 时旧拼法永不含活动档名」＝哑火成因回归锁；
 * v7-v9 钉新形（补喂后活动档入源尾＋同名覆盖＋环链补齐）。
 *
 * 根因字据（开批实读，⛔ 照登记名想当然）：
 *   ① 宿主 `src-tauri/src/protocol.rs` 的 siblings_of 把活动档自身 continue 掉（头注「其余 .djs」）；
 *   ② `src/doc/DocApp.tsx` 头注：siblings 是部件解析唯一真源，各臂都经 makePartSource 挂载；
 *   ③ `src/lib/docPartSource.ts` 旧拼法＝bound + siblings + sandbox parts——没有 active 位。
 * 后果（修复前）：环 a↔b 里回边指 active ⇒ resolvePartRef byBase 查无 ⇒ findPartCycle 断链哑火；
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

  it('v5 归因钉（缺陷主人在拼法层）：makePartSource 二参旧喂法的输出永远⛔ 含活动档名', () => {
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

  // ===== R618 翻新（#37 裁决落地）：三参新喂法的正向钉 =====
  const SIBS_FOR = (active: string) => Object.entries(scene.FILES)
    .filter(([n]) => n.endsWith('.djs') && n !== active)
    .map(([name, content]) => ({ name, content }));

  it('v7 R618 新形：补喂 active ⇒ 活动档名入源（排 siblings 尾后），v1 的哑火料变成在场料', async () => {
    const g = await gateSystemClean();
    const active = 'r603_b.djs';
    const src = makePartSource(SIBS_FOR(active), new Map(), { name: active, content: scene.FILES[active] });
    const names = src().map((f: { name: string }) => f.name);
    expect(names[names.length - 1]).toBe(active);
    g.setPartFileSource(src);
    g.setActivePartBindings({});
    g.setActiveCtxDoc(active);
    expect(g.findPartCycle('r603_ab')).toEqual(['r603_ab', 'r603_b', 'r603_ab']);
    reset(g);
  });

  it('v8 同名覆盖钉：siblings 里混进活动档名（宿主行为异常形）⇒ 只留 active 版一份，⛔ 双份打架', () => {
    const both = [{ name: 'r603_b.djs', content: '{"stale":1}' }, { name: 'r603_ab.djs', content: scene.FILES['r603_ab.djs'] }];
    const files = makePartSource(both, new Map(), { name: 'r603_b.djs', content: scene.FILES['r603_b.djs'] })();
    const bb = files.filter((f: { name: string }) => f.name === 'r603_b.djs');
    expect(bb).toHaveLength(1);
    expect((bb[0] as { graphJson: string }).graphJson).toBe(scene.FILES['r603_b.djs']);
  });

  it('v9 红桶消灭钉（A 幕修后预测）：active 补喂后开 r603_b 的 audit 两桶全解名＝⛔ 谎称「找不到」料', async () => {
    const g = await gateSystemClean();
    const active = 'r603_b.djs';
    g.setPartFileSource(makePartSource(SIBS_FOR(active), new Map(), { name: active, content: scene.FILES[active] }));
    g.setActivePartBindings({});
    g.setActiveCtxDoc(active);
    const hits = g.getBindingAudit(asPaper('r603_b.djs'), {});
    expect(hits.map((h: { ctx: string; name: string; file: string }) => [h.ctx, h.name, h.file])).toEqual([
      ['r603_b.djs', 'r603_ab', 'r603_ab.djs'],
      ['r603_ab.djs', 'r603_b', 'r603_b.djs'],
    ]);
    reset(g);
  });
});
