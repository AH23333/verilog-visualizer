// R210／#137 另半颗：拒单码→verdict 折叠的**成对判据**（TS 这一侧）。
// 这颗尺吃 `shared/apiVerdictsFixtures.json`（与 cargo 的 `verdicts_match_shared_fixtures` 同一张表，
// 各红一头）。由来＝§8AC 登记的余项「共享 hint/verdict 主人与成对夹具仍归 #137」：R200 束1 就地补了
// 桌面那张表之后，两壳仍各揣一份真源、靠 cargo 读 TS 源文对账（单向、脆）。本批把 verdict 收成
// 一份主人（`shared/apiVerdicts.ts`），fail() 的 verdict 从此是码的纯函数——⛔ 再当调用点第二颗实参。
// hint 的家照 #119／束2 已裁的分工（扩展每闸具体句＋桌面下限表），⛔ 在这里压成一层。
// @vitest-environment node
import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { verdictFor, CODE_VERDICTS } from '../../shared/apiVerdicts';

const ROOT = path.resolve(__dirname, '..', '..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const FIXTURES = JSON.parse(read('shared/apiVerdictsFixtures.json')) as {
  cases: { name: string; code: string; verdict: string; hintRequired: boolean }[];
};

describe('R210／#137：code→verdict 一份主人，两壳同吃一张夹具', () => {
  it('夹具逐案过主人（含未知码回落臂——新码没进表＝先落 error 再补表）', () => {
    expect(FIXTURES.cases.length, '夹具案数下限（11 正案＋1 回落臂）').toBeGreaterThanOrEqual(12);
    const seen = new Set<string>();
    for (const c of FIXTURES.cases) {
      expect(verdictFor(c.code), `${c.name}：verdictFor(${c.code})`).toBe(c.verdict);
      seen.add(c.code);
    }
    // 夹具覆盖主人全表：主人多一颗没进夹具的码＝那颗码两壳再没有成对判据。
    const uncovered = Object.keys(CODE_VERDICTS).filter((k) => !seen.has(k));
    expect(uncovered, `主人表里有码没进夹具：${uncovered.join('/')}（成对判据漏了一角）`).toEqual([]);
  });

  it('主人交的每一格都在七值名册里（apiAudit.ts 是词表正本——单方面造新词＝账上多出一格没人认得）', () => {
    const audit = read('extension/src/apiAudit.ts');
    const roster = /AUDIT_VERDICTS = \[([^\]]*)\]/.exec(audit)?.[1] ?? '';
    expect(roster, '⛔ 从 apiAudit.ts 抽到 AUDIT_VERDICTS 那颗名册').not.toBe('');
    for (const v of Object.values(CODE_VERDICTS)) {
      expect(roster, `verdict「${v}」⛔ 在七值名册里`).toContain(`'${v}'`);
    }
  });

  it('fail() 的 verdict 是码的纯函数：扩展接线锚在场＋调用点⛔ 再带 verdict 字面量（#137 复发哨兵）', () => {
    const registry = read('extension/src/toolRegistry.ts');
    expect(registry, 'fail() 要从主人折 verdict（接线锚）').toContain('const verdict = verdictFor(code)');
    expect(registry, '主人 import 锚').toContain(`from '../../shared/apiVerdicts'`);
    // 反面哨兵：调用点又写出 fail('CODE', 'verdict', …) 两颗字面量＝第二真源回来了（#137 那副脸）。
    expect(registry, '调用点又带 verdict 字面量＝表与调用点两头各说各的（#137 复发）')
      .not.toMatch(/fail\('[A-Z_]+',\s*'(?:not-registered|surface-denied|not-granted|denied|error)'/);
    // fail 现场每颗码都得在主人表里（未知码回落是兜底，⛔ 是常态）。
    for (const m of registry.matchAll(/fail\('([A-Z_]+)'/g)) {
      expect(CODE_VERDICTS, `fail 现场的 ${m[1]} 得在主人表里（新码＝同批进表＋夹具）`).toHaveProperty(m[1]);
    }
  });

  it('桌面镜像锚：verdict_for 在场、NOT_APPROVED 仍折 denied、用户面那条线仍问表（⛔ 折回字面量）', () => {
    const gates = read('src-tauri/src/gates.rs');
    expect(gates, '桌面那张表没了＝镜像断线').toContain('pub fn verdict_for');
    expect(gates, '人摇头那格专指 denied（反面哨兵）').toContain('"NOT_APPROVED" => "denied"');
    // R331：夹具名在 doc 注释里也出现＝替 include_str 本体答到——改钉「吃档形」那一行。
    expect(gates, '夹具文件得进桌面镜像的射程（cargo 夹具臂吃它）').toContain('include_str!("../../shared/apiVerdictsFixtures.json")');
    const rpc = read('src-tauri/src/protocol.rs');
    expect(rpc, '桌面用户面那条线又不问闸返的码了——把 verdict 折回字面量＝#137 复发')
      .toContain('crate::gates::verdict_for(&err_code(&e).unwrap_or("BAD_ARGS"))');
    expect(rpc, '闸②③的下落被折成一支笔（denied 专指人摇头）')
      .not.toContain('("denied", failure_envelope');
  });
});
