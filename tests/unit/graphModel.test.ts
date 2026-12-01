// §2.3 第一梯队 15/15 的判据层单元档：`shared/graphReadFixtures.json` 由 vitest（这一颗）与
// `cargo test`（`src-tauri/src/protocol.rs` 的 graph_read_fixture_parity 臂）**各吃一遍**——
// graph.read 内核（`shared/graphModel.ts`）与它的 Rust 镜像从此有同一把尺（parseLiteFixtures 同法先例）。
// 黄金 .djs 住 tests/golden/graph-read/；期望值由 TS 正本现跑生成＝钉现行语义（含 expand 三档/include/帽）。
// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { graphReadReply, staticPorts, GRAPH_PORT_ROWS_CAP } from '../../shared/graphModel';
import type { DjsCellLike } from '../../shared/graphModel';

const ROOT = join(__dirname, '..', '..');
const GOLDEN = join(ROOT, 'tests', 'golden', 'graph-read');
const fx = JSON.parse(readFileSync(join(ROOT, 'shared', 'graphReadFixtures.json'), 'utf8')) as {
  why: string; cases: Array<{ name: string; file: string; args: Record<string, unknown>; expect: Record<string, unknown> }>;
};
const shaOf = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

describe('graphModel 成对判据（cargo 那臂吃同一份 shared/graphReadFixtures.json＋tests/golden/graph-read/*.djs）', () => {
  it('夹具逐案：黄金档 × args → 回包逐字节等值（7 案缺一＝那格空跑）', () => {
    expect(fx.cases.length, '夹具一颗都没有＝下面那格空跑').toBeGreaterThanOrEqual(7);
    for (const c of fx.cases) {
      const text = readFileSync(join(GOLDEN, c.file), 'utf8');
      const got = graphReadReply(c.file, Buffer.byteLength(text, 'utf8'), text, { ...c.args, sha256: shaOf(text) });
      expect(got, c.name).toEqual(c.expect);
    }
  });

  it('basis.sha256 跟源文件字节走：同一图只改空白也会换指纹', () => {
    const text = readFileSync(join(GOLDEN, 'half_adder.djs'), 'utf8');
    const changed = `${text}\n`;
    const before = graphReadReply('half_adder.djs', Buffer.byteLength(text, 'utf8'), text, { sha256: shaOf(text) });
    const after = graphReadReply('half_adder.djs', Buffer.byteLength(changed, 'utf8'), changed, { sha256: shaOf(changed) });
    expect((before.basis as { sha256: string }).sha256).toBe(shaOf(text));
    expect((after.basis as { sha256: string }).sha256).toBe(shaOf(changed));
    expect((after.basis as { sha256: string }).sha256).not.toBe((before.basis as { sha256: string }).sha256);
  });
});

// C5（R517）：端口表行数帽——n 元门扇入与 Mux 行数的**建造期**上限。原先自认「回包 64KB 帽
// 负责带 flag 截断」是假的：那顶帽在端口表建成之后才量，垃圾档（inputs=1e9、sel=63）在建造期
// 就烧穿。帽只咬垃圾档（真实 Mux sel ≤12、门扇入远小于 4096）；两翼同值
// （protocol.rs `graph_static_ports_rows_cap` 吃同一组断言）。
describe('C5：staticPorts 行数帽（建造期 4096——护在端口表建成之前）', () => {
  it('帽值在册：GRAPH_PORT_ROWS_CAP=4096（两翼同值——Rust 侧同名常量）', () => {
    expect(GRAPH_PORT_ROWS_CAP).toBe(4096);
  });

  it('垃圾档吃帽：And inputs=1e9 ⇒ in1..in4096＋out；Mux sel=63 ⇒ 2^63 行落帽 4096；Mux1Hot sel=1e9 ⇒ 同帽', () => {
    const and = staticPorts({ type: 'And', inputs: 1e9 } as DjsCellLike)!;
    expect(and.length, '扇入吃帽后端口数＝帽+1（out 在外）').toBe(GRAPH_PORT_ROWS_CAP + 1);
    expect(and[0]).toEqual({ name: 'in1', dir: 'in', bits: 1 });
    const mux = staticPorts({ type: 'Mux', bits: { sel: 63, in: 1 } } as DjsCellLike)!;
    expect(mux.filter((p) => p.name.startsWith('in')).length, 'sel=63 的 2^63 行吃帽（原建造期烧穿/OOM）').toBe(GRAPH_PORT_ROWS_CAP);
    const hot = staticPorts({ type: 'Mux1Hot', bits: { sel: 1e9, in: 1 } } as DjsCellLike)!;
    expect(hot.filter((p) => p.name.startsWith('in')).length, 'Mux1Hot 的 sel+1 同吃帽').toBe(GRAPH_PORT_ROWS_CAP);
  });

  it('合法电路零影响：And inputs=4 ⇒ 5 口；Mux sel=2 ⇒ sel+out+in0..in3＝6 口；Mux 缺省 sel=1 ⇒ 4 口', () => {
    expect(staticPorts({ type: 'And', inputs: 4 } as DjsCellLike)!.length).toBe(5);
    expect(staticPorts({ type: 'Mux', bits: { sel: 2, in: 1 } } as DjsCellLike)!.length).toBe(6);
    expect(staticPorts({ type: 'Mux' } as DjsCellLike)!.length).toBe(4);
  });
});
