import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(REPO, p), 'utf8').replace(/\r\n/g, '\n');

/**
 * R667ah（c56）：搜索过滤框占位不再塞语法说明。
 * 旧占位「包含的文件（glob，逗号分隔）」把语法提示写进输入框，
 * 320px 侧栏下挤掉可输入区域；占位只留字段名，语法进 title/aria。
 */
describe('R667ah 搜索 glob 占位收短', () => {
  const search = read('src/app/SearchView.tsx');
  const en = read('src/i18n/en.ts');

  it('两个过滤框占位只留字段名', () => {
    expect(search).toContain("placeholder={t('包含的文件')}");
    expect(search).toContain("placeholder={t('排除的文件')}");
    expect(search).not.toContain("placeholder={t('包含的文件（glob，逗号分隔）')}");
    expect(search).not.toContain("placeholder={t('排除的文件（glob，逗号分隔）')}");
  });

  it('语法提示仍可由 title/aria 取到', () => {
    expect(search).toContain("title={t('包含的文件（glob，逗号分隔）')}");
    expect(search).toContain("title={t('排除的文件（glob，逗号分隔）')}");
    expect(search).toContain("aria-label={t('包含的文件（glob，逗号分隔）')}");
    expect(search).toContain("aria-label={t('排除的文件（glob，逗号分隔）')}");
  });

  it('英文表补两颗短词条', () => {
    expect(en).toContain("'包含的文件': 'files to include'");
    expect(en).toContain("'排除的文件': 'files to exclude'");
  });
});
