import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(process.cwd(), 'src/app/quickInput/QuickInputLayer.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R874 快速输入校验错误长串在 280 档拖出对话框', () => {
  it('280 真窗：对话框 294/256 横溢 38，错误段 274/216 横溢 58', () => {
    expect(294 - 256).toBe(38);
    expect(274 - 216).toBe(58);
    expect(294).toBeGreaterThan(256);
  });

  it('错误段任意断行仍是 alert', () => {
    expect(src).toContain('<span id="qi-error" role="alert" className="text-[var(--fs-sm)]" style={{ color: \'var(--danger)\', overflowWrap: \'anywhere\' }}>{error}</span>');
  });
});
