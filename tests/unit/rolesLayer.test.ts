// 台账移交⑨ 判据层的单元档：`shared/rolesLayerFixtures.json` 由 vitest 与 `cargo test` **各吃一遍**，
// 两边吐出同一张表才算"两壳一致"（roles 段的格式与随迁归契约层统一＝shared/rolesLayer.ts 一颗主人，
// 桌面 protocol.rs 是它的逐字镜像，⛔ 两壳各自维护一份规则）。
// 判比对＝排序后的键值集合：JS 对象保插入序、Rust 侧怎么存由实现定，键序⛔ 是判据（夹具头注同句）。
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { rolesRekey, rolesRemove, rolesMoveAcross } from '../../shared/rolesLayer';

type Meta = Record<string, unknown>;
interface Case {
  case: string;
  op: 'rekey' | 'remove' | 'moveAcross';
  meta: Meta;
  toMeta?: Meta;
  baseFrom?: string;
  baseTo?: string;
  base?: string;
  expectChanged: boolean;
  expectMeta: Meta;
  expectToMeta?: Meta;
}

const fx = JSON.parse(readFileSync(join(__dirname, '..', '..', 'shared', 'rolesLayerFixtures.json'), 'utf8')) as { cases: Case[] };

/** 键序无关的深比：对象按键排序后逐键比（值只到标量/一层嵌套——夹具形状内）。 */
const sortDeep = (v: unknown): unknown => {
  if (Array.isArray(v)) return v.map(sortDeep);
  if (v && typeof v === 'object') {
    return Object.fromEntries(Object.entries(v as Meta).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, sortDeep(x)]));
  }
  return v;
};

describe('roles 段随迁判据（契约正本 shared/rolesLayer.ts；桌面镜像同吃这份夹具）', () => {
  it('夹具逐案吐同一张表（含 no-op 一颗不动）', () => {
    expect(fx.cases.length, '夹具一颗都没有＝这格空跑').toBeGreaterThanOrEqual(8);
    for (const c of fx.cases) {
      const meta = JSON.parse(JSON.stringify(c.meta)) as Meta;
      const toMeta = JSON.parse(JSON.stringify(c.toMeta ?? null)) as Meta | null;
      let changed: boolean;
      if (c.op === 'rekey') changed = rolesRekey(meta, c.baseFrom!, c.baseTo!);
      else if (c.op === 'remove') changed = rolesRemove(meta, c.base!);
      else changed = rolesMoveAcross(meta, toMeta!, c.baseFrom!, c.baseTo!);
      expect(changed, `${c.case}：返回位`).toBe(c.expectChanged);
      expect(sortDeep(meta), c.case).toEqual(sortDeep(c.expectMeta));
      if (c.expectToMeta !== undefined) expect(sortDeep(toMeta), `${c.case}（目的侧）`).toEqual(sortDeep(c.expectToMeta));
    }
  });
});
