import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = (file: string): string => readFileSync(resolve(process.cwd(), file), 'utf8').replace(/\r\n/g, '\n');

describe('R729：端口配置弹窗按钮回到 24px 点击地板', () => {
  it('寄存器端口弹窗关闭钮不再只有字形大小', () => {
    const s = src('src/components/DffPortsModal.tsx');
    expect(s).not.toContain("padding: '1px 8px'");
    expect(s).toContain('minHeight: 24, minWidth: 24');
  });

  it('存储器端口弹窗关闭钮与读写口删除钮都不低于 24px', () => {
    const s = src('src/components/MemPortsModal.tsx');
    expect(s).not.toContain("padding: '1px 8px'");
    expect(s).not.toContain("padding: '1px 7px'");
    expect((s.match(/minHeight: 24, minWidth: 24/g) ?? []).length).toBeGreaterThanOrEqual(3);
  });
});
