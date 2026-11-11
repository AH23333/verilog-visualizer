// R199／#116：`verilogViz.*` 折叠主人 `shared/hostConfig.ts` 的两半颗尺（第一半颗在这里）。
//
// 缺陷形状：桌面壳的 `getConfig` 交回的是一颗**写死的 json! 字面量**（`src-tauri/src/protocol.rs::get_config`），
// 于是独立桌面上那 14 颗开关既改不动、也说不出来——屏幕上照样画一套，只是永远是同一份默认值＝假权威。
// 现在两壳共用一份折叠规则，规则本身由 `shared/hostConfigFixtures.json` 成对判：
//   ① 这里（vitest）吃 `foldVVSettings`；② Rust 那半颗（`protocol.rs` 的 `host_config_matches_shared_fixtures`）吃同一张表。
// 还有一半颗容易漏：**表本体自己也会漂**——`extension/package.json` 的 `contributes.configuration` 才是
// 用户在设置界面看到的那份说明书（类型／名单／上下限／默认值）。③ 把这两份逐颗对，改一处不改另一处当场红。
// @vitest-environment node
import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { foldVVSettings, vvDefaults, VV_SPECS, VV_WRITE_ONLY } from '../../shared/hostConfig';

const ROOT = path.resolve(__dirname, '..', '..');
const fx = JSON.parse(fs.readFileSync(path.join(ROOT, 'shared/hostConfigFixtures.json'), 'utf8'));
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'extension/package.json'), 'utf8'));
const props: Record<string, any> = manifest.contributes.configuration.properties;

/** 从折叠结果里按 `compile.topModule` 这种相对名取值。 */
function pick(cfg: any, key: string): unknown {
  return key.split('.').reduce((o: any, p) => (o == null ? undefined : o[p]), cfg);
}

describe('① 折叠规则两壳同一张表（shared/hostConfigFixtures.json）', () => {
  const cases = fx.cases as Array<{ name: string; raw: Record<string, unknown>; expect: Record<string, unknown>; ignored: Array<{ key: string; why: string }> }>;
  expect(cases.length, '夹具档空了＝尺聋').toBeGreaterThanOrEqual(15);

  for (const c of cases) {
    it(c.name, () => {
      const got = foldVVSettings(c.raw);
      for (const [key, want] of Object.entries(c.expect)) {
        const have = pick(got.cfg, key);
        if (want === null) expect(have, `${key} 应「没说」（undefined）`).toBeUndefined();
        else expect(have, key).toEqual(want);
      }
      expect(got.ignored, `${c.name} 的忽略名单`).toEqual(c.ignored);
    });
  }

  it('全默认那一格真的钉住了 17 颗（颗数少一颗＝有人往表里加键而没补夹具）', () => {
    const first = (fx.cases as any[])[0];
    expect(Object.keys(first.expect).length, '默认档钉住的键数').toBe(VV_SPECS.length);
    expect(VV_SPECS.length, '表本体颗数').toBe(17); // R252/#177：15＋agent.allowShell；CO-H1：16＋compile.timeoutMs
    expect(Object.keys(foldVVSettings({})).sort(), '交回的是 cfg＋ignored 两颗').toEqual(['cfg', 'ignored']);
    expect(JSON.stringify(vvDefaults()), 'vvDefaults() 与 foldVVSettings({}) 交回同一份默认档').toBe(JSON.stringify(foldVVSettings({}).cfg));
  });

  it('忽略名单按 key 排序（两壳交回同一串顺序，Rust 那半颗照此排）', () => {
    const got = foldVVSettings({ 'sandbox.gridSize': 100, 'compile.noOpt': 'yes', 'bindings.policy': 'loose' });
    expect(got.ignored.map((i) => i.key)).toEqual(['bindings.policy', 'compile.noOpt', 'sandbox.gridSize']);
  });
});

describe('② 表本体 == `extension/package.json` 那份说明书（改一处不改另一处当场红）', () => {
  const PREFIX = 'verilogViz.';

  it('表里每颗键都在 contributes.configuration 里在册', () => {
    const ghost = VV_SPECS.map((s) => s.key).filter((k) => !props[PREFIX + k]);
    expect(ghost, `折叠表点了说明书上没有的键：${ghost.join(', ')}`).toEqual([]);
  });

  it('类型／名单／上下限／默认值逐颗相等（颗数⛔ 写进名字）', () => {
    const bad: string[] = [];
    for (const s of VV_SPECS) {
      const p = props[PREFIX + s.key];
      if (!p) { bad.push(`${s.key}⛔ 在册`); continue; }
      const wantType = s.type === 'number' ? 'number' : s.type;
      if (p.type !== wantType) bad.push(`${s.key}·type 表=${s.type} 说明书=${p.type}`);
      if (JSON.stringify(p.default) !== JSON.stringify(s.blankMeansUnset ? '' : s.def))
        bad.push(`${s.key}·default 表=${JSON.stringify(s.def)} 说明书=${JSON.stringify(p.default)}`);
      if (p.enum && !s.enumOf) bad.push(`${s.key} 说明书有 enum 而表里没钉`);
      if (s.enumOf && !p.enum) bad.push(`${s.key} 表里有名单而说明书没写`);
      if (s.enumOf && p.enum && JSON.stringify([...s.enumOf]) !== JSON.stringify(p.enum))
        bad.push(`${s.key}·enum 表=${JSON.stringify(s.enumOf)} 说明书=${JSON.stringify(p.enum)}`);
      if ((p.minimum ?? null) !== (s.min ?? null)) bad.push(`${s.key}·min 表=${s.min} 说明书=${p.minimum}`);
      if ((p.maximum ?? null) !== (s.max ?? null)) bad.push(`${s.key}·max 表=${s.max} 说明书=${p.maximum}`);
    }
    expect(bad, '折叠表与设置说明书不同文：\n' + bad.join('\n')).toEqual([]);
    expect(VV_SPECS.filter((s) => s.enumOf || s.min !== undefined).length, '钉了名单/上下限的那几颗⛔ 是零').toBeGreaterThanOrEqual(4);
  });

  it('说明书里⛔ 经这张表的键各有下落（多一颗没下落＝有新键没接）', () => {
    const covered = new Set(VV_SPECS.map((s) => PREFIX + s.key));
    const left = Object.keys(props).filter((k) => !covered.has(k)).sort();
    expect(left, '说明书里有新键没进折叠表').toEqual(['verilogViz.language', 'verilogViz.mcp.allowOutsideProject']);
    // 下落逐颗给凭据（⛔ 只列名单——名册外的键必须说得出"谁读它"）：
    // · `language`＝写面名册（updateConfig 收它、回包住 `languageRaw`）；
    // · `mcp.allowOutsideProject`＝扩展壳自家直读的 MCP 围栏键（三档 ask/auto/full，缺省 ask＝每次询问；⛔ 归画布折叠值管）。
    expect(VV_WRITE_ONLY.map((s) => PREFIX + s.key), 'language 的写面下落（VV_WRITE_ONLY）').toContain('verilogViz.language');
    const registrySrc = fs.readFileSync(path.join(ROOT, 'extension/src/toolRegistry.ts'), 'utf8');
    // ⚠ 钉"这颗键被 `.get(…)` 现读在判定唯一入口里"那一形，⛔ 钉泛型参数：旧字面量 `get<boolean>(…)` 是
    //   布尔开关时代的抄件，2026-11-04「逃生舱三档」用户拍板后读者换成 `get<unknown>`（旧 `true`→full、
    //   `false`／脏值→ask 的迁移要吃三种型）——字面量从此看不见真读者＝假红。
    //   突变自证：删掉 `outsidePermNow` 里那颗 `.get(` 读点、或把它挪去启动时快照（函数体外），本格立刻红。
    expect(registrySrc, 'allowOutsideProject 的读者下落（每枪现读这颗，⛔ 启动旧快照）')
      .toMatch(/function outsidePermNow[\s\S]{0,200}?\.get<\w+>\(\s*'mcp\.allowOutsideProject'/);
    expect(covered.has('verilogViz.mcp.allowOutsideProject'), 'MCP 围栏键混进折叠表（画布⛔ 该读它）').toBe(false);
  });
});
