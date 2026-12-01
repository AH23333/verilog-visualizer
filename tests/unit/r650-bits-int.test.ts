/**
 * R650 册：位宽取数面的「小数/负数/毒串」三患种封死钉。
 * 病灶＝`Number(x)||d` 只防 NaN 不防负数与小数、`Number(x ?? 1)` 连 NaN 都不防——
 * 负数直落 `'x'.repeat(-3)`＝RangeError（炸或被 catch 吞成假失败）、小数直落
 * `BigInt(8.7)`＝RangeError 与 `padStart(8.5)`＝静默 8（显示与 commit 两张嘴）。
 * 字据＝node 实测：repeat NaN=''（静默）、repeat -3/1e9=RangeError、BigInt 8.7=RangeError、
 * new Array(2.5)=RangeError。修形一律源头截 int＋底/顶帽；本册＝源钉（薄 UI 无纯逻辑出口）。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = {
  mem: resolve(__dirname, '../../src/components/MemoryViewModal.tsx'),
  sb: resolve(__dirname, '../../src/components/SandboxCanvas.tsx'),
  dff: resolve(__dirname, '../../src/components/DffPortsModal.tsx'),
  step: resolve(__dirname, '../../src/lib/simStepOnce.ts'),
  menu: resolve(__dirname, '../../src/lib/sandboxCellMenu.ts'),
};
const read = (p: string) => readFileSync(p, 'utf8');

describe('R650 位宽取数源钉', () => {
  it('MemoryViewModal：bits/abits 双尺（trunc＋底 1）', () => {
    const t = read(SRC.mem);
    expect(t).toMatch(/const bits = Math\.max\(1, Math\.trunc\(Number\(cell\.get\('bits'\)\) \|\| 1\)\);/);
    expect(t).toMatch(/const abits = Math\.max\(1, Math\.trunc\(Number\(cell\.get\('abits'\)\) \|\| 2\)\);/);
  });

  it('SandboxCanvas：sbBitsInt 主人＋三臂全走尺（⛔ 裸 Number 复活）', () => {
    const t = read(SRC.sb);
    expect(t).toMatch(/const sbBitsInt = \(raw: unknown, dflt: number\): number => \{/);
    expect(t).toMatch(/return Number\.isFinite\(n\) \? Math\.min\(4096, Math\.max\(1, n\)\) : dflt;/);
    expect((t.match(/sbBitsInt\(\(v as any\)\?\.bits \?\? c\.get\('bits'\), 1\)/g) || []).length).toBe(3);
    expect(t).not.toMatch(/const bits = Number\(\(v as any\)\?\.bits/);
  });

  it('DffPortsModal：初始与 onChange 双臂截 int', () => {
    const t = read(SRC.dff);
    expect(t).toMatch(/Math\.min\(32, Math\.trunc\(Number\(cell\.get\('bits'\)\) \|\| 1\)\)/);
    expect(t).toMatch(/setBits\(Math\.trunc\(Number\(e\.target\.value\) \|\| 0\)\)/);
  });

  it('simStepOnce：写电平臂钳 int（⛔ 负 bits 的 RangeError 被 try 吞成静默失败）', () => {
    const t = read(SRC.step);
    expect(t).toMatch(/const bits = Math\.max\(1, Math\.min\(4096, Math\.trunc\(Number\(cell\.get\('bits'\)\) \|\| 1\)\)\);/);
  });

  it('sandboxCellMenu：填充臂与 abitsN 同尺（负/毒串不再靠 catch 兜谎）', () => {
    const t = read(SRC.menu);
    expect(t).toMatch(/const nBits = Math\.max\(1, Math\.min\(4096, Math\.trunc\(Number\(cell\.get\('bits'\)\) \|\| 1\)\)\);/);
  });

  it('语义自证：sbBitsInt 归一函数尺（复刻形现算四患种）', () => {
    const sbBitsInt = (raw: unknown, dflt: number): number => {
      const n = Math.trunc(Number(raw));
      return Number.isFinite(n) ? Math.min(4096, Math.max(1, n)) : dflt;
    };
    expect(sbBitsInt('abc', 1)).toBe(1);      // 毒串＝回缺省（旧形 NaN 直落 repeat=''）
    expect(sbBitsInt(-3, 1)).toBe(1);         // 负（旧形 repeat(-3) RangeError）
    expect(sbBitsInt(8.5, 1)).toBe(8);        // 小数（旧形 BigInt(8.5) RangeError）
    expect(sbBitsInt(1e9, 1)).toBe(4096);     // 巨值（旧形 repeat(1e9) RangeError）
    expect(sbBitsInt(undefined, 2)).toBe(2);  // 缺字段＝缺省
    expect(sbBitsInt(16, 1)).toBe(16);        // 正常值零回归
  });
});
