import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R1030：单组位宽方案的端口与英文单数读数', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/components/BusWidthDialog.tsx'), 'utf8').replace(/\r\n/g, '\n');
  const en = readFileSync(resolve(process.cwd(), 'src/i18n/en.ts'), 'utf8').replace(/\r\n/g, '\n');

  it('只有一组时不再写成 in0…in0', () => {
    expect(src).toContain('const ports = n <= 1');
    expect(src).toContain("? (isSplitter ? 'out0 / in' : 'in0 / out')");
    expect(src).toContain('? `out0…out${n - 1} / in` : `in0…in${n - 1} / out`');
  });

  it('单组结果行走单数词条', () => {
    expect(src).toContain("t('结果：1 组 × {gw} 位 = {total} 位', { gw: groupWidth, total: groupWidth })");
    expect(src).toContain("t('结果：1 组 × 1 位 = 1 位')");
    expect(en).toContain("'结果：1 组 × {gw} 位 = {total} 位': 'Result: 1 group × {gw} bits = {total} bits'");
    expect(en).toContain("'结果：1 组 × 1 位 = 1 位': 'Result: 1 group × 1 bit = 1 bit'");
  });

  it('多组仍走原复数词条', () => {
    expect(src).toContain("t('结果：{n} 组 × {gw} 位 = {total} 位', { n, gw: groupWidth, total: n * groupWidth })");
    expect(src).toContain("<span>{t('（端口 {ports}）', { ports })}</span>");
  });
});
