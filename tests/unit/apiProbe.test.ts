/**
 * R200／#146：闸前预演那颗判据的**扩展壳**读者（桌面那侧的同名读者＝`gates.rs::probe_matches_shared_fixtures`）。
 * 两边吃 `shared/apiProbeFixtures.json` 同一张表——两壳对同一个输入交出两种"为什么被拦"，
 * 就是本项目登记最多那一族（预演⛔ 能当证据）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gateProbe, surfaceGlobalOpen } from '../../shared/apiProbe';

const FIX = JSON.parse(readFileSync(join(__dirname, '..', '..', 'shared', 'apiProbeFixtures.json'), 'utf8')) as {
  cases: Array<{
    name: string; surfacesGlobal: Record<string, boolean>; id: string;
    caller: { subject: string; surface: string; interactive?: boolean };
    shell: { registered: boolean; required: string[]; properties?: Record<string, { type?: string | string[] }> | null };
    ct: { surfaces: string[]; requiresApproval?: boolean } | null;
    granted: boolean; args?: Record<string, unknown>;
    expect: Record<string, unknown> & { verdict: string; blockersCount: number; blockerHas?: string[] };
  }>;
};

describe('闸前预演（shared/apiProbe）＝两壳成对判的扩展壳一侧（R200／#146）', () => {
  it('夹具抽得出案（切片或档名坏了必须先红，⛔ 让"一颗没抽到"过关）', () => {
    expect(FIX.cases.length, `现读 ${FIX.cases.length} 案＝0 颗即尺瞎`).toBeGreaterThanOrEqual(8);
  });

  for (const c of FIX.cases) {
    it(c.name, () => {
      const r = gateProbe(c.surfacesGlobal, {
        id: c.id, caller: c.caller, shell: c.shell, contractTool: c.ct, granted: c.granted, args: c.args ?? null,
      });
      const e = c.expect;
      expect(r.verdict, `${c.name}・verdict`).toBe(e.verdict);
      expect(r.blockers.length, `${c.name}・blockers 颗数（多颗同时坏要逐颗点名）`).toBe(e.blockersCount);
      for (const [k, want] of Object.entries(e)) {
        if (k === 'verdict' || k === 'blockersCount' || k === 'blockerHas') continue;
        expect(r[k as keyof typeof r], `${c.name}・${k}（⛔ 把两半分不开：总闸 vs 这颗的 surfaces）`).toEqual(want);
      }
      for (const needle of e.blockerHas ?? []) {
        expect(r.blockers.join('\n'), `${c.name}・句子里要点名「${needle}」`).toContain(needle);
      }
    });
  }

  it('总开关那颗谓词自己也要咬得动：⛔ 在册的线名＝按"开"处理（关⛔ 等于关，⛔ 猜）', () => {
    expect(surfaceGlobalOpen({ mcp: false }, 'mcp'), '显式 false＝关').toBe(false);
    expect(surfaceGlobalOpen({ mcp: true }, 'doc'), '词表里没写那颗＝⛔ 等于关（默认开）').toBe(true);
    expect(surfaceGlobalOpen(undefined, 'mcp'), '契约⛔ 带总开关＝默认全开').toBe(true);
  });
});
