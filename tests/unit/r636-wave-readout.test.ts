// R636：波形读数形源码钉——面板 hexVal 走 BigInt（与 waveExport 导出列同码，>53 位不失真）；
// 自动补入通道的 bits 按观测宽度单向自愈（桥兜底 'x' 单字符不再把总线钉死成 1-bit 行）。
// 引擎字据（.tmpbuild/r636-probe3.out）：toString()＝"Vector3vl "+toBin()，toBin 每位一字符
// 永不塌缩——位数长＝唯一位宽真相，⛔ 猜 lk.get('bits')（声明缺/坏时＝假 1-bit）。
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');

describe('waveform readout faces（R636 源码钉）', () => {
  const src = readFileSync(join(REPO, 'src', 'components', 'WaveformPanel.tsx'), 'utf8');

  it('hexVal＝BigInt 口径（⛔ parseInt 的 53 位精度墙・与导出列同码）', () => {
    expect(src).toMatch(/function hexVal[\s\S]{0,400}?BigInt\('0b' \+ bin\)/);
    expect(src).not.toMatch(/function hexVal[\s\S]{0,200}?parseInt\(bin/);
  });

  it('bits 自愈：观测宽度>声明时升位（同引用零重渲染路在）', () => {
    expect(src).toContain('c.bits >= vLen) return prev');            // 无差＝同引用
    expect(src).toContain('{ ...x, bits: vLen }');                   // 有差＝单向升
  });

  it('PNG 导出口存在且画现屏 canvas（dpr 分辨率随画布本体）', () => {
    expect(src).toContain('downloadWavePng');
    expect(src).toContain('data-testid="wave-export-png"');
  });
});
