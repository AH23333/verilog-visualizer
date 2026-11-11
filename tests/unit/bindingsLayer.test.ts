// R167b 判据层的单元档：`shared/bindingsFixtures.json` 由 vitest 与 `cargo test` **各吃一遍**，
// 两边吐出同一张表才算"两壳一致"（§4#19 的坏形状就是这句写在文档里而⛔ 问过任何一把尺）。
// TS 这半颗另有价值：`sandboxFiles.setDocBindings`/`bindingsForFile` 现在只是薄壳，
// 判据住在这里 ⇒ 磁盘与 vscode API 都⛔ 出场，一次放置的语义能在 0.1 秒里判掉。
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  completePlan, docLayerWrite, layerFold, normalizePartName, splitBindingKey, joinBindingKey, dirChain, resolveLayerValue, relFrom,
  shapeHit, hitsShapeError, HIT_STRING_CAP, findCaseClashes, tableTextKeyOrder,
} from '../../shared/bindingsLayer';

type Map_ = Record<string, string>;
interface Hit { ctx: string; name: string; file: string }
interface Fixture {
  normalize: Array<{ in: string, out: string }>;
  write: Array<{ name: string, docRel: string, existing: Map_, incoming: Map_, expected: Map_ }>;
  fold: Array<{ name: string, dir: string, seed: Map_, layer: Map_, expected: Map_ }>;
  complete: Array<{ name: string, docRel: string, hits: Hit[], recorded: Array<{ ctx: string, keys: string[] }>, expected: Array<{ key: string, value: string }> }>;
  // H2（卷七十九）：hitShape 族——$repeat 生成形（{"$repeat":[字,数]} ⇒ 字×数；'a'×513 那族手写必误数）。
  hitShape: Array<{ name: string, hit: unknown, ok: boolean, field?: string, face?: string, expected?: Hit }>;
}

const FIXTURE_PATH = join(__dirname, '..', '..', 'shared', 'bindingsFixtures.json');
const fx = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as Fixture;

describe('部件名归一（一颗尺，两壳各抄一遍就会分岔）', () => {
  it('夹具四形逐字对（含"空串原样交回"）', () => {
    expect(fx.normalize.length, '夹具一颗都没有＝下面那格空跑').toBeGreaterThanOrEqual(4);
    for (const c of fx.normalize) expect(normalizePartName(c.in), `in=${JSON.stringify(c.in)}`).toBe(c.out);
  });
});

describe('写侧判据 docLayerWrite（v0.4：只覆写本文档条目）', () => {
  it('夹具逐案吐同一张表', () => {
    expect(fx.write.length).toBeGreaterThanOrEqual(4);
    for (const c of fx.write) {
      expect(docLayerWrite(c.existing, c.docRel, c.incoming), c.name).toEqual(c.expected);
    }
  });
  it('反件：本档条目⛔ 顶掉别档（§4#19 那句"一次放置拍回整张折叠表"的后果就在这格）', () => {
    const base = { 'alu_core.djs::b': 'b.djs', counter: 'parts/counter.djs' };
    const out = docLayerWrite(base, 'alu_top/fsm_controller.djs', { 'alu_core.djs::b': 'alu_top/moved.djs' });
    expect(out['alu_core.djs::b'], '别档前缀键⛔ 被本档放置改写').toBe('b.djs');
    expect(out.counter, '裸键（全局项）一颗不碰').toBe('parts/counter.djs');
  });
});

describe('读侧判据 layerFold（各层按那一层目录折回根相对）', () => {
  it('夹具逐案吐同一张表（含本层写空值＝取消远层那条）', () => {
    expect(fx.fold.length).toBeGreaterThanOrEqual(4);
    for (const c of fx.fold) {
      expect(layerFold(c.seed, c.dir, c.layer), c.name).toEqual(c.expected);
    }
  });
});

describe('「写全配置」落表计划 completePlan（R169：桌面壳 `complete_bindings` 吃同一份夹具）', () => {
  // 夹具里的 `recorded`＝那颗宿主自己的折叠视图键集（2026-10-20 分岔修的口径：只查入口文档链＝深层表里
  // 已录的前缀键看不见 ⇒ 用户手写的那条被顶掉）。
  const recorder = (list: Array<{ ctx: string; keys: string[] }>) => {
    const m = new Map(list.map((r) => [r.ctx, r.keys]));
    return (ctx: string, inst: string) => {
      const keys = m.get(ctx) || [];
      return keys.includes(`${ctx}::${inst}`) || keys.includes(inst);
    };
  };
  it('夹具逐案吐同一份计划（颗数与顺序都算：JS Map 的插入序就是落表序）', () => {
    expect(fx.complete.length, 'complete 族一颗都没有＝这格空跑').toBeGreaterThanOrEqual(5);
    for (const c of fx.complete) {
      expect(completePlan(c.docRel, c.hits, recorder(c.recorded)), c.name).toEqual(c.expected);
    }
  });
  it('「已录入」只看那颗宿主自己的链（入口档已录⛔ 替深层宿主挡掉一条）', () => {
    const plan = completePlan('top.djs', [{ ctx: 'sub/c.djs', name: 'u1', file: 'x.djs' }], recorder([{ ctx: 'top.djs', keys: ['u1'] }]));
    expect(plan, '深层宿主那条与入口档的裸键无关').toEqual([{ key: 'sub/c.djs::u1', value: 'x.djs' }]);
  });
});

describe('两颗纯函数的接缝（前缀键只许一种拼法）', () => {
  it('split/join 往返，且裸键与根目录链形状如实', () => {
    for (const k of ['inst', 'top.djs::inst', 'a/b/h.djs::inst']) {
      const [host, inst] = splitBindingKey(k);
      expect(joinBindingKey(host, inst), k).toBe(k);
    }
    expect(splitBindingKey('inst'), '裸键的宿主段＝空串（对整棵子树生效）').toEqual(['', 'inst']);
    expect(dirChain('a/b/x.djs')).toEqual(['a/b', 'a', '']);
    expect(dirChain('x.djs')).toEqual(['']);
  });
  it('relFrom ↔ resolveLayerValue 互逆（写时按层相对，读时按层折回＝同一把尺的两半）', () => {
    for (const [dir, rootRel] of [['alu_top', 'shared/mux.djs'], ['', 'parts/q.djs'], ['a/b/c', 'a/x.djs']] as const) {
      const layerValue = relFrom(dir, rootRel);
      expect(resolveLayerValue(dir, layerValue), `dir=${dir} value=${layerValue}`).toBe(rootRel);
    }
  });
});

/** hitShape 夹具的 `$repeat` 生成形展开（{ctx,name,file} 三键里 `{"$repeat":[字,数]}` ⇒ 字×数）——
 *  桌面 `protocol.rs expand_repeat` 的同颗镜像（两壳各写一遍＝长串生成都用同一颗夹具判）。 */
const expandRepeat = (v: unknown): unknown => {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return v;
  const o = { ...(v as Record<string, unknown>) };
  for (const f of ['ctx', 'name', 'file'] as const) {
    const rep = o[f];
    if (rep !== null && typeof rep === 'object' && !Array.isArray(rep) && '$repeat' in rep) {
      const pair = (rep as Record<string, unknown>)['$repeat'] as unknown[];
      if (typeof pair[0] === 'string' && typeof pair[1] === 'number') o[f] = (pair[0] as string).repeat(pair[1]);
    }
  }
  return o;
};

describe('H2（卷七十九）：hits 单颗形状闸 shapeHit/hitsShapeError（Rust 镜像＝protocol.rs shape_hit/hits_shape_error，吃同一张 hitShape 夹具）', () => {
  it('夹具逐案同判（拒案断 field+face，收案断归一后的三键）', () => {
    expect(fx.hitShape.length, 'hitShape 族一颗都没有＝这格空跑').toBeGreaterThanOrEqual(13);
    for (const c of fx.hitShape) {
      const raw = expandRepeat(c.hit);
      const r = shapeHit(raw);
      if (c.ok) {
        expect(r.ok, `案「${c.name}」该收却拒了`).toBe(true);
        if (r.ok && c.expected) expect(r.hit, `案「${c.name}」的归一三键`).toEqual(c.expected);
      } else {
        expect(r.ok, `案「${c.name}」该拒却收了`).toBe(false);
        if (!r.ok) {
          expect(r.reject.field, `案「${c.name}」的 field`).toBe(c.field);
          expect(r.reject.face, `案「${c.name}」的 face`).toBe(c.face);
        }
      }
    }
  });
  it('HIT_STRING_CAP＝512 码元（与 search.query 同数同单位——改数＝两壳四处（TS 帽/Rust 帽/夹具/文案）一起动，本格钉住常量本体）', () => {
    expect(HIT_STRING_CAP).toBe(512);
    expect(shapeHit({ ctx: 'a'.repeat(512), name: 'u1', file: 'x.djs' }).ok, '恰 512＝边界收').toBe(true);
    expect(shapeHit({ ctx: 'a'.repeat(513), name: 'u1', file: 'x.djs' }).ok, '513＝超帽拒').toBe(false);
    expect(shapeHit({ ctx: '电'.repeat(257), name: 'u1', file: 'x.djs' }).ok, 'CJK 257 颗＝按码元计（按字节计 771 会误拒）').toBe(true);
  });
  it('hitsShapeError：坏一颗＝整枪拒（第 N 颗点名）；全过＝null；relOk 只喂非空 ctx/file', () => {
    expect(hitsShapeError([{ ctx: '', name: 'u1', file: '' }], () => false), 'relOk ⛔ 看见空串（空＝本文档/跳过那条的合法语义）').toBeNull();
    expect(hitsShapeError([{ ctx: 'a.v', name: 'u1', file: '' }], () => false), 'file 空＝⛔ 喂 relOk').toContain('不是工程内相对名');
    expect(hitsShapeError([null, { ctx: '', name: 'u1', file: '' }], () => true), '第 1 颗坏＝点名第 1 颗（⛔ 顺序漂移）').toContain('第 1 颗');
    expect(hitsShapeError([{ ctx: '', name: 'u1', file: '' }, { ctx: 42, name: 'u', file: '' }], () => true)).toContain('第 2 颗');
  });
});

describe('C1（卷八十）：大小写撞键判据 findCaseClashes（Rust 镜像＝protocol.rs find_case_clashes，吃同一张 caseClash 夹具）', () => {
  const cases = (fx as unknown as { caseClash: Array<{ name: string; before: Map_; after: Map_; expect: Array<[string, string]> }> }).caseClash;
  it('夹具逐案吐同一对表（颗数⩾4＝防尺空跑）', () => {
    expect(cases.length).toBeGreaterThanOrEqual(4);
    for (const c of cases) expect(findCaseClashes(c.before, c.after), c.name).toEqual(c.expect);
  });
});

describe('M1（卷八十）：顶层键序主人 tableTextKeyOrder（Rust 镜像＝protocol.rs table_text_key_order，吃同一张 tableOrder 夹具）', () => {
  const cases = (fx as unknown as { tableOrder: Array<{ name: string; keys: string[]; expect: string[] }> }).tableOrder;
  it('夹具逐案吐同一列序（颗数⩾4＝防尺空跑）', () => {
    expect(cases.length).toBeGreaterThanOrEqual(4);
    for (const c of cases) expect(tableTextKeyOrder(c.keys), c.name).toEqual(c.expect);
  });
});
