// R507（33 号档 §2 A3 行·整图编辑）：circuits.editGraph／circuits.undoEdit 内核证人＋成对判据的 vitest 翼。
// 正本＝shared/circuitsEdit.ts；镜像＝src-tauri/src/protocol.rs 的 circuits_edit_*／circuits_undo_edit_* 族；
// 夹具＝shared/circuitsEditFixtures.json（TS 现跑生成，期望值钉现行语义——cargo
// circuits_edit_fixture_parity 吃同一份）。
// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import {
  editGraphCore, undoEditCore, EDIT_CELL_TYPES, EDIT_OPS_CAP, CIRCUITS_EDIT_WRITE_CAP,
  type CircuitsEditOutcome, type CircuitsUndoEditOutcome,
} from '../../shared/circuitsEdit';

const ROOT = join(__dirname, '..', '..');
const fx = JSON.parse(readFileSync(join(ROOT, 'shared', 'circuitsEditFixtures.json'), 'utf8')) as {
  cases: Array<{
    name: string; tool?: 'undoEdit'; file?: string; text?: string; path: string;
    bundleRel?: string | null; args: Record<string, unknown>; expect: Record<string, unknown>;
  }>;
};
const readGolden = (file: string) => {
  for (const dir of ['graph-read', 'graph-analysis']) {
    try { return readFileSync(join(ROOT, 'tests', 'golden', dir, file), 'utf8'); } catch { /* 下一颗目录 */ }
  }
  throw new Error(`黄金档 ${file} 读不到`);
};
const shaOf = (t: string) => createHash('sha256').update(t, 'utf8').digest('hex');
const run = (path: string, text: string, args: Record<string, unknown>): CircuitsEditOutcome =>
  editGraphCore(path, Buffer.byteLength(text, 'utf8'), text, args, shaOf(text));
const runGolden = (file: string, args: Record<string, unknown>) => run(file, readGolden(file), args);

describe('circuits.editGraph／circuits.undoEdit 内核（R507·整图编辑）——夹具对拍＋写后语义钉＋文案闸', () => {
  it('① 夹具逐格对拍（与 cargo circuits_edit_fixture_parity 吃同一份）', () => {
    expect(fx.cases.length, '夹具颗数（⛔ 空册＝尺聋）').toBeGreaterThanOrEqual(30);
    for (const c of fx.cases) {
      const e = c.expect as { kind: string; receipt?: unknown; code?: string; message?: string };
      if (c.tool === 'undoEdit') {
        const out = undoEditCore(c.args, c.bundleRel ?? null);
        expect(out.kind, `${c.name}：kind 要同`).toBe(e.kind);
        if (out.kind === 'ok') {
          expect(out.receipt, `${c.name}：回执逐格对拍`).toEqual(e.receipt);
        } else {
          expect(out.code, `${c.name}：拒单码`).toBe(e.code);
          expect(out.message, `${c.name}：拒单文案逐字`).toBe(e.message);
        }
        continue;
      }
      const text = c.file ? readGolden(c.file) : c.text!;
      const out = run(c.path, text, c.args);
      expect(out.kind, `${c.name}：kind 要同`).toBe(e.kind);
      if (out.kind === 'ok') {
        // ⛔ 拍 nextText（JS 插入序 vs Rust 键字母序——引擎差在册）；receipt 逐格对拍（含 basis.sha256 实测钉）。
        expect(out.receipt, `${c.name}：回执逐格对拍（语义漂了＝改一边没改另一边）`).toEqual(e.receipt);
      } else if (out.kind === 'reject') {
        expect(out.code, `${c.name}：拒单码`).toBe(e.code);
        expect(out.message, `${c.name}：拒单文案逐字`).toBe(e.message);
      } else {
        expect(out.receipt, `${c.name}：verdict 支形状`).toEqual(e.receipt);
      }
    }
  });

  it('② 写后文本语义钉（ok 支 nextText——parse 回读断言，⛔ 字节比对）', () => {
    // 旗舰批：两颗 IO＋一根接线落进去；原有行原样
    const p = runGolden('half_adder.djs', { ops: [
      { op: 'addCell', id: 'in_c', type: 'Input', net: 'cin', bits: 1, position: { x: 10, y: 110 }, order: 2 },
      { op: 'addCell', id: 'out_p', type: 'Output', net: 'p', bits: 1, position: { x: 200, y: 110 }, order: 3 },
      { op: 'addWire', source: { id: 'in_c', port: 'out' }, target: { id: 'out_p', port: 'in' }, netname: 'cin' },
    ] });
    expect(p.kind).toBe('ok');
    if (p.kind === 'ok') {
      const doc = JSON.parse(p.nextText) as { cells: Array<Record<string, unknown>> };
      expect(doc.cells.length).toBe(15);
      const inC = doc.cells.find((c) => c.id === 'in_c');
      expect(inC).toMatchObject({ type: 'Input', bits: 1, net: 'cin', label: 'cin', order: 2 });
      expect(doc.cells.find((c) => c.id === 'out_p')).toMatchObject({ type: 'Output', net: 'p', label: 'p' });
      expect(doc.cells.find((c) => c.type === 'Wire' && (c.source as Record<string, unknown>)?.id === 'in_c'
        && (c.target as Record<string, unknown>)?.id === 'out_p')).toMatchObject({ netname: 'cin', isLink: true });
      expect(doc.cells.find((c) => c.id === 'xor1')?.label, '⛔ 顺手动别的行').toBe('xor1');
    }
    // removeCell 级联：xor1＋w1/w3/w5 连带没了、不引用它的线保留
    const d = runGolden('half_adder.djs', { ops: [{ op: 'removeCell', id: 'xor1' }] });
    expect(d.kind).toBe('ok');
    if (d.kind === 'ok') {
      const doc = JSON.parse(d.nextText) as { cells: Array<Record<string, unknown>> };
      expect(doc.cells.length).toBe(8);
      expect(doc.cells.find((c) => c.id === 'xor1'), '目标行已删').toBeUndefined();
      expect(doc.cells.find((c) => c.id === 'w5'), '引用线连带清').toBeUndefined();
      expect(doc.cells.find((c) => c.id === 'w2'), '不引用目标的线保留').toBeDefined();
    }
    // removeWire：w1 没了、cells 12→11、其他线原样
    const w = runGolden('half_adder.djs', { ops: [{ op: 'removeWire', source: { id: 'in_a', port: 'out' }, target: { id: 'xor1', port: 'in1' } }] });
    expect(w.kind).toBe('ok');
    if (w.kind === 'ok') {
      const doc = JSON.parse(w.nextText) as { cells: Array<Record<string, unknown>> };
      expect(doc.cells.length).toBe(11);
      expect(doc.cells.find((c) => c.id === 'w1'), '目标线已删').toBeUndefined();
      expect(doc.cells.find((c) => c.id === 'w3'), '别的线 ⛔ 顺手动').toBeDefined();
    }
    // 批原子性：中途拒＝整批拒（reject 支无 nextText——臂层不落盘，无半截手术外泄）
    const a = runGolden('half_adder.djs', { ops: [
      { op: 'addCell', id: 'in_c', type: 'Input', net: 'cin', position: { x: 10, y: 110 } },
      { op: 'addWire', source: { id: 'in_c', port: 'out' }, target: { id: 'ghost', port: 'in' } },
    ] });
    expect(a.kind).toBe('reject');
    if (a.kind === 'reject') {
      expect(a.code).toBe('NOT_FOUND');
      expect('nextText' in a, 'reject 支不带 nextText（整批拒＝不落盘）').toBe(false);
    }
  });

  it('③ 文案闸：拒单文案逐字（两壳手抄镜像的锚——漂了＝一头在撒谎）', () => {
    const r1 = runGolden('half_adder.djs', { ops: [{ op: 'addCell', id: 'g1', type: 'And', position: { x: 100, y: 30 } }] });
    expect(r1.kind === 'reject' && r1.message).toBe('circuits.editGraph 的 ops[0].addCell 的 type 词表外「And」——只认 Input/Output/Constant/Clock 四类（IO 引脚/常量/时钟＝画布 IO 面板那族；组合逻辑门/时序件走 .v 编译链再 copyToSandbox）');
    const r2 = runGolden('half_adder.djs', { ops: [{ op: 'removeCell', id: 'w1' }] });
    expect(r2.kind === 'reject' && r2.message).toBe('circuits.editGraph 的 ops[0].removeCell 的 id「w1」是连线行（isLink）——删连线走 removeWire');
    const r3 = runGolden('half_adder.djs', { ops: [{ op: 'addWire', source: { id: 'xor1', port: 'in1' }, target: { id: 'out_c', port: 'in' } }] });
    expect(r3.kind === 'reject' && r3.message).toBe('circuits.editGraph 的 ops[0].addWire 的 source 口「in1」不是 xor1（Xor）的 out 口——口名/方向先 graph.read 核（staticPorts/subcircuitPorts 名表）');
    const dup = '{"cells":[{"id":"a","type":"Input","bits":1,"net":"x","position":{"x":0,"y":0}},{"id":"b","type":"Output","bits":1,"net":"y","position":{"x":99,"y":0}},{"id":"w1","type":"Wire","isLink":true,"source":{"id":"a","port":"out"},"target":{"id":"b","port":"in"},"netname":"x"},{"id":"w2","type":"Wire","isLink":true,"source":{"id":"a","port":"out"},"target":{"id":"b","port":"in"},"netname":"x"}]}';
    const r4 = run('dupwire.djs', dup, { ops: [{ op: 'removeWire', source: { id: 'a', port: 'out' }, target: { id: 'b', port: 'in' } }] });
    expect(r4.kind === 'reject' && r4.message).toBe('circuits.editGraph 的 ops[0].removeWire 这对口有 2 条线——病档（有歧义，拒删）；逐条删先修档');
    const r5 = run('bad.djs', 'not-json', { ops: [{ op: 'removeCell', id: 'a' }] });
    expect(r5.kind).toBe('verdict');
    if (r5.kind === 'verdict') {
      expect(r5.receipt.verdict).toBe('PARSE_ERROR');
      expect(r5.receipt.hint).toMatch(/^JSON 解析失败：/);
      expect(Object.keys(r5.receipt).sort()).toEqual(['hint', 'path', 'verdict']);
    }
  });

  it('④ 夹具外直测：TOO_LARGE 写帽／ops 超帽（>64）／词表与帽常量钉', () => {
    // TOO_LARGE：edit 后文本超 2MB 帽（合成档——夹具不收大体量案）
    const bigConst = 'x'.repeat(CIRCUITS_EDIT_WRITE_CAP);
    const bigText = JSON.stringify({ cells: [
      { id: 'big', type: 'Constant', constant: bigConst },
      { id: 'a', type: 'Not', label: 'a' },
    ] });
    const tl = run('big.djs', bigText, { ops: [{ op: 'addCell', id: 'b', type: 'Clock', position: { x: 0, y: 0 } }] });
    expect(tl.kind).toBe('reject');
    if (tl.kind === 'reject') {
      expect(tl.code).toBe('TOO_LARGE');
      expect(tl.message).toContain('超帽');
    }
    // ops 超帽：65 颗 op（帽 64——更大批拆枪）
    const ops65 = Array.from({ length: EDIT_OPS_CAP + 1 }, (_v, i) => ({ op: 'addCell', id: `c${i}`, type: 'Clock', position: { x: 0, y: 0 } }));
    const oc = runGolden('half_adder.djs', { ops: ops65 });
    expect(oc.kind).toBe('reject');
    if (oc.kind === 'reject') {
      expect(oc.code).toBe('BAD_ARGS');
      expect(oc.message).toContain('一批最多 64 颗');
    }
    // 常量钉：写帽与 fs.writeTextFile TEXT_WRITE_CAP 同值；type 闭名单四类；ops 帽 64
    expect(CIRCUITS_EDIT_WRITE_CAP).toBe(2048 * 1024);
    expect(EDIT_CELL_TYPES).toEqual(['Input', 'Output', 'Constant', 'Clock']);
    expect(EDIT_OPS_CAP).toBe(64);
  });

  it('⑤ expectedSha256 闭环：失准拒单带实测 sha、准了过闸（AI 拿指纹下枪防失准写）', () => {
    const text = readGolden('half_adder.djs');
    const bad = run('half_adder.djs', text, { ops: [{ op: 'addCell', id: 'in_x', type: 'Input', net: 'x', position: { x: 10, y: 110 } }], expectedSha256: 'deadbeef' });
    expect(bad.kind).toBe('reject');
    if (bad.kind === 'reject') {
      expect(bad.code).toBe('BAD_ARGS');
      expect(bad.message).toContain(shaOf(text));
      expect(bad.message).toContain('deadbeef');
    }
    const good = run('half_adder.djs', text, { ops: [{ op: 'addCell', id: 'in_x', type: 'Input', net: 'x', position: { x: 10, y: 110 } }], expectedSha256: shaOf(text) });
    expect(good.kind).toBe('ok');
    if (good.kind === 'ok') {
      expect(good.receipt.basis.sha256).toBe(shaOf(text));
      expect(good.receipt.counts.cellsAdded).toBe(1);
    }
  });

  it('⑥ undoEdit 夹具外直测：负数/小数/undefined 的实参文案', () => {
    const neg: CircuitsUndoEditOutcome = undoEditCore({ batchId: -2 }, 'x.djs');
    expect(neg.kind === 'reject' && neg.message).toBe('circuits.undoEdit 的 batchId 是 -2（枪号从 1 起——0/负数没有那枪）');
    const flt = undoEditCore({ batchId: 3.5 }, 'x.djs');
    expect(flt.kind === 'reject' && flt.message).toBe('circuits.undoEdit 的 batchId 要正整数（circuits.editGraph 回包那颗）');
    const und = undoEditCore({ batchId: undefined }, 'x.djs');
    expect(und.kind === 'reject' && und.message).toBe('circuits.undoEdit 缺实参 batchId（要撤销哪一枪——circuits.editGraph 回包那颗）');
  });
});
