import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/StatusBar.tsx'), 'utf8');

describe('R667uh：状态栏读数钮不再把当前值念丢', () => {
  it('语言/缩进/行尾/编码四颗都把值并进可访问名', () => {
    const s = src();
    expect(s).toContain("aria-label={t('语言模式：{lang}（点击选择）', { lang: langLabel(lang) })}");
    expect(s).toContain("aria-label={t('缩进：{value}（点击选择）'");
    expect(s).toContain("aria-label={t('行尾序列：{eol}（点击选择）', { eol })}");
    expect(s).toContain("aria-label={t('文件编码：{enc}（点击选择）', { enc: encodingLabel(enc) })}");
  });

  it('不再用只讲动作的 aria-label 盖掉可见读数', () => {
    const s = src();
    expect(s).not.toContain("aria-label={t('选择语言模式')}");
    expect(s).not.toContain("aria-label={t('选择缩进（单位与宽度）')}");
    expect(s).not.toContain("aria-label={t('选择行尾序列')}");
    expect(s).not.toContain("aria-label={t('选择文件编码')}");
    const en = readFileSync(resolve(process.cwd(), 'src/i18n/en.ts'), 'utf8');
    expect(en).toContain("'语言模式：{lang}（点击选择）': 'Language mode: {lang} (click to select)'");
    expect(en).toContain("'文件编码：{enc}（点击选择）': 'File encoding: {enc} (click to select)'");
  });
});
