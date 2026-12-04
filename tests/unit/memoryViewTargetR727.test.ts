import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R727：存储器查看器按钮回到 24px 点击地板', () => {
  const src = (): string => readFileSync(resolve(process.cwd(), 'src/components/MemoryViewModal.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('清零/全置 1/关闭三颗不再用 2px 竖内边距压成小目标', () => {
    const s = src();
    expect(s).not.toContain("padding: '2px 8px'");
    expect(s).toContain('data-mem-fill="0"');
    expect(s).toContain('data-mem-fill="1"');
    expect(s).toContain('width: 24, height: 24');
  });

  it('每行「编辑」与编辑输入框都不低于 24px', () => {
    const s = src();
    expect(s).toContain('width: 90, minHeight: 24');
    expect(s).toContain('minHeight: 24, minWidth: 24');
  });
});
