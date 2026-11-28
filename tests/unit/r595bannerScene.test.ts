// @vitest-environment node
/**
 * R595／#35「剧本夹具族」的行为钉。正本＝`tests/_bannerScene.cjs`。
 *
 * R593（`offsetCenterBanners.test.ts`）钉的是八颗横幅的**源码字面**（改没改形）——它证不了
 * 「每一颗在真窗里出得出现场」：夹具不存在＝字面全绿、现场一颗量不到（本批立项的由头）。
 * 这个文件把「夹具形状 → 触发行为」的账在 CI 里现算：红蓝两桶、互嵌环链、策略拒开关、
 * 建图时长窗、坏源码必败形、legacy 旧档形。**真窗像素不写死在这里**——那是台账历史节
 * （`docs/CHANGELOG.md` R595 段）的账，⛔ 把「没量到」改抄成「量到了」正是本尺要防的反面。
 *
 * 反向自证（⛔ 闸空转）：同夹具交表 ⇒ 蓝桶归零；无环节源 ⇒ 链 null。
 */
import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

const req = createRequire(import.meta.url);
const scene = req('../_bannerScene.cjs') as {
  FILES: Record<string, string>;
  BIG_DEVS: number;
  LEGACY_KEY: string;
  LEGACY_SEED: string;
  LEGACY_TOMBSTONES: string[];
  API_CLOSED: string;
  API_OPEN: string;
  writeScene: (root: string, opts?: { api?: string }) => string[];
};

const cellsOf = (name: string): Array<{ type: string; celltype?: string }> =>
  JSON.parse(scene.FILES[name]).cells;
/** SandboxCanvas 审计臂的入料形状＝paper cell 的 {type, celltype} 投影。 */
const asPaper = (name: string) => cellsOf(name).map((c) => ({ type: c.type, celltype: c.celltype }));

/** 台架盘上的全部 .djs 夹具 → makePartSource 同形的伪 SandboxFile（role 缺省 part）。 */
const scenePartFiles = () =>
  Object.entries(scene.FILES)
    .filter(([n]) => n.endsWith('.djs'))
    .map(([n, text]) => ({ id: n, name: n, graphJson: text, updatedAt: 0, role: 'part' as const }));

async function gateSystemClean() {
  const g = await import('../../src/lib/gateSystem');
  g.setBindingPolicy(null);
  g.setActivePartBindings(null);
  g.setActiveCtxDoc('');
  g.setPartFileSource(null);
  return g;
}

describe('R595 A) 现场可达的行为账（audit 幕・cycle 幕）', () => {
  it('r595_audit.djs：r595leaf 靠同名兜底未录表＝蓝桶（file 有名）；r595_ghost 查无部件＝红桶（file 空串）', async () => {
    const g = await gateSystemClean();
    g.setPartFileSource(() => scenePartFiles());
    g.setActivePartBindings({});
    g.setActiveCtxDoc('r595_audit.djs');
    const hits = g.getBindingAudit(asPaper('r595_audit.djs'), {});
    expect(hits.map((h: { ctx: string; name: string; file: string }) => [h.name, h.file])).toEqual([
      ['r595leaf', 'r595leaf.djs'],
      ['r595_ghost', ''],
    ]);
    expect(hits.every((h: { ctx: string }) => h.ctx === 'r595_audit.djs')).toBe(true);
    g.setPartFileSource(null); g.setActivePartBindings(null); g.setActiveCtxDoc('');
  });

  it('环幕 a→x→y→x：findPartCycle 交回完整环链（cycle-warn 横幅的字料）；回边指 active 的裸键两档环＝真宿主解不开（R595 B2），纯函数层才解得', async () => {
    const g = await gateSystemClean();
    g.setPartFileSource(() => scenePartFiles());
    g.setActivePartBindings({});
    g.setActiveCtxDoc('r595_cyc_a.djs');
    expect(g.findPartCycle('r595_cyc_x')).toEqual(['r595_cyc_x', 'r595_cyc_y', 'r595_cyc_x']);
    g.setPartFileSource(null); g.setActivePartBindings(null); g.setActiveCtxDoc('');
  });

  it('反向自证①：leaf 实例裸键录入 ⇒ 蓝桶归零（⛔ 把「查不到」当「修好了」的镜像面）', async () => {
    const g = await gateSystemClean();
    g.setPartFileSource(() => scenePartFiles());
    g.setActivePartBindings({});
    g.setActiveCtxDoc('r595_audit.djs');
    const leafOnly = [{ type: 'Subcircuit', celltype: 'r595leaf' }];
    expect(g.getBindingAudit(leafOnly, {}).map((h: { name: string }) => h.name)).toEqual(['r595leaf']);
    expect(g.getBindingAudit(leafOnly, { r595leaf: 'r595leaf.djs' })).toEqual([]);
    g.setPartFileSource(null); g.setActivePartBindings(null); g.setActiveCtxDoc('');
  });

  it('反向自证②：leaf 部件源无环可找＝null；无 parts 源＝ghost 也不炸（空 cells 入料）', async () => {
    const g = await gateSystemClean();
    g.setPartFileSource(() => scenePartFiles());
    g.setActivePartBindings({});
    expect(g.findPartCycle('r595leaf')).toBeNull();
    g.setPartFileSource(null);
    expect(g.getBindingAudit(undefined, {})).toEqual([]);
    g.setActivePartBindings(null); g.setActiveCtxDoc('');
  });
});

describe('R595 B) 夹具形状钉（台架⛔ 悄悄退化成空架）', () => {
  it('audit 幕两颗 Subcircuit 实例名逐字在册（改夹具名＝横幅换字料＝红）', () => {
    const cells = cellsOf('r595_audit.djs');
    expect(cells.map((c) => c.celltype)).toEqual(['r595leaf', 'r595_ghost']);
    expect(cells.every((c) => c.type === 'Subcircuit')).toBe(true);
  });

  it('cycle 幕根导语环：a 例化 x・x 例化 y・y 回边例化 x（改单向＝断环＝现场缺席；回边⛔ 指根＝真宿主解不开）', () => {
    expect(cellsOf('r595_cyc_a.djs').map((c) => c.celltype)).toEqual(['r595_cyc_x']);
    expect(cellsOf('r595_cyc_x.djs').map((c) => c.celltype)).toEqual(['r595_cyc_y']);
    expect(cellsOf('r595_cyc_y.djs').map((c) => c.celltype)).toEqual(['r595_cyc_x']);
    expect(cellsOf('r595leaf.djs')).toEqual([]);
  });

  it('策略拒开关在册：API_CLOSED 关 doc 线・API_OPEN 归位（editRefused 幕的开关真身）', () => {
    expect(JSON.parse(scene.API_CLOSED).surfacesGlobal.doc).toBe(false);
    expect(JSON.parse(scene.API_OPEN)).toEqual({});
  });

  it('bad.v 悬二元运算符＝编译必败（canvas-notice 的 flash 字料）；⛔ 改成能编过的“修复”', () => {
    expect(/&\s*;/.test(scene.FILES['r595_bad.v'])).toBe(true);
  });

  it('big.v＝Verilog-2005＋链式 assign（R595 四发真窗定案：D3 SV 全拒；D4/D5 同类输入被 Yosys opt 并成 21/16 颗）；链颗数 ∈ [300, 20000)（D6：1200 深链冻主线程 >30s）', () => {
    const src = scene.FILES['r595_big.v'];
    expect(/logic/.test(src), 'SV 形回潮＝这台机器⛔ 编得过').toBe(false);
    const n = (src.match(/assign y\[/g) || []).length;
    expect(n).toBe(scene.BIG_DEVS);
    // 链式自证：除首条（a&b），每条都吃前一条的输出＝opt 并不了类。
    const links = (src.match(/y\[\d+\] = \(y\[\d+\] \^/g) || []).length;
    expect(links).toBe(scene.BIG_DEVS - 1);
    expect(n).toBeGreaterThanOrEqual(300);
    expect(n).toBeLessThan(20000);
  });

  it('legacy 现场＝旧 fileStore 数组形（{name,content}）＋两半墓碑键逐字（B1 修前教训：形状错＝静默无条）', () => {
    const arr = JSON.parse(scene.LEGACY_SEED);
    expect(Array.isArray(arr)).toBe(true);
    expect(arr[0]).toMatchObject({ name: 'r595_old.v' });
    expect(typeof arr[0].content).toBe('string');
    expect(scene.LEGACY_KEY).toBe('verilog-viz-files');
    expect(scene.LEGACY_TOMBSTONES).toEqual(['verilog-viz-legacy-migrated', 'verilog-viz-legacy-migrated-djs']);
  });

  it('writeScene 冒烟：写进临时盘＝夹具逐颗在场且与 FILES 字面一致（含 CRLF 归一）', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'r595scene-'));
    try {
      const wrote = scene.writeScene(dir, { api: 'closed' });
      expect(wrote.length).toBeGreaterThan(0);
      for (const [n, text] of Object.entries(scene.FILES)) {
        expect(fs.readFileSync(path.join(dir, n), 'utf8').replace(/\r\n/g, '\n')).toBe(text);
      }
      expect(JSON.parse(fs.readFileSync(path.join(dir, '.vv', 'api.json'), 'utf8')).surfacesGlobal.doc).toBe(false);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
