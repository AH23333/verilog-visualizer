// R634：波形导出形的体检补洞正身——CSV 值形三钉（多位前导零／x z 保形／>53 位总线精度）
// ＋表头形状＋转义＋空历史。纯函数直打，⛔ 起浏览器。
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { waveTransitionsToCsv } from '../../src/lib/waveExport';

const REPO = join(__dirname, '..', '..');

const H = (entries: Array<[string, Array<{ t: number; v: string }>]>) => new Map(entries);

describe('waveTransitionsToCsv（R634 导出形）', () => {
  it('表头六列固定，行按通道序', () => {
    const csv = waveTransitionsToCsv([{ name: 'clk', bits: 1 }], H([['clk', [{ t: 0, v: '0' }, { t: 3, v: '1' }]]]));
    const lines = csv.trimEnd().split('\r\n');
    expect(lines[0]).toBe('tick,net,bits,value_bin,value_hex,value_dec');
    expect(lines).toHaveLength(3);
    expect(lines[1]).toBe('0,clk,1,0,0,0');
    expect(lines[2]).toBe('3,clk,1,1,1,1');
  });

  it('多位总线口保形：前导零原样进 bin 列（⛔ 被折成十进制短值）', () => {
    const csv = waveTransitionsToCsv([{ name: 'bus', bits: 8 }], H([['bus', [{ t: 5, v: '0101' }]]]));
    expect(csv).toContain('5,bus,8,0101,5,5');
    expect(csv).not.toContain('5,bus,8,101');
  });

  it('含 x/z 的值：bin 列全保形，hex/dec 留空（⛔ 面板短标签的 "x" 折法进导出）', () => {
    const csv = waveTransitionsToCsv([{ name: 'q', bits: 4 }], H([['q', [{ t: 0, v: 'xxxx' }, { t: 9, v: '10x1' }]]]));
    expect(csv).toContain('0,q,4,xxxx,,');
    expect(csv).toContain('9,q,4,10x1,,');
  });

  it('64 位总线精度：BigInt 换算（>53 位 Number 会静默失真）', () => {
    const bin = '1111111111111111111111111111111111111111111111111111111111111111';
    const csv = waveTransitionsToCsv([{ name: 'wide', bits: 64 }], H([['wide', [{ t: 1, v: bin }]]]));
    expect(csv).toContain(',ffffffffffffffff,18446744073709551615');
  });

  it('网名含逗号＝RFC4180 引号化；干净名不滥加引号', () => {
    const csv = waveTransitionsToCsv([{ name: 'a,b', bits: 1 }], H([['a,b', [{ t: 0, v: '1' }]]]));
    expect(csv).toContain('"a,b"');
    expect(csv.split('\r\n')[1].startsWith('0,"a,b",1,')).toBe(true);
  });

  it('通道无历史＝零行（⛔ 造空 tick 假行）；整体空＝只表头带尾行符', () => {
    expect(waveTransitionsToCsv([{ name: 'x', bits: 1 }], new Map())).toBe('tick,net,bits,value_bin,value_hex,value_dec\r\n');
    expect(waveTransitionsToCsv([{ name: 'x', bits: 1 }], H([['x', []]]))).toBe('tick,net,bits,value_bin,value_hex,value_dec\r\n');
  });

  it('零宽值不进 radix（""≠0）', () => {
    const csv = waveTransitionsToCsv([{ name: 'n', bits: 1 }], H([['n', [{ t: 0, v: '' }]]]));
    expect(csv).toContain('0,n,1,"",,');
  });

  it('源码钉：面板两颗导出按钮带 testid 且吃 histRef 全量（薄 UI 面＝锚点在码上，⛔ 真窗碰按钮）', () => {
    const src = readFileSync(join(REPO, 'src', 'components', 'WaveformPanel.tsx'), 'utf8');
    expect(src).toContain('data-testid="wave-export-csv"');
    expect(src).toContain('data-testid="wave-export-png"');
    expect(src).toContain('waveTransitionsToCsv(channels, histRef.current)');   // 数据源＝迁移历史全量，⛔ 只截可见像素
  });
});
