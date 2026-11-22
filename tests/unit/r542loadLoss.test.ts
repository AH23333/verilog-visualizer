// AI生成
// R542（loomy-found 卷三·F9·P2）：sandboxLoad 吞错面收口——vitest 翼。
//
// 病理：sandboxLoad.ts 原先 20 处 `try { set(...) } catch {}` 把属性/连线还原失败
// 全静默——真源字段（celltype/net/bits）丢失＝materialize/审计/表解断链的
// 「看着对其实丢」（R168 载入版），连线构造失败＝画布少线无因可查。
//
// 修法：每处失败记一条 LoadLoss（kind cell/wire＋field＋id/type＋error），
// 载入完成聚合交 opts.onLoss；调用方分级（开档 toast＋console、undo/示例 console）。
// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadCells } from '../../src/lib/sandboxLoad';
import type { LoadLoss } from '../../src/lib/sandboxLoad';

const ROOT = join(__dirname, '..', '..');

/** 假 Graph（Subcircuit 分支 fallback 内部图）：set/getCells 恒可调 */
class FakeGraph {
  _display3vl = 0;
  _warnings = 0;
  getCells(): unknown[] { return []; }
  set(_k: string, _v: unknown): void { /* fallback subcircuit 旗 */ }
}

function mkPaper() {
  const added: unknown[] = [];
  const paper = {
    model: {
      addCell: (c: unknown) => added.push(c),
      _display3vl: 0,
      constructor: FakeGraph,
    },
  };
  return { paper, added };
}

/** spawnCell 假件：set 按字段名单抛（模拟 digitaljs「不支持运行时修改」族） */
function mkSpawn(throwFields: string[]) {
  const spawned: any[] = [];
  const spawnCell = (_type: string, _x: number, _y: number, id?: string, _extra?: Record<string, unknown>) => {
    const cell = {
      id: id || 'fresh',
      sets: {} as Record<string, unknown>,
      getPort: () => ({ bits: 1 }),
      set(k: string, v: unknown) {
        if (throwFields.includes(k)) throw new Error(`set(${k}) 不支持`);
        this.sets[k] = v;
      },
    };
    spawned.push(cell);
    return cell;
  };
  return { spawnCell, spawned };
}

function mkDigitaljs(throwWire = false) {
  return {
    cells: {
      Wire: class {
        constructor(_a: Record<string, unknown>) {
          if (throwWire) throw new Error('Wire 构造炸');
        }
      },
      Subcircuit: class {
        args: Record<string, unknown>;
        sets: Record<string, unknown> = {};
        constructor(a: Record<string, unknown>) { this.args = a; }
        set(k: string, v: unknown) { this.sets[k] = v; }
      },
    },
  };
}

describe('R542·F9：真源字段还原失败记账（celltype 旧形全静默）', () => {
  it('celltype set 抛 → onLoss 收恰一条（kind/field/id/type/error 齐）', () => {
    const { paper } = mkPaper();
    const { spawnCell } = mkSpawn(['celltype']);
    const got: LoadLoss[][] = [];
    const json = JSON.stringify({ cells: [
      { id: 'g1', type: 'And', position: { x: 0, y: 0 }, celltype: 'adder' },
    ] });
    loadCells(paper as any, mkDigitaljs() as any, json, spawnCell as any, { current: 0 }, {
      onLoss: (losses) => got.push(losses),
    });
    expect(got, '恰聚合回调一次').toHaveLength(1);
    expect(got[0]).toHaveLength(1);
    const l = got[0][0];
    expect(l.kind).toBe('cell');
    expect(l.field).toBe('celltype');
    expect(l.id).toBe('g1');
    expect(l.type).toBe('And');
    expect(l.error).toContain('celltype');
  });
});

describe('R542·F9：多丢聚合（器件字段×2＋连线构造×1）', () => {
  it('两颗器件各丢一字段＋一条 Wire 构造抛 → 三条（含 kind wire）', () => {
    const { paper } = mkPaper();
    const { spawnCell } = mkSpawn(['net', 'bits']);
    const got: LoadLoss[][] = [];
    const json = JSON.stringify({ cells: [
      { id: 'a', type: 'And', position: { x: 0, y: 0 }, net: 'N1' },
      { id: 'b', type: 'Or', position: { x: 0, y: 0 }, bits: 4 },
      { id: 'w', type: 'Wire', isLink: true, source: { id: 'a', port: 'out' }, target: { id: 'b', port: 'in' } },
    ] });
    loadCells(paper as any, mkDigitaljs(true) as any, json, spawnCell as any, { current: 0 }, {
      onLoss: (losses) => got.push(losses),
    });
    expect(got).toHaveLength(1);
    const fields = got[0].map((l) => `${l.kind}:${l.field}`);
    expect(fields).toContain('cell:net');
    expect(fields).toContain('cell:bits');
    expect(fields).toContain('wire:link');
    expect(got[0]).toHaveLength(3);
  });
});

describe('R542·F9：正常路径零噪音', () => {
  it('全部还原成功 → onLoss 不被调', () => {
    const { paper } = mkPaper();
    const { spawnCell } = mkSpawn([]);
    let called = 0;
    const json = JSON.stringify({ cells: [
      { id: 'a', type: 'And', position: { x: 0, y: 0 }, celltype: 'adder', net: 'N1', bits: 4, label: 'L', z: 3 },
      { id: 'w', type: 'Wire', isLink: true, source: { id: 'a', port: 'out' }, target: { id: 'a', port: 'in' } },
    ] });
    loadCells(paper as any, mkDigitaljs() as any, json, spawnCell as any, { current: 0 }, {
      onLoss: () => { called++; },
    });
    expect(called).toBe(0);
  });

  it('不传 onLoss（三个旧调用点渐进接线的兼容臂）→ 不抛', () => {
    const { paper } = mkPaper();
    const { spawnCell } = mkSpawn(['celltype']);
    const json = JSON.stringify({ cells: [
      { id: 'a', type: 'And', position: { x: 0, y: 0 }, celltype: 'adder' },
    ] });
    expect(() => {
      loadCells(paper as any, mkDigitaljs() as any, json, spawnCell as any, { current: 0 }, {});
    }).not.toThrow();
  });
});

describe('R542·F9：Subcircuit 分支外壳行字段记账', () => {
  it('Subcircuit label set 抛 → field label、type Subcircuit', () => {
    const { paper } = mkPaper();
    const { spawnCell } = mkSpawn([]);
    const digitaljs = {
      cells: {
        Wire: mkDigitaljs().cells.Wire,
        Subcircuit: class {
          args: Record<string, unknown>;
          constructor(a: Record<string, unknown>) { this.args = a; }
          set(_k: string, _v: unknown) { throw new Error('set(label) 不支持'); }
        },
      },
    };
    const got: LoadLoss[][] = [];
    const json = JSON.stringify({ cells: [
      { id: 's1', type: 'Subcircuit', position: { x: 0, y: 0 }, celltype: '', label: '子' },
    ] });
    loadCells(paper as any, digitaljs as any, json, spawnCell as any, { current: 0 }, {
      onLoss: (losses) => got.push(losses),
    });
    expect(got).toHaveLength(1);
    expect(got[0].some((l) => l.field === 'label' && l.type === 'Subcircuit' && l.id === 's1')).toBe(true);
  });
});

describe('R542 静态锚（接线防摘——component 面无 jsdom）', () => {
  const src = readFileSync(join(ROOT, 'src', 'components', 'SandboxCanvas.tsx'), 'utf8');
  it('开档主路径：onLoss 接 toast（「看着对其实丢」上屏）＋明细进控制台', () => {
    const seg = src.match(/const sourceJson = pendingResetJsonRef\.current \?\? activeFile\.graphJson \?\? null;[\s\S]*?catch \{ \/\* corrupted \*\/ \}/);
    expect(seg, '开档 loadCells 块要存在').toBeDefined();
    expect(seg![0]).toMatch(/onLoss: \(losses: LoadLoss\[\]\) => \{/);
    expect(seg![0]).toMatch(/showToast\(t\('载入时 \{n\} 处未能还原（明细见控制台）'/);
  });
  it('undo/redo rebuild 路径：onLoss 进 console（高频 ⛔ toast 刷屏）', () => {
    const seg = src.match(/const rebuildFromJson = useCallback\(\(json: string\) => \{[\s\S]*?\}, \[spawnCell\]\);/);
    expect(seg, 'rebuildFromJson 块要存在').toBeDefined();
    expect(seg![0]).toMatch(/onLoss: \(losses: LoadLoss\[\]\) => \{ console\.warn/);
  });
  it('sandboxLoad 吞错旧形退役：文件内不再有裸 `} catch {}`（Subcircuit/通用/wire 三段）', () => {
    const lib = readFileSync(join(ROOT, 'src', 'lib', 'sandboxLoad.ts'), 'utf8');
    expect(lib).not.toMatch(/try \{ [^\n]*\.set\([^\n]*\) \} catch \{\}/);
    expect(lib).not.toMatch(/catch \{ \/\* skip broken link \*\/ \}/);
  });
});
