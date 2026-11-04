// §2.3 第一梯队 15/15 的判据层单元档：`shared/graphReadFixtures.json` 由 vitest（这一颗）与
// `cargo test`（`src-tauri/src/protocol.rs` 的 graph_read_fixture_parity 臂）**各吃一遍**——
// graph.read 内核（`shared/graphModel.ts`）与它的 Rust 镜像从此有同一把尺（parseLiteFixtures 同法先例）。
// 黄金 .djs 住 tests/golden/graph-read/；期望值由 TS 正本现跑生成＝钉现行语义（含 expand 三档/include/帽）。
// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { graphReadReply } from '../../shared/graphModel';

const ROOT = join(__dirname, '..', '..');
const GOLDEN = join(ROOT, 'tests', 'golden', 'graph-read');
const fx = JSON.parse(readFileSync(join(ROOT, 'shared', 'graphReadFixtures.json'), 'utf8')) as {
  why: string; cases: Array<{ name: string; file: string; args: Record<string, unknown>; expect: Record<string, unknown> }>;
};

describe('graphModel 成对判据（cargo 那臂吃同一份 shared/graphReadFixtures.json＋tests/golden/graph-read/*.djs）', () => {
  it('夹具逐案：黄金档 × args → 回包逐字节等值（7 案缺一＝那格空跑）', () => {
    expect(fx.cases.length, '夹具一颗都没有＝下面那格空跑').toBeGreaterThanOrEqual(7);
    for (const c of fx.cases) {
      const text = readFileSync(join(GOLDEN, c.file), 'utf8');
      const got = graphReadReply(c.file, Buffer.byteLength(text, 'utf8'), text, c.args);
      expect(got, c.name).toEqual(c.expect);
    }
  });
});
