// R639：MemoryViewModal 位宽算术四定罪面——薄 UI 源钉册（纪律同 r636 三源钉）。
// 定罪形：`1 << bits`/`1 << abits` int32 环绕＋parseInt 精度墙（Memory 数据字 ≥31 位现场）。
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(__dirname, '../../src/components/MemoryViewModal.tsx'), 'utf8');

describe('MemoryViewModal R639 修复面（源钉）', () => {
  it('commit 范围判定＝BigInt 移位（⛔ `1 << bits`：31→负、32→mod32 环绕）', () => {
    expect(src).toContain('1n << BigInt(bits)');
    expect(src).not.toMatch(/if \(n >= \(1 << bits\)\)/);
    expect(src).toContain('const n = BigInt(s);');
  });

  it('十进制读数 decOf＝BigInt（⛔ parseInt(bin, 2) 精度墙，同 R636 hexVal 族）', () => {
    expect(src).toContain('BigInt(`0b${bin}`)');
    // 尺只认代码形（带空格）——注释里复盘旧形是文档不是病灶
    expect(src).not.toMatch(/parseInt\(bin, 2\)/);
  });

  it('标题字数展示用 capped（⛔ `1 << abits` 无帽——abits≥31 显示乱数且与实展行数脱钩）', () => {
    expect(src).toMatch(/words: 1 << capped/);
    expect(src).not.toMatch(/words: 1 << abits/);
  });

  it('编辑提示上界＝BigInt（⛔ `(1 << bits) - 1` 文案乱数）', () => {
    expect(src).toContain('String((1n << BigInt(bits)) - 1n)');
    expect(src).not.toMatch(/max: \(1 << bits\) - 1/);
  });

  it('算术语义自证：旧形在 bits=31/32 判错，新形判对（复算钉）', () => {
    expect((1 << 31) < 0).toBe(true);                      // 旧形：负数＝任何 n 都被拒
    expect(1 << 32).toBe(1);                                // 旧形：mod32 环绕
    expect((1n << 31n) > 0n && (1n << 32n) > 0n).toBe(true); // 新形：正解
  });
});
