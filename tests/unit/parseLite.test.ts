// W3／R407 判据层的单元档：`shared/parseLiteFixtures.json` 由 vitest（这一颗）与 `cargo test`
// （`src-tauri/src/protocol.rs` 的 parse_lite_fixture_parity 臂）**各吃一遍**——
// verilogParseLite 的 Rust 镜像（`bindings.materialize` 的 .v 支闭包要吃它）从此有同一把尺，
// 改一边不改另一边，两头各红一头（bindingsFixtures／scanFixtures 同法）。
// TS 这半颗顺带钉住正本自身：正则语义（含两条如实钉住的盲区）以夹具为准，⛔ 以读正则的心算为准。
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseVerilogModules, parseVerilogInstances } from '../../shared/verilogParseLite';

interface Case { name: string; source: string; modules: string[]; instances: string[] }
interface Fixture { why: string; cases: Case[] }

const FIXTURE_PATH = join(__dirname, '..', '..', 'shared', 'parseLiteFixtures.json');
const fx = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as Fixture;

describe('verilogParseLite 成对判据（cargo 那臂吃同一份 shared/parseLiteFixtures.json）', () => {
  it('夹具逐案：modules/instances 两栏都对（14 案缺一＝那格空跑）', () => {
    expect(fx.cases.length, '夹具一颗都没有＝下面那格空跑').toBeGreaterThanOrEqual(14);
    for (const c of fx.cases) {
      expect(parseVerilogModules(c.source), `${c.name} · modules`).toEqual(c.modules);
      expect(parseVerilogInstances(c.source), `${c.name} · instances`).toEqual(c.instances);
    }
  });
});
