// R167b 判据层的单元档：`shared/bindingsFixtures.json` 由 vitest 与 `cargo test` **各吃一遍**，
// 两边吐出同一张表才算"两壳一致"（§4#19 的坏形状就是这句写在文档里而⛔ 问过任何一把尺）。
// TS 这半颗另有价值：`sandboxFiles.setDocBindings`/`bindingsForFile` 现在只是薄壳，
// 判据住在这里 ⇒ 磁盘与 vscode API 都⛔ 出场，一次放置的语义能在 0.1 秒里判掉。
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  docLayerWrite, layerFold, normalizePartName, splitBindingKey, joinBindingKey, dirChain, resolveLayerValue, relFrom,
} from '../../shared/bindingsLayer';

type Map_ = Record<string, string>;
interface Fixture {
  normalize: Array<{ in: string, out: string }>;
  write: Array<{ name: string, docRel: string, existing: Map_, incoming: Map_, expected: Map_ }>;
  fold: Array<{ name: string, dir: string, seed: Map_, layer: Map_, expected: Map_ }>;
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
