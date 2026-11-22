/**
 * U2/F11 bindingWatch 行为格（真跑判据——vi.mock 只钉宿主边界，解析/折账吃真主人）。
 * 场景对表体验走查 w11 实锤：alu 无同名部件＝hard（旧形三处全沉默）。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const FILES: Record<string, string> = {
  'top.v': 'module top;\n sub_a a1(w);\n alu u1(x);\nendmodule\n',
  'sub_a.v': 'module sub_a(output w);\nendmodule\n',
  'clean.v': 'module clean;\nendmodule\n',
  'demo.djs': JSON.stringify({ cells: [{ type: 'Subcircuit', celltype: 'alu' }] }),
  'big.v': 'module big;\n' + ' '.repeat(300_000) + '\nendmodule\n',
};
vi.mock('../../src/lib/host/desktop', () => ({
  bridgeReadSource: vi.fn(async (p: string) => {
    const c = (globalThis as any).__bwFiles[p];
    if (c === undefined) throw new Error('[API_NOT_FOUND] 没这颗档');
    return { content: c };
  }),
  bridgeListSources: vi.fn(async () => ({ sources: ['top.v', 'sub_a.v', 'clean.v', 'big.v'], total: 4, truncated: false })),
  bridgeListDocs: vi.fn(async () => ({ docs: ['demo.djs'], total: 1, truncated: false })),
}));
vi.mock('../../src/lib/host/host', () => ({
  getHost: async () => ({ getAllBindings: async () => ({}) }),
}));
(globalThis as any).__bwFiles = FILES;

import * as watch from '../../src/app/bindingWatch';

describe('bindingWatch（U2/F11 三处出声的账本主人）', () => {
  beforeEach(() => { watch.invalidateAll(); });

  it('有同名部件未录＝auto・连部件都没有＝hard——一文件两桶各计（w11 alu 沉默案的对表）', async () => {
    let v = watch.getVersion();
    const done = new Promise<void>((res) => { const un = watch.subscribe(() => { const st = watch.statusOf('top.v'); if (st) { un(); res(); } }); void un; });
    watch.onDirsLoaded('', ['top.v', 'sub_a.v', 'clean.v']);
    await done;
    expect(watch.getVersion()).toBeGreaterThan(v);
    const st = watch.statusOf('top.v');
    expect(st?.hard).toBe(1);   // alu 无同名部件＝hard（旧形这里整条沉默）
    expect(st?.auto).toBe(1);   // sub_a 有同名档未录＝auto
    v = watch.getVersion();
    expect(watch.statusOf('sub_a.v')).toBeUndefined();   // 部件档自身没实例＝不记账
    expect(watch.statusOf('clean.v')).toBeUndefined();   // 空模块＝不记账
  });

  it('.djs 沙盒档吃 djsInstanceTally：celltype alu 无同名部件档＝hard 1', async () => {
    const done = new Promise<void>((res) => { const un = watch.subscribe(() => { if (watch.statusOf('demo.djs')) { un(); res(); } }); void un; });
    watch.onDirsLoaded('', ['demo.djs']);
    await done;
    expect(watch.statusOf('demo.djs')?.hard).toBe(1);
  });

  it('panelRows 只报 hard 桶（auto 由树黄徽标承担——⛔ 面板灌噪音）', async () => {
    const done = new Promise<void>((res) => { const un = watch.subscribe(() => { if (watch.statusOf('top.v')) { un(); res(); } }); void un; });
    watch.onDirsLoaded('', ['top.v']);
    await done;
    const rows = watch.panelRows();
    expect(rows.map((r) => r.path)).toEqual(['top.v']);
    expect(rows[0].message).toContain('1');
  });

  it('dropDir 摘账（含深层前缀）——重扫交给随后的 onDirsLoaded（⛔ 双跑）', async () => {
    const done = new Promise<void>((res) => { const un = watch.subscribe(() => { if (watch.statusOf('top.v')) { un(); res(); } }); void un; });
    watch.onDirsLoaded('', ['top.v']);
    await done;
    expect(watch.statusOf('top.v')).toBeDefined();
    watch.dropDir('');
    expect(watch.statusOf('top.v')).toBeUndefined();
  });

  it('超 200KB 大档＝skipped 不谎报（无徽标也⛔ 记成干净账）', async () => {
    const done = new Promise<void>((res) => { const un = watch.subscribe(() => { if (watch.statusOf('big.v')) { un(); res(); } }); void un; });
    watch.onDirsLoaded('', ['big.v']);
    await done;
    expect(watch.statusOf('big.v')?.skipped).toBe(true);
    expect(watch.panelRows()).toEqual([]);
  });

  it('读不出的档＝摘账（⛔ 留旧账装还在）', async () => {
    watch.onDirsLoaded('', ['nonexist.v']);
    await new Promise((r) => setTimeout(r, 300));
    expect(watch.statusOf('nonexist.v')).toBeUndefined();
  });
});
