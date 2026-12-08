// AI生成
// 第十四轮深挖回归：沙盒「综合网表」导出的**扇入保真**。
//
// 缺陷形状（R14.1）：generateVerilog 的 inPorts 硬编码 ['in1','in2']（Not 例外 'in'）——
// 而沙盒右键菜单「输入引脚数」允许把 And/Or/Nand/Nor/Xor/Xnor 的扇入改到 2–16
// （inputs 构造参数，serializePaper 经 DEVICE_PARAM_KEYS 保存）。扇入 >2 的门导出
// 网表时第 in3 起的输入脚整批丢失 ⇒ `and g1(y, n1, n1)`（3 输入门只剩两输入）——
// 电气正确性 bug。对照 shared/djsVerilog.ts 的 inPortsOfGate：按连线动态收全部
// /^in\d*$/ 目标端口再按数字排序——那条通道是对的，唯独本文件旧形硬编码。
// 修法：扇入读器件的 inputs 参数（Not 恒 1；缺席回落 2——保持旧形缺省）。
// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { generateVerilog } from '../../src/utils/sandboxVerilog';

/** mock 器件 cell：get(k) 查 props 表；isLink 恒 false */
function cell(id: string, type: string, props: Record<string, any> = {}) {
  return {
    id,
    isLink: () => false,
    get: (k: string) => (k in props ? props[k] : k === 'type' ? type : undefined),
  };
}
/** mock 连线：get('source'/'target'/'netname'/'bits') */
function link(src: { id: string; port: string }, tgt: { id: string; port: string }, netname: string) {
  const data = { source: src, target: tgt, netname, bits: 1 };
  return { get: (k: string) => (data as any)[k] };
}
function mkPaper(cells: any[], links: any[]) {
  return { model: { getCells: () => cells, getLinks: () => links } };
}

describe('R14.1：网表导出扇入保真', () => {
  it('3 输入与门：实例化必须带满三个输入网（旧形只剩两个）', () => {
    const cells = [
      cell('a', 'Input', { net: 'a' }),
      cell('g', 'And', { inputs: 3 }),
      cell('o', 'Output', { net: 'y' }),
    ];
    const links = [
      link({ id: 'a', port: 'out' }, { id: 'g', port: 'in1' }, 'n1'),
      link({ id: 'a', port: 'out' }, { id: 'g', port: 'in2' }, 'n2'),
      link({ id: 'a', port: 'out' }, { id: 'g', port: 'in3' }, 'n3'),
      link({ id: 'g', port: 'out' }, { id: 'o', port: 'in' }, 'y'),
    ];
    const v = generateVerilog(mkPaper(cells, links), 'three_input');
    // 驱动端口 a:out 的组名＝第一条连线 netname（n1）⇒ 三脚同网 n1（电气正确）
    expect(v).toMatch(/and g\d+\(y, n1, n1, n1\)/);
  });

  it('默认 2 输入门（无 inputs 参数）行为不变：仍是两个输入', () => {
    const cells = [
      cell('a', 'Input', { net: 'a' }),
      cell('g', 'And', {}),
      cell('o', 'Output', { net: 'y' }),
    ];
    const links = [
      link({ id: 'a', port: 'out' }, { id: 'g', port: 'in1' }, 'n1'),
      link({ id: 'a', port: 'out' }, { id: 'g', port: 'in2' }, 'n2'),
      link({ id: 'g', port: 'out' }, { id: 'o', port: 'in' }, 'y'),
    ];
    const v = generateVerilog(mkPaper(cells, links), 'two_input');
    expect(v).toMatch(/and g\d+\(y, n1, n1\)/);
    expect(v).not.toMatch(/and g\d+\(y, n1, n1, n1\)/);
  });

  it('4 输入或门：四脚齐全（含未连线脚的 x 兜底在旧形即有，此处验连了的脚）', () => {
    const cells = [
      cell('a', 'Input', { net: 'a' }),
      cell('b', 'Input', { net: 'b' }),
      cell('g', 'Or', { inputs: 4 }),
      cell('o', 'Output', { net: 'y' }),
    ];
    const links = [
      link({ id: 'a', port: 'out' }, { id: 'g', port: 'in1' }, 'na'),
      link({ id: 'b', port: 'out' }, { id: 'g', port: 'in2' }, 'nb'),
      link({ id: 'a', port: 'out' }, { id: 'g', port: 'in3' }, 'nc'),
      link({ id: 'b', port: 'out' }, { id: 'g', port: 'in4' }, 'nd'),
      link({ id: 'g', port: 'out' }, { id: 'o', port: 'in' }, 'y'),
    ];
    const v = generateVerilog(mkPaper(cells, links), 'four_input');
    expect(v).toMatch(/or g\d+\(y, na, nb, na, nb\)/);
  });

  it('非门不受影响（恒一脚）', () => {
    const cells = [
      cell('a', 'Input', { net: 'a' }),
      cell('g', 'Not', {}),
      cell('o', 'Output', { net: 'y' }),
    ];
    const links = [
      link({ id: 'a', port: 'out' }, { id: 'g', port: 'in' }, 'n1'),
      link({ id: 'g', port: 'out' }, { id: 'o', port: 'in' }, 'y'),
    ];
    const v = generateVerilog(mkPaper(cells, links), 'not_gate');
    expect(v).toMatch(/not g\d+\(y, n1\)/);
  });

  it('UI-PENDING-80-1：两条拓扑独立的线同名时导出消歧，不静默并网', () => {
    const cells = [
      cell('a', 'Input', { net: 'a' }),
      cell('b', 'Input', { net: 'b' }),
      cell('g', 'And', { inputs: 2 }),
      cell('o', 'Output', { net: 'y' }),
    ];
    const links = [
      link({ id: 'a', port: 'out' }, { id: 'g', port: 'in1' }, 'w1'),
      link({ id: 'b', port: 'out' }, { id: 'g', port: 'in2' }, 'w1'),
      link({ id: 'g', port: 'out' }, { id: 'o', port: 'in' }, 'y'),
    ];
    const v = generateVerilog(mkPaper(cells, links), 'same_netname');
    // 两个 input 端口必须仍是两路；同名的一组保留 w1，另一组加 _2，门输入不得都落到 w1。
    expect(v).toContain('input  w1');
    expect(v).toContain('input  w1_2');
    expect(v).toMatch(/and g\d+\(y, w1, w1_2\)/);
    expect(v).not.toMatch(/and g\d+\(y, w1, w1\)/);
  });
});