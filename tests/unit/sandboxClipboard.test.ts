// AI生成
// 第十一轮深挖回归：画布内复制粘贴的**字段保真**。
//
// 缺陷形状（R11.1）：copySelection 的白名单只带 type/position/bits/net/label/celltype/
// propagation/size/angle（＋注释 attrs/子电路 subcircuitGraph），对照三条既有通道
// —— serializePaper（存盘）、loadCells（装载）、overlayAnnotations（展开图）——
// 漏了：mirror（镜像态）、ctorParams 整套（polarity/initial/constant/groups/slice/
// extend/rdports/wrports/states/trans_table/inputs/signed…构造期参数）、
// memdataInit（内存内容）、order（引脚排序）。
// 后果：Ctrl+C/V 与 Ctrl+D（duplicateSelection 复用同两函数）粘贴出的器件
// 丢镜像形状、丢控制脚、常量归零、Memory 端口配置与内容全丢、引脚序错乱。
// 修法：收集器抽成纯函数（本文件直测），白名单补齐；恢复侧走 ctorParams＋memdata。
// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { collectClipboardCells } from '../../src/lib/sandboxClipboard';

/** mock joint cell：get(k) 查表；isLink 恒 false（器件） */
function mkCell(id: string, props: Record<string, any>) {
  return {
    id,
    isLink: () => false,
    get: (k: string) => props[k],
    position: () => props.position,
  };
}
/** mock paper：cells + links（links 用 joint 形 source/target） */
function mkPaper(cells: any[], links: any[] = []) {
  return { model: { getCells: () => cells, getLinks: () => links } };
}

describe('R11.1：复制粘贴字段保真', () => {
  it('镜像门（mirror）必须进剪贴板——粘贴丢镜像是缺陷', () => {
    const gate = mkCell('g1', { type: 'And', position: { x: 1, y: 2 }, mirror: { h: true } });
    const clip = collectClipboardCells(mkPaper([gate]), new Set(['g1']))!;
    expect(clip.cells).toHaveLength(1);
    expect(clip.cells[0].mirror).toEqual({ h: true });
  });

  it('构造期参数整套（Dff polarity/initial、Constant 值、Memory rdports）必须进剪贴板', () => {
    const dff = mkCell('d1', { type: 'Dff', position: { x: 0, y: 0 }, bits: 4, polarity: { clock: 1, arst: 1 }, initial: '0101' });
    const konst = mkCell('k1', { type: 'Constant', position: { x: 9, y: 9 }, constant: '1010' });
    const mem = mkCell('m1', { type: 'Memory', position: { x: 5, y: 5 }, bits: 8, abits: 3, rdports: [{}], wrports: [] });
    const clip = collectClipboardCells(mkPaper([dff, konst, mem]), new Set(['d1', 'k1', 'm1']))!;
    const d = clip.cells.find((c: any) => c.id === undefined && c.type === 'Dff' && c.polarity)!;
    expect(d.polarity).toEqual({ clock: 1, arst: 1 });
    expect(d.initial).toBe('0101');
    expect(clip.cells.find((c: any) => c.type === 'Constant')!.constant).toBe('1010');
    expect(clip.cells.find((c: any) => c.type === 'Memory')!.rdports).toEqual([{}]);
  });

  it('Memory 内存内容（memdataInit）与引脚排序键（order）必须进剪贴板', () => {
    const mem = mkCell('m1', { type: 'Memory', position: { x: 0, y: 0 }, memdataInit: ['00000000', '11111111'] });
    const inp = mkCell('i1', { type: 'Input', position: { x: 1, y: 1 }, order: 3 });
    const clip = collectClipboardCells(mkPaper([mem, inp]), new Set(['m1', 'i1']))!;
    expect(clip.cells.find((c: any) => c.type === 'Memory')!.memdataInit).toEqual(['00000000', '11111111']);
    expect(clip.cells.find((c: any) => c.type === 'Input')!.order).toBe(3);
  });

  it('连线只收两端都在选集的，端点记 idx（与旧行为同形）', () => {
    const a = mkCell('a', { type: 'And', position: { x: 0, y: 0 } });
    const b = mkCell('b', { type: 'And', position: { x: 1, y: 1 } });
    const c = mkCell('c', { type: 'And', position: { x: 2, y: 2 } });
    const links = [
      { get: (k: string) => (k === 'source' ? { id: 'a', port: 'out' } : { id: 'b', port: 'in1' }) },
      { get: (k: string) => (k === 'source' ? { id: 'a', port: 'out' } : { id: 'c', port: 'in1' }) },
    ];
    const clip = collectClipboardCells(mkPaper([a, b, c], links), new Set(['a', 'b']))!;
    expect(clip.links).toHaveLength(1);
    expect(clip.links[0]).toMatchObject({ from: 0, to: 1, fromPort: 'out', toPort: 'in1' });
  });

  it('注释仍带 attrs（原行为保留），未选中器件不进剪贴板', () => {
    const ann = mkCell('n1', { type: 'Annotation', position: { x: 0, y: 0 }, attrs: { label: { text: 'hi' } } });
    const other = mkCell('x', { type: 'And', position: { x: 1, y: 1 } });
    const clip = collectClipboardCells(mkPaper([ann, other]), new Set(['n1']))!;
    expect(clip.cells).toHaveLength(1);
    expect(clip.cells[0].attrs).toEqual({ label: { text: 'hi' } });
  });
});