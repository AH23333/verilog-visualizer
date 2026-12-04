import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R730：表达式生成弹窗示例与勾选行回到 24px 点击地板', () => {
  const src = (): string => readFileSync(resolve(process.cwd(), 'src/components/ExprGenDialog.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('示例芯片不再用 2px 竖内边距压成小目标', () => {
    const s = src();
    expect(s).not.toContain("padding: '2px 8px'");
    expect(s).toContain("minHeight: 24, padding: '0 8px'");
  });

  it('两个勾选行本身也不低于 24px', () => {
    const s = src();
    expect((s.match(/minHeight: 24, fontSize: 'var\(--fs-sm\)'/g) ?? []).length).toBe(2);
  });
});
