import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R795：寄存器/存储器端口表控件 ≥24px', () => {
  const read = (p: string): string => readFileSync(resolve(process.cwd(), p), 'utf8').replace(/\r\n/g, '\n');

  it('DFF boxStyle 有 minHeight 24，复选框 label 也垫到 24', () => {
    const s = read('src/components/DffPortsModal.tsx');
    expect(s).toContain("const boxStyle = { padding: '1px 4px', minHeight: 24, boxSizing: 'border-box' as const");
    expect(s).toContain('width: 96, minHeight: 24, cursor');
  });

  it('MEM boxStyle 有 minHeight 24', () => {
    expect(read('src/components/MemPortsModal.tsx')).toContain("const boxStyle = { padding: '1px 4px', minHeight: 24, boxSizing: 'border-box' as const");
  });
});
