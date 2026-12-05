import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R778：部件搜索弹窗关闭钮 24px 点击地板', () => {
  it('关闭钮有 24×24 盒子并居中图标', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/components/PartSearchDialog.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect(s).toMatch(/aria-label=\{t\('关闭'\)\} style=\{\{\s*flex: 'none', width: 24, height: 24,[\s\S]*?justifyContent: 'center', padding: 0,/);
  });
});
