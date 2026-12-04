import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/PartSearchDialog.tsx'), 'utf8');

describe('R667gy：部件搜索框具名', () => {
  it('输入框不再只靠占位符当名字', () => {
    // R667sz：输入框后来补了 className（样式钩子），旧钉按相邻两行咬死必红；
    // 改为锚点后 160 字符窗内必须出现 aria-label，仍防「只靠 placeholder」回潮。
    const s = src();
    expect(s).toMatch(/data-part-search-input[\s\S]{0,160}?aria-label=\{t\('搜索部件'\)\}/);
    expect(s, '占位符仍在但不再承担名字').toContain('placeholder=');
  });
});
