import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

describe('R667bc 搜索截断话说人话', () => {
  it('屏幕串不再带「命中帽/文件帽/扫描帽/字节帽」', () => {
    const s = read('src/app/SearchView.tsx');
    expect(s).not.toContain("t('命中太多——这次只回前");
    expect(s).not.toContain("t('含命中的文件太多——这次只回前");
    expect(s).not.toContain("t('工程太大——只翻了前");
    expect(s).not.toContain("t('工程太大——读取量到帽");
    expect(s).toContain("t('命中太多——这次只显示前 {n} 处。'");
    expect(s).toContain("t('工程太大——读取量到上限，只查了 {n} 个文件。'");
    expect(s).toContain("t('{n} 处命中 · {m} 个文件'");
  });

  it('en 词条同步且旧键清走', () => {
    const en = read('src/i18n/en.ts');
    expect(en).toContain("'命中太多——这次只显示前 {n} 处。'");
    expect(en).toContain("'{n} 处命中 · {m} 个文件'");
    expect(en).not.toContain("'命中太多——这次只回前 {n} 处（命中帽）。'");
    expect(en).not.toContain("'{n} 处命中 · {m} 份文件'");
  });
});
