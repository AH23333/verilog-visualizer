import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R794：状态机转移表单元格控件统一 24px 高', () => {
  const s = (): string => readFileSync(resolve(process.cwd(), 'src/components/FsmTableModal.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('cellInput 带 minHeight 24 与 border-box', () => {
    expect(s()).toContain("width: 8 + 12 * Math.max(1, width), minHeight: 24, boxSizing: 'border-box' as const");
  });

  it('StateSelect 带 minHeight 24', () => {
    expect(s()).toContain("style={{ width: 76, flex: '0 0 76px', minHeight: 24, boxSizing: 'border-box'");
  });

  it('四颗元数据输入带 minHeight 24', () => {
    expect(s()).toContain("style={{ width: 52, minHeight: 24, boxSizing: 'border-box'");
  });
});
