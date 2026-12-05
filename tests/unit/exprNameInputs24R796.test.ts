import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R796：表达式生成弹窗窄输入补 24px', () => {
  it('输出名与部件名都有 minHeight 24', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/components/ExprGenDialog.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect(s).toContain("width: 72, flexShrink: 0, minHeight: 24, padding: '3px 8px'");
    expect(s).toContain("flex: 1, minHeight: 24, padding: '3px 8px'");
  });
});
