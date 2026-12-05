import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R986：快速选择/快速输入对比度收口', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/app/quickInput/QuickInputLayer.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('输入框与确认框主按钮走按钮令牌，危险确认仍用 danger', () => {
    expect(source).toContain("style={{ background: 'var(--button-bg)', color: 'var(--button-fg)' }}");
    expect(source).toContain("background: o.danger ? 'var(--danger)' : 'var(--button-bg)'");
    expect(source).toContain("color: 'var(--button-fg)'");
  });

  it('选项说明与确认详情改用次级文字色', () => {
    expect(source).toContain("color: 'var(--text-secondary)' }}>{o.detail}");
    expect(source).toContain("className=\"ml-2 text-[var(--fs-sm)]\" style={{ color: 'var(--text-secondary)' }}");
    expect(source).toContain("className=\"text-[var(--fs-sm)] font-mono break-all\" style={{ color: 'var(--text-secondary)' }}");
  });
});
