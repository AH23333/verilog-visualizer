// AI生成
// R541（18 号档·SandboxCanvas 小件批 C6-C12）：vitest 翼。
//
// 七案覆盖面：
//  · C6（方向键步长陈旧闭包）——component 面无 jsdom，静态源锚钉 `gridSizeRef` 接线
//    （r523p3Batch6.test.ts 的源文本钉先例）；
//  · C7（z 序三面）——serialize 白名单带 z（serializePaperCells）＋loadCells 器件/连线
//    z 还原＋bringToFront 收尾 commit（静态锚）；
//  · C8（memdataInit 256 帽）——abits>8 的 Memory 序列化长度跟 abits 走（≤65536）；
//  · C9（simSpeed 量纲闸）——quantizeSimSpeedMs 单测住 simClock.test.ts（同模块）；
//  · C10（调试日志限长）——pushCappedLog 超帽丢最旧；window 钩 cleanup 置空（静态锚）；
//  · C11（renamePartDef 撞名先查）——撞名 -1 sentinel：引用未改写、文件未改名；
//  · C12（patchCell set.type 词表）——住 circuitsPatch.test.ts ＋夹具（两翼对拍）。
// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { serializePaperCells } from '../../src/lib/sandboxSerialize';
import { loadCells } from '../../src/lib/sandboxLoad';
import { pushCappedLog, LOG_CAP } from '../../src/lib/sandboxCatalog';
import { renamePartDef } from '../../src/lib/gateSystem';
import { sandboxStore } from '../../src/store/sandboxStore';

const ROOT = join(__dirname, '..', '..');

/** mock joint cell：get(k) 查表；isLink 恒 false（器件）——sandboxClipboard.test.ts 同款 */
function mkCell(id: string, props: Record<string, any>) {
  return {
    id,
    isLink: () => false,
    get: (k: string) => props[k],
    position: () => props.position,
    ...props,
  };
}

describe('R541·C7：z 序序列化（白名单带 z）', () => {
  it('器件 z 进 serializePaperCells 快照（旧形白名单漏它 ⇒ 重开层序回潮）', () => {
    const top = mkCell('t1', { type: 'And', position: { x: 0, y: 0 }, z: 42 });
    const out = serializePaperCells({ model: { getCells: () => [top] } } as any);
    expect(out.cells[0].z).toBe(42);
  });
});

describe('R541·C7：loadCells z 序还原（器件 set + 连线构造参数）', () => {
  it('器件 z 经 set("z") 还原、连线 z 进 Wire 构造参数', () => {
    const added: any[] = [];
    const paper = { model: { addCell: (c: any) => added.push(c), _display3vl: 0 } };
    const spawned: any[] = [];
    const spawnCell = (_type: string, _x: number, _y: number, id?: string, _extra?: Record<string, any>) => {
      const cell = {
        id: id || 'fresh',
        sets: {} as Record<string, any>,
        getPort: () => ({ bits: 1 }),
        set(k: string, v: any) { this.sets[k] = v; },
      };
      spawned.push(cell);
      return cell;
    };
    const digitaljs = {
      cells: {
        Wire: class { args: Record<string, unknown>; constructor(a: Record<string, unknown>) { this.args = a; } },
      },
    };
    const json = JSON.stringify({ cells: [
      { id: 'a', type: 'And', position: { x: 0, y: 0 }, z: 3 },
      { id: 'w', type: 'Wire', isLink: true, z: 7, source: { id: 'a', port: 'out' }, target: { id: 'a', port: 'in' } },
    ] });
    loadCells(paper as any, digitaljs as any, json, spawnCell as any, { current: 0 }, {} as any);
    expect(spawned[0].sets.z, '器件 z 还原').toBe(3);
    const wire = added.find((c: any) => c.args && c.args.z === 7);
    expect(wire, '连线 z 进构造参数').toBeDefined();
  });
});

describe('R541·C8：memdataInit 摘 256 字硬帽', () => {
  const memCell = (abits: number) => mkCell('m', {
    type: 'Memory', position: { x: 0, y: 0 }, abits,
    memdata: { get: (_a: number) => 'Vector3vl 11111111' },
  });
  const ser = (abits: number) =>
    serializePaperCells({ model: { getCells: () => [memCell(abits)] } } as any).cells[0].memdataInit as string[];
  it('abits=10 → 1024 字全进快照（旧形 256 截断）', () => {
    const init = ser(10);
    expect(init).toHaveLength(1024);
    expect(init[1023]).toBe('11111111');
  });
  it('abits 恶值（手改档 20）钳到 UI 上限 16 → 65536 字', () => {
    expect(ser(20)).toHaveLength(65536);
  });
});

describe('R541·C10：pushCappedLog 限长（__restoreLog/__flushLog 只增不减旧形）', () => {
  it('超过 LOG_CAP 丢最旧，保留最新', () => {
    const log: unknown[] = [];
    for (let i = 0; i < LOG_CAP + 60; i++) pushCappedLog(log, { i });
    expect(log.length).toBe(LOG_CAP);
    expect((log[0] as { i: number }).i).toBe(60);
    expect((log[LOG_CAP - 1] as { i: number }).i).toBe(LOG_CAP + 59);
  });
});

/** node 环境没有 localStorage：装一颗内存实现（gateSystemSavePart.test.ts 同款） */
function memLS(): Storage {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; },
    clear: () => { m.clear(); },
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    key: (i: number) => Array.from(m.keys())[i] ?? null,
    removeItem: (k: string) => { m.delete(k); },
    setItem: (k: string, v: string) => { m.set(k, v); },
  } as Storage;
}

describe('R541·C11：renamePartDef 撞名先查（⛔ 半做：先改引用后跳改名）', () => {
  beforeEach(() => { vi.stubGlobal('localStorage', memLS()); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('撞名返回 -1：全库引用未改写、文件未改名', () => {
    sandboxStore.create('r541c-adder.djs');                       // 占位靶（撞名源）
    const tgt = sandboxStore.create('r541c-adder2.djs');          // 要改名的
    const user = sandboxStore.create('r541c-main.djs');           // 引用方
    sandboxStore.save(user.id, JSON.stringify({ cells: [{ type: 'Subcircuit', celltype: 'r541c-adder2' }] }));
    const n = renamePartDef(tgt.id, 'r541c-adder');
    expect(n).toBe(-1);
    expect(sandboxStore.get(tgt.id)!.name).toBe('r541c-adder2.djs');
    const gj = sandboxStore.get(user.id)!.graphJson!;
    expect(gj).toContain('r541c-adder2');
    expect(gj).not.toContain('"celltype":"r541c-adder"');
  });

  it('不撞名：引用改写计数 1、文件改名落账', () => {
    const tgt = sandboxStore.create('r541f-old.djs');
    const user = sandboxStore.create('r541f-main.djs');
    sandboxStore.save(user.id, JSON.stringify({ cells: [{ type: 'Subcircuit', celltype: 'r541f-old' }] }));
    const n = renamePartDef(tgt.id, 'r541f-new');
    expect(n).toBe(1);
    expect(sandboxStore.get(tgt.id)!.name).toBe('r541f-new.djs');
    expect(sandboxStore.get(user.id)!.graphJson!).toContain('r541f-new');
  });
});

describe('R541 静态锚（component 面无 jsdom——源文本钉，r523p3Batch6 先例）', () => {
  const src = readFileSync(join(ROOT, 'src', 'components', 'SandboxCanvas.tsx'), 'utf8');
  it('C6：方向键步长走 gridSizeRef 现值（⛔ 陈旧闭包裸 gridSize）', () => {
    expect(src).not.toMatch(/\? gridSize \* 4 : gridSize/);
    expect(src).toMatch(/const gs = gridSizeRef\.current;/);
  });
  it('C7：bringToFront 收尾 commit（层序变更入撤销栈/落盘）', () => {
    const seg = src.match(/const bringToFront = useCallback\(\(front: boolean\) => \{[\s\S]*?\}, \[\]\);/);
    expect(seg, 'bringToFront 块要存在').toBeDefined();
    expect(seg![0]).toMatch(/commitRef\.current\(\);/);
  });
  it('C9：simSpeed push 过 quantizeSimSpeedMs 量纲闸', () => {
    expect(src).toMatch(/quantizeSimSpeedMs\(ms\)/);
  });
  it('C10：cleanup 置空 window 调试钩（QC 探针假读数旧形）', () => {
    expect(src).toMatch(/__sandboxPaper = null/);
    expect(src).toMatch(/__sandboxDrc = null/);
  });
});
