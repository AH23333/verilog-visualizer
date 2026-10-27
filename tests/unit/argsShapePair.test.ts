import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { digestOf } from '../../extension/src/apiAudit';

/**
 * R221／#131 后半：两壳 `argsDigest` 的**成对判**（正本＝`shared/argsShapeFixtures.json`）。
 *
 * 分岔是**有意**的、同源是**必须**的：形状串的字面写法两壳各自（正本 `src-tauri/src/audit.rs:66`
 * 那句「串形不钉」），但三件事⛔ 各说各话——① 键名与顺序、② 一颗字符串的**字节数**
 * （R221 之前扩展壳数 UTF-16 单位却标 `B`＝自述⛔ 是它说的那件东西，`电源.v` 一挡两壳那颗数就岔开）、
 * ③ 底线：原值⛔ 落进账。桌面那一半由 cargo `digest_of_matches_shared_fixtures` 吃同一份夹具。
 */
const fx = JSON.parse(readFileSync('shared/argsShapeFixtures.json', 'utf8')) as {
  cases: Array<{ case: string; args: Record<string, unknown>; keys: string[]; forbid: string[]; expect: { ts: string; rust: string } }>;
};

describe('R221／#131：argsDigest 成对判（同一份夹具喂两壳）', () => {
  it('①夹具本身⛔ 空转：至少四档、每档都有 `expect` 里的 `ts` 那一格与 `forbid`', () => {
    expect(fx.cases.length).toBeGreaterThanOrEqual(4);
    for (const c of fx.cases) {
      expect(c.expect.ts.length).toBeGreaterThan(3);
      expect(c.expect.rust.length).toBeGreaterThan(3);
      expect(c.forbid.length, `${c.case}：⛔ 值清单空＝底线那颗断言恒真`).toBeGreaterThan(0);
    }
  });

  it('②扩展壳侧：形状串、键序、⛔ 值三件都照夹具', () => {
    for (const c of fx.cases) {
      const d = digestOf(c.args);
      expect(d, `${c.case}：形状串对不上 → ${d}`).toContain(c.expect.ts);
      for (const f of c.forbid) expect(d, `${c.case}：原值「${f}」进了账 → ${d}`).not.toContain(f);
      const keysInOrder = d.split('|')[0].split(',').map((p) => p.split(':')[0]);
      expect(keysInOrder, `${c.case}：键名/顺序与夹具不符`).toEqual([...c.keys].sort());
    }
  });

  it('③那颗字节单位不是巧合：中文与 emoji 两档各自数到 UTF-8 字节（18B／8B／4B）', () => {
    expect(digestOf({ p: 'examples/alu_top.v' })).toContain('string(18B)');
    expect(digestOf({ p: '电源.v' })).toContain('string(8B)');   // ⚠ JS `.length` 会数成 4
    expect(digestOf({ p: '🔌' })).toContain('string(4B)');       // ⚠ `.length` 会数成 2
    expect(digestOf({ p: '' })).toContain('string(0B)');         // 空串照实 0B（⛔ 当「没说」抹掉）
  });

  it('④桌面那一半⛔ 掉队：Rust 侧确实吃同一份夹具（消费者在场的静态锚）', () => {
    const rust = readFileSync('src-tauri/src/audit.rs', 'utf8');
    expect(rust, 'Rust 侧不再读 argsShapeFixtures.json＝成对判只剩一半').toContain('argsShapeFixtures.json');
    expect(rust).toContain('digest_of_matches_shared_fixtures');
  });
});
