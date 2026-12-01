// R642：graph 主闸 BOM 剥除册——带 BOM 的 .djs 不得假 PARSE_ERROR（JS 主闸；Rust 镜像同批，
// 对拍由 cargo graph_read_fixture_parity 既有尺守护）。真打 graphReadReply/hierarchyReply/drcReply。
import { describe, expect, it } from 'vitest';
import { graphReadReply } from '../../shared/graphModel';
import { hierarchyReply } from '../../shared/graphHierarchy';
import { drcReply } from '../../shared/graphDrc';

const DJS_BOM = '﻿' + JSON.stringify({
  cells: [
    { id: 'a', type: 'And', isLink: false },
    { id: 'b', type: 'Or', isLink: false },
    { id: 'L', isLink: true, source: { id: 'a', port: 'out' }, target: { id: 'b', port: 'in1' } },
  ],
});

describe('graph 家族主闸 R642 BOM 修复面', () => {
  it('graph.read 内核：BOM 档＝正常读数形（⛔ 假 PARSE_ERROR verdict）', () => {
    const r = graphReadReply('m.djs', Buffer.byteLength(DJS_BOM, 'utf8'), DJS_BOM, {}) as any;
    expect(r.verdict, JSON.stringify(r)).toBeUndefined();
    expect(Array.isArray(r.cells)).toBe(true);
  });

  it('graph.hierarchy：BOM 档过主闸＋次级 readCellTree 同读（链式自愈）', () => {
    const r = hierarchyReply('m.djs', Buffer.byteLength(DJS_BOM, 'utf8'), DJS_BOM, {}) as any;
    expect(r.verdict, JSON.stringify(r)).toBeUndefined();
    expect(Array.isArray(r.flat)).toBe(true);
  });

  it('graph.drc：BOM 档过闸进七规则（drc 自己的剥 BOM 二次读与主闸同尺）', () => {
    const r = drcReply('m.djs', Buffer.byteLength(DJS_BOM, 'utf8'), DJS_BOM, {}) as any;
    expect(r.verdict, JSON.stringify(r)).toBeUndefined();
    expect(Array.isArray(r.issues)).toBe(true);
  });

  it('真坏 JSON 仍＝PARSE_ERROR verdict 支（⛔ 修复把诚实脸修没）', () => {
    const r = graphReadReply('bad.djs', 3, '﻿{nope', {}) as any;
    expect(r.verdict).toBe('PARSE_ERROR');
  });

  it('无 BOM 旧形零回归（行为逐字不变）', () => {
    const plain = DJS_BOM.slice(1);
    const a = graphReadReply('m.djs', 0, plain, {}) as any;
    const b = graphReadReply('m.djs', 0, DJS_BOM, {}) as any;
    expect(JSON.stringify(a.cells)).toBe(JSON.stringify(b.cells));
  });
});
