// R640：memdataInit 回写面定罪册——restoreMemoryData 真打（混合 x 位串不再塌全 x）＋MemoryViewModal 源钉。
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { restoreMemoryData } from '../../src/lib/sandboxCatalog';

(globalThis as any).window = (globalThis as any).window || {};

const mkCase = (init: string[], bits = 5) => {
  const sets: Array<[number, string]> = [];
  const Ctor = {
    xes: vi.fn(() => ({ tag: 'xes' })),
    fromBin: vi.fn((bin: string) => ({ tag: `fromBin:${bin}` })),
  };
  const mem = {
    get: (a: number) => (a === 0 ? { constructor: Ctor } : { constructor: Ctor }),
    set: (a: number, v: any) => { sets.push([a, v.tag]); },
  };
  const cell = {
    memdata: mem,
    get: (k: string) => (k === 'type' ? 'Memory' : k === 'memdataInit' ? init : k === 'bits' ? bits : undefined),
    trigger: vi.fn(),
  };
  const paper = { model: { getCells: () => [cell] } };
  return { paper, Ctor, sets };
};

describe('restoreMemoryData R640 修复面', () => {
  it('混合 x 位串（"10x01"）＝fromBin 原样保位——旧形 /x/i 判整字 xes＝丢 definite 位', () => {
    const { paper, Ctor, sets } = mkCase(['10x01']);
    restoreMemoryData(() => paper);
    expect(Ctor.fromBin).toHaveBeenCalledWith('10x01', 5);
    expect(Ctor.xes).not.toHaveBeenCalled();
    expect(sets).toEqual([[0, 'fromBin:10x01']]);
  });

  it('纯 x 字（含单字符兜底形 "x"）＝xes 全宽——无 fromBin 乱码', () => {
    const { paper, Ctor, sets } = mkCase(['x', 'xxxxx']);
    restoreMemoryData(() => paper);
    expect(Ctor.xes).toHaveBeenCalledTimes(2);
    expect(Ctor.xes).toHaveBeenCalledWith(5);
    expect(Ctor.fromBin).not.toHaveBeenCalled();
    expect(sets).toEqual([[0, 'xes'], [1, 'xes']]);
  });

  it('纯 01 全宽字＝fromBin（回归护旧形）', () => {
    const { paper, sets } = mkCase(['00101', '11111']);
    restoreMemoryData(() => paper);
    expect(sets).toEqual([[0, 'fromBin:00101'], [1, 'fromBin:11111']]);
  });
});

describe('MemoryViewModal R640 修复面（源钉・尺按代码原文形，死路㊳）', () => {
  const src = readFileSync(resolve(__dirname, '../../src/components/MemoryViewModal.tsx'), 'utf8');
  it('等长/任意长 x 串放行（⛔ 单字符 "x" 独苗——显示形本就是全宽位串）', () => {
    expect(src).toContain("/^x+$/i.test(s)");
    expect(src).not.toMatch(/s === 'x'\)/);
  });
});
