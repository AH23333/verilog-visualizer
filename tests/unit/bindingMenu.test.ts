/**
 * R456／报障⑦：桌面右键绑定组的真跑判据。
 * 纯算子从 bindingRows.ts 真 import（⛔ 源码正则）；菜单形态以扩展壳
 * `extension/package.json` 的 explorer/context 绑定组为基准做差集（判据＝用户原话
 * 「按装上插件后的 vscode 的效果」）。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { foldBindingRows, djsInstanceTally, dirOfRel, stemOf } from '../../src/app/bindingRows';

/* 2026-11-22 用户报「连打开部件绑定配置都无法打开」：openBindingConfig 的行为格需要真跑，
 *  宿主桥在此 mock 到边界（vi.mock 提升先于静态 import，桌面/host 顶层探测一并钉住）。 */
const { setDocBindingsSpy } = vi.hoisted(() => ({ setDocBindingsSpy: vi.fn(async (..._a: unknown[]) => ({})) }));
vi.mock('../../src/lib/host/desktop', () => ({
  bridgeListSources: vi.fn(async () => ({ sources: [] as string[], total: 0, truncated: false })),
  bridgeListDocs: vi.fn(async () => ({ docs: [] as string[], total: 0, truncated: false })),
  bridgeReadSource: vi.fn(async () => ({ content: '' })),
  bridgeReadAnyText: vi.fn(async () => { throw new Error('[API_NOT_FOUND] readAnyText 没读: .verilogviz.json 不是文件 (目录走 childrenOf)'); }),
  bridgeWriteTextFile: vi.fn(async () => ({ path: '.verilogviz.json', bytesWritten: 20 })),
}));
vi.mock('../../src/lib/host/host', () => ({
  getHost: async () => ({ getAllBindings: async () => ({}), setDocBindings: (...a: unknown[]) => setDocBindingsSpy(...a) }),
}));

const REPO = join(__dirname, '..', '..');
const read = (p: string): string => readFileSync(join(REPO, p), 'utf8');

describe('绑定一级清单（对齐扩展壳 bindingPanel.ts 判据）', () => {
  const doc = 'src/top.v';
  const tally = new Map([['adder', 2], ['mux', 1]]);

  it('本文件前缀键优先于全局裸键，出处分别标 local/global', () => {
    const rows = foldBindingRows(doc, tally, {
      [`${doc}::adder`]: 'parts/fast_adder.v',
      adder: 'old_adder.v',
      mux: 'mux.v',
    }, ['parts/fast_adder.v']);
    expect(rows[0].recorded).toBe('parts/fast_adder.v');
    expect(rows[0].recordedScope).toBe('local');
    expect(rows[0].local).toBe('parts/fast_adder.v');
    expect(rows[0].global).toBe('old_adder.v');   // UI-132：清除本地覆盖后要回落到这颗
    expect(rows[1].recorded).toBe('mux.v');
    expect(rows[1].recordedScope).toBe('global');
    expect(rows[1].local).toBeNull();
    expect(rows[1].global).toBe('mux.v');
  });

  it('自动同名＝候选里 stem 同名且不是自己；没有＝null', () => {
    const rows = foldBindingRows(doc, tally, {}, ['adder.v', 'parts/mux.sv', doc]);
    expect(rows[0].auto).toBe('adder.v');
    expect(rows[1].auto).toBe('parts/mux.sv');
    expect(foldBindingRows(doc, tally, {}, [doc]).every((r) => r.auto === null)).toBe(true);
  });

  it('空表＝全部未绑定，key 用本文件前缀（写表仍用裸名）', () => {
    const rows = foldBindingRows(doc, tally, {}, []);
    expect(rows.map((r) => r.key)).toEqual([`${doc}::adder`, `${doc}::mux`]);
    expect(rows.every((r) => r.recorded === null && r.recordedScope === undefined)).toBe(true);
  });

  it('stemOf/dirOfRel：去扩展名与目录归属（中文/深层路径）', () => {
    expect(stemOf('部件/adder.sv')).toBe('adder');
    expect(dirOfRel('部件/甲/top.v')).toBe('部件/甲');
    expect(dirOfRel('top.v')).toBe('');
  });
});

describe('.djs 实例计数（保守提取，坏 JSON 不炸）', () => {
  it('只数自定义 celltype，忽略 $ 内置门型与重复计数', () => {
    const t = djsInstanceTally(JSON.stringify({ cells: [
      { type: 'Subcircuit', celltype: 'alu' },
      { type: 'Subcircuit', celltype: 'alu' },
      { type: '$and', celltype: '$and' },
      { type: 'Wire' },
    ] }));
    expect([...t.entries()]).toEqual([['alu', 2]]);
  });
  it('坏 JSON / 非数组 cells → 空账（⛔ 抛到菜单组装）', () => {
    expect(djsInstanceTally('{oops').size).toBe(0);
    expect(djsInstanceTally('{"cells": 3}').size).toBe(0);
  });
});

describe('菜单形态：桌面 ⊇ 扩展壳 explorer/context 绑定组', () => {
  it('扩展壳绑定组里的 4 颗命令在桌面都有对应菜单 id', () => {
    const ext = JSON.parse(read('extension/package.json'));
    const ctx: Array<{ command: string }> = ext.contributes?.menus?.['explorer/context'] ?? [];
    const bindCmds = new Set(ctx
      .map((m) => m.command)
      .filter((c: string) => /bindParts|auditBindings|completeBindings|openBindingConfig/.test(c)));
    expect(bindCmds.size, '扩展壳右键绑定组读空＝基准失效，先修这颗').toBeGreaterThanOrEqual(4);
    const ops = read('src/app/ExplorerOps.tsx');
    for (const id of [
      'explorer-bind-parts', 'explorer-audit-bindings',
      'explorer-complete-bindings', 'explorer-open-binding-config', 'explorer-materialize',
    ]) {
      expect(ops, `桌面右键缺 ${id}（用户报「右键绑定系统完全没做好」）`).toContain(`id: '${id}'`);
    }
  });

  it('两级弹窗真接了写表与打开配置（⛔ 只有菜单没有 action）', () => {
    const menu = read('src/app/bindingMenu.ts');
    expect(menu).toContain('showPick<QuickPickItem>');
    expect(menu).toContain('setDocBindings');
    expect(menu, '打开配置走注入的 openFile（⛔ 在纯逻辑层直接摸 ideBus）').toContain('deps.openFile(path)');
    const ops = read('src/app/ExplorerOps.tsx');
    expect(ops, '注入的 openFile 真接到 ideBus kind:src').toContain("requestIdeOpen({ kind: 'src', path })");
    expect(ops).toContain('openBindingPicker(rel, bindingDeps)');
    expect(ops).toContain('auditBindings(rel)');
    expect(ops).toContain('completeBindings(rel, bindingDeps)');
  });
});

/* ── 「打开绑定配置」缺表救助（行为格，真 import 真跑）── */
import * as desk from '../../src/lib/host/desktop';
import { openBindingConfig, openBindingPicker } from '../../src/app/bindingMenu';
// 2026-11-23 用户报障「返回实例清单＝整窗退出」：picker 循环形行为格需要 mock showPick 到边界。
vi.mock('../../src/app/quickInput/quickInputService', () => ({ showPick: vi.fn() }));
import { showPick } from '../../src/app/quickInput/quickInputService';

describe('openBindingConfig：缺表先落空骨架再开（2026-11-22 报障体验修）', () => {
  beforeEach(() => { vi.clearAllMocks(); });
  it('表不在：create-only 写空骨架（overwrite=false）＋失效目录＋回执注行＋照样开出来', async () => {
    const opened: string[] = []; const notes: string[] = []; const changed: string[][] = [];
    await openBindingConfig('sub/top.v', {
      note: (m) => { notes.push(m); }, openFile: (p) => { opened.push(p); }, onChanged: (d) => { changed.push(d); },
    });
    expect(desk.bridgeWriteTextFile).toHaveBeenCalledWith(
      'sub/.verilogviz.json', expect.stringContaining('"bindings": {}'), false);
    expect(opened).toEqual(['sub/.verilogviz.json']);
    expect(notes[0]).toContain('空骨架');
    expect(changed).toEqual([['sub']]);
  });
  it('表已在：⛔ 写表覆盖，原样开（旧回执不变）', async () => {
    vi.mocked(desk.bridgeReadAnyText).mockResolvedValueOnce({ content: '{\n  "bindings": {}\n}\n' } as never);
    const opened: string[] = []; const notes: string[] = [];
    await openBindingConfig('top.v', {
      note: (m) => { notes.push(m); }, openFile: (p) => { opened.push(p); }, onChanged: () => { /* 无改动 */ },
    });
    expect(desk.bridgeWriteTextFile).not.toHaveBeenCalled();
    expect(opened).toEqual(['.verilogviz.json']);
    expect(notes[0]).toContain('已打开绑定配置');
  });
});

/* ── openBindingPicker 两级循环形（2026-11-23 用户报障「← 返回实例清单实际直接退出」）── */
describe('openBindingPicker：back/Esc(第二级)＝回实例清单继续开・只第一级 Esc 退', () => {
  const sp = vi.mocked(showPick);
  beforeEach(() => {
    sp.mockReset();
    setDocBindingsSpy.mockClear();
    vi.mocked(desk.bridgeReadSource).mockResolvedValue({ content: 'module top;\n sub_a a1();\n sub_b b2();\nendmodule\n' } as never);
    vi.mocked(desk.bridgeListSources).mockResolvedValue({ sources: ['sub_a.v', 'sub_b.v'], total: 2, truncated: false } as never);
    vi.mocked(desk.bridgeReadAnyText).mockRejectedValue(new Error('[API_NOT_FOUND] 缺表') as never);
    vi.mocked(desk.bridgeWriteTextFile).mockClear();
  });
  it('点「← 返回实例清单」后第一级再长出来；选部件写入也回清单；第一级 Esc 才收窗', async () => {
    sp.mockResolvedValueOnce({ id: 'inst:sub_a' } as never);    // 一级：点 sub_a
    sp.mockResolvedValueOnce({ id: 'back' } as never);           // 二级：点返回——旧形这里整窗退出！
    sp.mockResolvedValueOnce({ id: 'inst:sub_b' } as never);    // 一级再现：点 sub_b
    sp.mockResolvedValueOnce({ id: 'part:sub_a.v' } as never);  // 二级：选部件＝写入
    sp.mockResolvedValueOnce(undefined as never);               // 一级 Esc＝完成
    const notes: string[] = []; const changed: string[][] = [];
    await openBindingPicker('top.v', { note: (m) => { notes.push(m); }, openFile: () => { /* 本腿不走 */ }, onChanged: (d) => { changed.push(d); } });
    expect(sp.mock.calls.length, 'back 不退出＝一级至少再现一次（共 5 发 showPick）').toBe(5);
    expect(setDocBindingsSpy, '写入腿走宿主 setDocBindings RPC（writeBinding 非空值支）').toHaveBeenCalledTimes(1);
    expect(JSON.stringify(setDocBindingsSpy.mock.calls[0]), '落的是 sub_b→sub_a.v').toContain('sub_a.v');
    expect(notes.some((n) => n.includes('sub_b')), '写入回执点名 sub_b').toBe(true);
    expect(changed.length, '写入拍通知失效').toBe(1);
  });
  it('第二级 Esc＝返回（兑现 placeHolder「Esc＝返回」的承诺・⛔ 整窗退出）', async () => {
    sp.mockResolvedValueOnce({ id: 'inst:sub_a' } as never);
    sp.mockResolvedValueOnce(undefined as never);               // 二级 Esc
    sp.mockResolvedValueOnce(undefined as never);               // 一级 Esc＝真退出
    await openBindingPicker('top.v', { note: () => { /* 略 */ }, openFile: () => { /* 略 */ }, onChanged: () => { /* 略 */ } });
    expect(sp.mock.calls.length, '二级 Esc 后一级再现一发＝共 3 发').toBe(3);
  });
});
