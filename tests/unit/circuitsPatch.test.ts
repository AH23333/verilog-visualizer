// R489（设计稿 §5·属性级回写）：circuits.patchCell 内核证人＋成对判据的 vitest 翼。
// 正本＝shared/circuitsPatch.ts；镜像＝src-tauri/src/protocol.rs 的 circuits_patch_* 族；
// 夹具＝shared/circuitsPatchFixtures.json（TS 现跑生成，期望值钉现行语义——cargo
// circuits_patch_fixture_parity 吃同一份）。
// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import {
  patchCellCore, PATCH_SET_KEYS, CIRCUITS_PATCH_WRITE_CAP,
  type CircuitsPatchOutcome,
} from '../../shared/circuitsPatch';

const ROOT = join(__dirname, '..', '..');
const fx = JSON.parse(readFileSync(join(ROOT, 'shared', 'circuitsPatchFixtures.json'), 'utf8')) as {
  cases: Array<{ name: string; file?: string; text?: string; path: string; args: Record<string, unknown>; expect: Record<string, unknown> }>;
};
const readGolden = (file: string) => {
  for (const dir of ['graph-read', 'graph-analysis']) {
    try { return readFileSync(join(ROOT, 'tests', 'golden', dir, file), 'utf8'); } catch { /* 下一颗目录 */ }
  }
  throw new Error(`黄金档 ${file} 读不到`);
};
const shaOf = (t: string) => createHash('sha256').update(t, 'utf8').digest('hex');
const run = (path: string, text: string, args: Record<string, unknown>): CircuitsPatchOutcome =>
  patchCellCore(path, Buffer.byteLength(text, 'utf8'), text, args, shaOf(text));
const runGolden = (file: string, args: Record<string, unknown>) => run(file, readGolden(file), args);

describe('circuits.patchCell 内核（R489·属性级回写）——夹具对拍＋写后语义钉＋文案闸', () => {
  it('① 夹具逐格对拍（与 cargo circuits_patch_fixture_parity 吃同一份）', () => {
    expect(fx.cases.length, '夹具颗数（⛔ 空册＝尺聋）').toBeGreaterThanOrEqual(20);
    for (const c of fx.cases) {
      const text = c.file ? readGolden(c.file) : c.text!;
      const out = run(c.path, text, c.args);
      const e = c.expect as { kind: string; receipt?: unknown; code?: string; message?: string };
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
    // patch：目标行键已改、cells 颗数不变、其他行原样
    const p = runGolden('half_adder.djs', { id: 'xor1', set: { label: 'sum_gate' } });
    expect(p.kind).toBe('ok');
    if (p.kind === 'ok') {
      const doc = JSON.parse(p.nextText) as { cells: Array<Record<string, unknown>> };
      expect(doc.cells.length).toBe(12);
      expect(doc.cells.find((c) => c.id === 'xor1')?.label).toBe('sum_gate');
      expect(doc.cells.find((c) => c.id === 'and1')?.label, '⛔ 顺手动别的行').toBe('and1');
    }
    // delete：目标行没了、引用它的 3 根连线行连带没了、cells 12→8
    const d = runGolden('half_adder.djs', { id: 'xor1', delete: true });
    expect(d.kind).toBe('ok');
    if (d.kind === 'ok') {
      const doc = JSON.parse(d.nextText) as { cells: Array<Record<string, unknown>> };
      expect(doc.cells.length).toBe(8);
      expect(doc.cells.find((c) => c.id === 'xor1'), '目标行已删').toBeUndefined();
      expect(doc.cells.find((c) => c.id === 'w5'), '引用线连带清').toBeUndefined();
      expect(doc.cells.find((c) => c.id === 'w2'), '不引用目标的线保留').toBeDefined();
    }
    // no-op：nextText 原文回（跳写盘判据在臂层——unchanged:true）
    const n = runGolden('half_adder.djs', { id: 'xor1', set: { label: 'xor1' } });
    expect(n.kind).toBe('ok');
    if (n.kind === 'ok') {
      expect(n.receipt.unchanged).toBe(true);
      expect(n.nextText).toBe(readGolden('half_adder.djs'));
    }
    // R541·C12：词表内 IO 翻转写穿（Input→Output 落进 nextText；词表外拒单在 ③ 文案闸）
    const tf = runGolden('half_adder.djs', { id: 'in_a', set: { type: 'Output' } });
    expect(tf.kind).toBe('ok');
    if (tf.kind === 'ok') {
      const doc = JSON.parse(tf.nextText) as { cells: Array<Record<string, unknown>> };
      expect(doc.cells.find((c) => c.id === 'in_a')?.type).toBe('Output');
    }
  });

  it('③ 文案闸：拒单/verdict 文案逐字（两壳手抄镜像的锚——漂了＝一头在撒谎）', () => {
    const r1 = runGolden('half_adder.djs', { id: 'xor1', set: { type: 'Wire' } });
    expect(r1).toMatchObject({ kind: 'reject', code: 'BAD_ARGS' });
    expect(r1.kind === 'reject' && r1.message).toBe('set.type 禁 Wire——连线是 isLink:true 的结构行，把器件改成连线＝结构手术（第一期 ⛔）');
    // R541·C12（18 号档）：set.type 借 EDIT_CELL_TYPES 词表——词表外类型拒单
    // （旧形 'Bff' 落盘，画布 loadCells 静默跳行 ⇒ 器件消失而 agent 视角正常）。
    const r1b = runGolden('half_adder.djs', { id: 'xor1', set: { type: 'Bff' } });
    expect(r1b).toMatchObject({ kind: 'reject', code: 'BAD_ARGS' });
    expect(r1b.kind === 'reject' && r1b.message).toBe('set.type 词表外类型「Bff」——只认 Input/Output/Constant/Clock 四类（改门类型走 circuits.edit，patchCell 第一期 ⛔）');
    const r1c = runGolden('half_adder.djs', { id: 'xor1', set: { type: 'Or' } });
    expect(r1c).toMatchObject({ kind: 'reject', code: 'BAD_ARGS' });
    expect(r1c.kind === 'reject' && r1c.message).toBe('set.type 词表外类型「Or」——只认 Input/Output/Constant/Clock 四类（改门类型走 circuits.edit，patchCell 第一期 ⛔）');
    const r2 = runGolden('half_adder.djs', { id: 'ghost', set: { label: 'x' } });
    expect(r2).toMatchObject({ kind: 'reject', code: 'NOT_FOUND' });
    expect(r2.kind === 'reject' && r2.message).toBe('顶层 cells 里查无 id「ghost」——graph.read 的 cells[].id 是真名表；嵌图（subcircuitGraph）内层行第一期 ⛔ 直改');
    const r3 = runGolden('half_adder.djs', { id: 'w1', set: { label: 'x' } });
    expect(r3).toMatchObject({ kind: 'reject', code: 'BAD_REQUEST' });
    expect(r3.kind === 'reject' && r3.message).toBe('id「w1」是连线行（isLink）——连线是结构元素，属性 patch 与删行第一期都 ⛔；改连线走画布重连');
    const r4 = run('bad.djs', 'not-json', { id: 'a', set: { label: 'x' } });
    expect(r4.kind).toBe('verdict');
    if (r4.kind === 'verdict') {
      expect(r4.receipt.verdict).toBe('PARSE_ERROR');
      expect(r4.receipt.hint).toMatch(/^JSON 解析失败：/);
      expect(Object.keys(r4.receipt).sort()).toEqual(['hint', 'path', 'verdict']);
    }
  });

  it('④ 夹具外直测：TOO_LARGE 写帽／delete:false 视同没给／set.net 空串／词表与帽常量钉', () => {
    // TOO_LARGE：patch 后文本超 2MB 帽（合成档——夹具不收大体量案）
    const bigConst = 'x'.repeat(CIRCUITS_PATCH_WRITE_CAP);
    const bigText = JSON.stringify({ cells: [
      { id: 'big', type: 'Constant', constant: bigConst },
      { id: 'a', type: 'Not', label: 'a' },
    ] });
    const tl = run('big.djs', bigText, { id: 'a', set: { label: 'b' } });
    expect(tl.kind).toBe('reject');
    if (tl.kind === 'reject') {
      expect(tl.code).toBe('TOO_LARGE');
      expect(tl.message).toContain('超帽');
    }
    // delete:false 视同没给——「要么 set 要么 delete:true」
    const df = runGolden('half_adder.djs', { id: 'xor1', delete: false });
    expect(df).toMatchObject({ kind: 'reject', code: 'BAD_ARGS' });
    // set.net 空串（值域第四键——夹具拍了 type/constant 两键）
    const ne = runGolden('half_adder.djs', { id: 'in_a', set: { net: '' } });
    expect(ne).toMatchObject({ kind: 'reject', code: 'BAD_ARGS' });
    // 常量钉：帽与 fs.writeTextFile TEXT_WRITE_CAP 同值；set 词表四键
    expect(CIRCUITS_PATCH_WRITE_CAP).toBe(2048 * 1024);
    expect(PATCH_SET_KEYS).toEqual(['type', 'constant', 'label', 'net']);
  });

  it('⑤ expectedSha256 闭环：失准拒单带实测 sha、准了过闸（AI 拿指纹下枪防失准写）', () => {
    const text = readGolden('half_adder.djs');
    const bad = run('half_adder.djs', text, { id: 'xor1', set: { label: 'x' }, expectedSha256: 'deadbeef' });
    expect(bad.kind).toBe('reject');
    if (bad.kind === 'reject') {
      expect(bad.code).toBe('BAD_ARGS');
      expect(bad.message).toContain(shaOf(text));
      expect(bad.message).toContain('deadbeef');
    }
    const good = run('half_adder.djs', text, { id: 'xor1', set: { label: 'x' }, expectedSha256: shaOf(text) });
    expect(good.kind).toBe('ok');
    if (good.kind === 'ok') {
      expect(good.receipt.changed).toEqual({ label: { from: 'xor1', to: 'x' } });
      expect(good.receipt.basis.sha256).toBe(shaOf(text));
    }
  });
});
